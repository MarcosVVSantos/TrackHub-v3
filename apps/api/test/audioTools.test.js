const path = require("path");

// Banco falso: regras das ferramentas de áudio sem Postgres.
let db;
function reset() {
  db = {
    projects: { p1: { id: "p1", name: "Noite em SP", ownerId: "ana", tempoConfirmed: false, bpm: null, musicalKey: null } },
    members: [
      { projectId: "p1", userId: "bia", status: "accepted", role: "editor" },
      { projectId: "p1", userId: "leo", status: "accepted", role: "viewer" },
    ],
    files: {
      f1: { id: "f1", projectId: "p1", name: "mix final.MP3", type: "audio/mpeg", url: "r2-private://abc.mp3", durationSec: 200, versions: [{ version: "v3" }] },
      img: { id: "img", projectId: "p1", name: "capa.png", type: "image/png", url: "r2-private://c.png", versions: [{ version: "v1" }] },
      outro: { id: "outro", projectId: "p2", name: "x.mp3", type: "audio/mpeg", url: "r2-private://x.mp3", versions: [] },
    },
    markers: [],
  };
}

const fakePrisma = {
  project: {
    findUnique: async ({ where }) => db.projects[where.id] || null,
    update: async ({ where, data }) => Object.assign(db.projects[where.id], data),
  },
  projectMember: {
    findFirst: async ({ where }) => db.members.find((m) => m.projectId === where.projectId && m.userId === where.userId && m.status === where.status) || null,
  },
  fileAsset: {
    findFirst: async ({ where }) => {
      const f = db.files[where.id];
      return f && f.projectId === where.projectId ? f : null;
    },
    update: async ({ where, data }) => Object.assign(db.files[where.id], data),
  },
  projectMarker: {
    count: async ({ where }) => db.markers.filter((m) => m.projectId === where.projectId).length,
    create: async ({ data }) => {
      const m = { id: `m${db.markers.length + 1}`, ...data };
      db.markers.push(m);
      return m;
    },
    findFirst: async ({ where }) => db.markers.find((m) => m.id === where.id && m.projectId === where.projectId) || null,
    update: async ({ where, data }) => Object.assign(db.markers.find((m) => m.id === where.id), data),
    delete: async ({ where }) => {
      db.markers = db.markers.filter((m) => m.id !== where.id);
    },
    findMany: async ({ where }) => db.markers.filter((m) => m.projectId === where.projectId),
  },
};
require.cache[require.resolve(path.join(__dirname, "../src/lib/prisma"))] = { exports: fakePrisma };
process.env.STORAGE_DRIVER = "memory";

const { test, beforeEach } = require("node:test");
const assert = require("node:assert");
const service = require("../src/services/audioToolService");
const { parseAnalysis, MUSICAL_KEYS } = require("../src/utils/audioInput");

beforeEach(reset);

const rejects = (promise, status, pattern) =>
  assert.rejects(promise, (err) => (err.status === status || (status === 400 && err.name === "ZodError")) && (!pattern || pattern.test(err.message)));

// ---------- Análise ----------

test("análise descarta valores fora da faixa e tons inventados", () => {
  assert.deepStrictEqual(parseAnalysis({ bpm: "94.04", key: "Lá menor", lufs: "-14.26", truePeak: "-1.04" }), {
    bpm: 94,
    musicalKey: "Lá menor",
    lufs: -14.3,
    truePeak: -1,
  });
  assert.deepStrictEqual(parseAnalysis({ bpm: 900, key: "<script>", lufs: "abc", truePeak: 99 }), {});
  assert.deepStrictEqual(parseAnalysis({ bpm: "", lufs: null }), {});
  assert.strictEqual(MUSICAL_KEYS.length, 24);
});

test("quem só ouve não grava análise; editor grava e o projeto adota a estimativa", async () => {
  await rejects(service.saveAnalysis("leo", "p1", "f1", { bpm: 94 }), 403);
  await rejects(service.saveAnalysis("bia", "p1", "img", { bpm: 94 }), 400);
  await rejects(service.saveAnalysis("bia", "p1", "outro", { bpm: 94 }), 404);
  await rejects(service.saveAnalysis("bia", "p1", "f1", { bpm: 9999 }), 400);
  await service.saveAnalysis("bia", "p1", "f1", { bpm: 93.6, key: "Lá menor", adopt: true });
  assert.strictEqual(db.files.f1.bpm, 93.6);
  assert.strictEqual(db.projects.p1.bpm, 94);
  assert.strictEqual(db.projects.p1.musicalKey, "Lá menor");
});

test("andamento confirmado não é sobrescrito pela análise", async () => {
  await service.confirmTempo("ana", "p1", { bpm: 188, key: "Mi menor" });
  assert.strictEqual(db.projects.p1.tempoConfirmed, true);
  await service.saveAnalysis("bia", "p1", "f1", { bpm: 94, key: "Lá menor", adopt: true });
  assert.strictEqual(db.projects.p1.bpm, 188);
  assert.strictEqual(db.projects.p1.musicalKey, "Mi menor");
});

test("confirmar andamento valida BPM, tom e papel", async () => {
  await rejects(service.confirmTempo("leo", "p1", { bpm: 90 }), 403);
  await rejects(service.confirmTempo("ana", "p1", { bpm: 10 }), 400);
  await rejects(service.confirmTempo("ana", "p1", { bpm: 90, key: "Lá dórico" }), 400);
  await rejects(service.confirmTempo("ana", "p1", { bpm: "90" }), 400);
  await rejects(service.confirmTempo("ana", "p1", { bpm: 90, tempoConfirmed: false }), 400);
  const r = await service.confirmTempo("bia", "p1", { bpm: 93.7 });
  assert.strictEqual(r.bpm, 94);
});

// ---------- Marcadores ----------

test("marcadores: só editores criam, fim depois do início, limite por projeto", async () => {
  await rejects(service.createMarker("leo", "p1", { name: "Refrão", startSec: 10, endSec: 20 }), 403);
  await rejects(service.createMarker("bia", "p1", { name: "Refrão", startSec: 20, endSec: 10 }), 400);
  await rejects(service.createMarker("bia", "p1", { name: "", startSec: 0, endSec: 10 }), 400);
  await rejects(service.createMarker("bia", "p1", { name: "x", startSec: 0, endSec: 10, color: "javascript:" }), 400);
  const m = await service.createMarker("bia", "p1", { name: " Refrão ", startSec: 47.33, endSec: 78 });
  assert.strictEqual(m.name, "Refrão");
  assert.strictEqual(m.startSec, 47.3);
  assert.ok(m.color);
  for (let i = 1; i < 30; i++) await service.createMarker("ana", "p1", { name: `M${i}`, startSec: i, endSec: i + 1 });
  await rejects(service.createMarker("ana", "p1", { name: "demais", startSec: 0, endSec: 1 }), 400, /Limite/);
});

test("editar marcador confere o intervalo com os valores atuais", async () => {
  const m = await service.createMarker("bia", "p1", { name: "Verso", startSec: 10, endSec: 20 });
  await rejects(service.updateMarker("bia", "p1", m.id, { startSec: 25 }), 400);
  await rejects(service.updateMarker("leo", "p1", m.id, { name: "x" }), 403);
  await rejects(service.updateMarker("bia", "p1", "nao-existe", { name: "x" }), 404);
  const r = await service.updateMarker("bia", "p1", m.id, { name: "Verso 1", endSec: 30 });
  assert.strictEqual(r.name, "Verso 1");
  await service.deleteMarker("ana", "p1", m.id);
  assert.strictEqual(db.markers.length, 0);
});

// ---------- Download ----------

test("download: qualquer membro baixa com nome amigável; quem não é membro não", async () => {
  const r = await service.getDownload("leo", "p1", "f1");
  assert.strictEqual(r.filename, "Noite em SP - v3.mp3");
  assert.match(r.url, /^https:\/\/signed\.test\/abc\.mp3/);
  await rejects(service.getDownload("estranho", "p1", "f1"), 403);
  await rejects(service.getDownload("leo", "p1", "outro"), 404);
});

test("nome do download remove caracteres perigosos", () => {
  assert.strictEqual(service.downloadName('A/B:"C"', "v1\r\n", "x.wav"), "A B C - v1.wav");
  assert.strictEqual(service.downloadName("", "", "sem extensão"), "sem extensão");
});
