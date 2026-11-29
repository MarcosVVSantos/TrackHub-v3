const { z } = require("zod");

// Notas em português, na mesma grafia do design (♯ e ♭).
const ROOTS = ["Dó", "Dó♯", "Ré", "Mi♭", "Mi", "Fá", "Fá♯", "Sol", "Sol♯", "Lá", "Si♭", "Si"];
const MUSICAL_KEYS = [...ROOTS.map((r) => `${r} maior`), ...ROOTS.map((r) => `${r} menor`)];

const MIN_BPM = 40;
const MAX_BPM = 240;
const MAX_MARKERS = 30;
const MAX_DURATION_SEC = 60 * 60 * 3;
const MARKER_COLORS = ["violet", "blue", "green", "amber", "pink", "red", "cyan"];

const round1 = (value) => Math.round(value * 10) / 10;

// Números da análise feita no navegador. Nunca confiamos cegamente: fora da faixa vira "sem valor".
function parseAnalysis(raw = {}) {
  const out = {};
  const bpm = Number(raw.bpm);
  if (raw.bpm !== undefined && raw.bpm !== null && raw.bpm !== "" && Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM) {
    out.bpm = Math.round(bpm * 10) / 10;
  }
  if (typeof raw.key === "string" && MUSICAL_KEYS.includes(raw.key)) out.musicalKey = raw.key;
  const lufs = Number(raw.lufs);
  if (raw.lufs !== undefined && raw.lufs !== null && raw.lufs !== "" && Number.isFinite(lufs) && lufs >= -70 && lufs <= 5) {
    out.lufs = Math.round(lufs * 10) / 10;
  }
  const truePeak = Number(raw.truePeak);
  if (raw.truePeak !== undefined && raw.truePeak !== null && raw.truePeak !== "" && Number.isFinite(truePeak) && truePeak >= -70 && truePeak <= 12) {
    out.truePeak = Math.round(truePeak * 10) / 10;
  }
  return out;
}

const tempoSchema = z
  .object({
    bpm: z
      .number({ invalid_type_error: "BPM inválido", required_error: "Informe o BPM" })
      .min(MIN_BPM, `O BPM precisa ficar entre ${MIN_BPM} e ${MAX_BPM}`)
      .max(MAX_BPM, `O BPM precisa ficar entre ${MIN_BPM} e ${MAX_BPM}`)
      .transform((v) => Math.round(v)),
    key: z.union([z.enum(MUSICAL_KEYS, { errorMap: () => ({ message: "Tom inválido" }) }), z.null()]).optional(),
  })
  .strict();

const seconds = (label) =>
  z
    .number({ invalid_type_error: `${label} inválido`, required_error: `Informe o ${label.toLowerCase()}` })
    .min(0, `${label} inválido`)
    .max(MAX_DURATION_SEC, `${label} inválido`)
    .transform(round1);

const markerName = z.string().trim().min(1, "Dê um nome ao marcador").max(40, "Nome com no máximo 40 caracteres");
const markerColor = z.enum(MARKER_COLORS, { errorMap: () => ({ message: "Cor inválida" }) });

const markerCreateSchema = z
  .object({ name: markerName, startSec: seconds("Início"), endSec: seconds("Fim"), color: markerColor.optional() })
  .strict()
  .refine((m) => m.endSec > m.startSec, { message: "O fim precisa vir depois do início", path: ["endSec"] });

const markerUpdateSchema = z
  .object({ name: markerName.optional(), startSec: seconds("Início").optional(), endSec: seconds("Fim").optional(), color: markerColor.optional() })
  .strict();

module.exports = {
  MUSICAL_KEYS,
  MARKER_COLORS,
  MAX_MARKERS,
  MIN_BPM,
  MAX_BPM,
  parseAnalysis,
  tempoSchema,
  markerCreateSchema,
  markerUpdateSchema,
};
