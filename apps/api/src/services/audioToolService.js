// Ferramentas de áudio do projeto: análise (BPM, tom, volume), andamento confirmado,
// marcadores de seção e download das versões.
const prisma = require("../lib/prisma");
const { ensureProjectRole, httpError } = require("./accessService");
const { resolveDownloadUrl } = require("./storageService");
const {
  parseAnalysis,
  tempoSchema,
  markerCreateSchema,
  markerUpdateSchema,
  MAX_MARKERS,
  MARKER_COLORS,
} = require("../utils/audioInput");

const MARKER_SELECT = { id: true, name: true, startSec: true, endSec: true, color: true, createdById: true, createdAt: true };

async function findProjectFile(projectId, fileId) {
  const file = await prisma.fileAsset.findFirst({
    where: { id: fileId, projectId },
    select: { id: true, name: true, type: true, url: true, durationSec: true, versions: { select: { version: true }, take: 1 } },
  });
  if (!file) throw httpError(404, "Arquivo não encontrado");
  return file;
}

// Se a equipe ainda não confirmou o andamento, a análise da versão mais nova vira a estimativa do projeto.
async function adoptEstimate(projectId, analysis) {
  if (analysis.bpm === undefined && analysis.musicalKey === undefined) return;
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { tempoConfirmed: true } });
  if (!project || project.tempoConfirmed) return;
  const data = {};
  if (analysis.bpm !== undefined) data.bpm = Math.round(analysis.bpm);
  if (analysis.musicalKey !== undefined) data.musicalKey = analysis.musicalKey;
  await prisma.project.update({ where: { id: projectId }, data });
}

// Guarda a análise de uma versão já enviada (versões antigas, analisadas depois no navegador).
async function saveAnalysis(userId, projectId, fileId, body = {}) {
  await ensureProjectRole(userId, projectId, "editor");
  const file = await findProjectFile(projectId, fileId);
  if (!String(file.type).startsWith("audio/")) throw httpError(400, "Só arquivos de áudio têm análise");
  const analysis = parseAnalysis(body);
  if (!Object.keys(analysis).length) throw httpError(400, "Nenhum dado de análise válido");
  const updated = await prisma.fileAsset.update({
    where: { id: file.id },
    data: analysis,
    select: { id: true, bpm: true, musicalKey: true, lufs: true, truePeak: true },
  });
  if (body.adopt === true) await adoptEstimate(projectId, analysis);
  return updated;
}

// Alguém da equipe conferiu de ouvido: vale para todas as versões.
async function confirmTempo(userId, projectId, body = {}) {
  await ensureProjectRole(userId, projectId, "editor");
  const { bpm, key } = tempoSchema.parse(body);
  const data = { bpm, tempoConfirmed: true };
  if (key !== undefined) data.musicalKey = key;
  return prisma.project.update({
    where: { id: projectId },
    data,
    select: { id: true, bpm: true, musicalKey: true, tempoConfirmed: true },
  });
}

async function listMarkers(userId, projectId) {
  await ensureProjectRole(userId, projectId, "viewer");
  return prisma.projectMarker.findMany({ where: { projectId }, select: MARKER_SELECT, orderBy: { startSec: "asc" } });
}

async function createMarker(userId, projectId, body = {}) {
  await ensureProjectRole(userId, projectId, "editor");
  const data = markerCreateSchema.parse(body);
  const count = await prisma.projectMarker.count({ where: { projectId } });
  if (count >= MAX_MARKERS) throw httpError(400, `Limite de ${MAX_MARKERS} marcadores por projeto`);
  return prisma.projectMarker.create({
    data: {
      projectId,
      createdById: userId,
      name: data.name,
      startSec: data.startSec,
      endSec: data.endSec,
      color: data.color || MARKER_COLORS[count % MARKER_COLORS.length],
    },
    select: MARKER_SELECT,
  });
}

async function findMarker(projectId, markerId) {
  const marker = await prisma.projectMarker.findFirst({ where: { id: markerId, projectId } });
  if (!marker) throw httpError(404, "Marcador não encontrado");
  return marker;
}

async function updateMarker(userId, projectId, markerId, body = {}) {
  await ensureProjectRole(userId, projectId, "editor");
  const data = markerUpdateSchema.parse(body);
  const marker = await findMarker(projectId, markerId);
  const startSec = data.startSec ?? marker.startSec;
  const endSec = data.endSec ?? marker.endSec;
  if (endSec <= startSec) throw httpError(400, "O fim precisa vir depois do início");
  return prisma.projectMarker.update({ where: { id: marker.id }, data, select: MARKER_SELECT });
}

async function deleteMarker(userId, projectId, markerId) {
  await ensureProjectRole(userId, projectId, "editor");
  const marker = await findMarker(projectId, markerId);
  await prisma.projectMarker.delete({ where: { id: marker.id } });
  return { deleted: true };
}

// Nome do arquivo baixado: "Noite em SP - v3.mp3".
function downloadName(projectName, version, originalName) {
  const extMatch = /\.([a-z0-9]{1,5})$/i.exec(originalName || "");
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : "";
  const clean = (text) => String(text || "").replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  const base = [clean(projectName), clean(version)].filter(Boolean).join(" - ") || clean(originalName) || "arquivo";
  return `${base.slice(0, 120)}${ext}`;
}

// Qualquer membro (inclusive quem só ouve) pode baixar: o arquivo já toca para ele no player.
async function getDownload(userId, projectId, fileId) {
  const project = await ensureProjectRole(userId, projectId, "viewer");
  const file = await findProjectFile(projectId, fileId);
  const filename = downloadName(project.name, file.versions[0]?.version, file.name);
  const url = await resolveDownloadUrl(file.url, filename);
  return { url, filename };
}

module.exports = {
  saveAnalysis,
  confirmTempo,
  listMarkers,
  createMarker,
  updateMarker,
  deleteMarker,
  getDownload,
  downloadName,
  adoptEstimate,
};
