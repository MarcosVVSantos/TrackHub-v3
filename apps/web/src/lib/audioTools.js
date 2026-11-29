// Contas e textos das ferramentas de áudio (sem React, fácil de testar).
import { ROOTS } from "./audioDsp";

export const KEYS = [...ROOTS.map((r) => `${r} menor`), ...ROOTS.map((r) => `${r} maior`)];

// 83 -> "1:23"
export function fmt(seconds) {
  const t = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

// -14.26 -> "−14,3" (sinal de menos tipográfico e vírgula)
export function dB(x) {
  if (x === null || x === undefined || !Number.isFinite(Number(x))) return "—";
  return (Math.round(Number(x) * 10) / 10).toFixed(1).replace(".", ",").replace("-", "−");
}

export function signed(n) {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;
}

// "Lá menor" + 3 semitons -> "Dó menor"
export function transposeKey(key, semitones) {
  if (!key) return null;
  const [root, ...rest] = key.split(" ");
  const index = ROOTS.indexOf(root);
  if (index < 0) return key;
  return `${ROOTS[(((index + semitones) % 12) + 12) % 12]} ${rest.join(" ")}`;
}

// ---------- Volume (LUFS) ----------

export const hasLoudness = (file) => Number.isFinite(file?.lufs) && Number.isFinite(file?.truePeak);
export const isReady = (file) => hasLoudness(file) && file.lufs >= -16 && file.lufs <= -13 && file.truePeak <= -1;

export function loudnessStatus(file) {
  if (!hasLoudness(file)) return { label: "Sem análise", tone: "muted" };
  if (isReady(file)) return { label: "Pronta para lançar", tone: "ok" };
  if (file.truePeak > -1) return { label: "Pico alto", tone: "danger" };
  if (file.lufs > -13) return { label: "Alta demais", tone: "warn" };
  return { label: "Baixa", tone: "warn" };
}

export function loudnessMessage(lufs) {
  const d = lufs + 14;
  if (d > 0.5) return { ok: false, text: `Está ${dB(d)} dB mais alta que o Spotify toca. Ele vai abaixar sozinho, então volume a mais não ajuda.` };
  if (d < -2) return { ok: false, text: `Está ${dB(-d)} dB mais baixa que o Spotify toca. Pode soar mais fraca ao lado de outras faixas.` };
  return { ok: true, text: "Volume no ponto para Spotify e YouTube. Nada vai ser abaixado." };
}

export function peakMessage(tp) {
  return tp > -1
    ? { ok: false, text: "Pico acima de −1 dB: risco de distorção quando a plataforma converter o arquivo." }
    : { ok: true, text: "Pico seguro, abaixo de −1 dB." };
}

// Posição (0–100%) de um valor numa escala.
export function scalePct(x, lo, hi) {
  return `${(Math.min(1, Math.max(0, (x - lo) / (hi - lo))) * 100).toFixed(1)}%`;
}

// Ganho para igualar o volume de duas versões: a mais alta desce até a mais baixa.
export function matchGains(a, b) {
  if (!hasLoudness(a) || !hasLoudness(b)) return null;
  const target = Math.min(a.lufs, b.lufs);
  return {
    [a.id]: Math.pow(10, (target - a.lufs) / 20),
    [b.id]: Math.pow(10, (target - b.lufs) / 20),
  };
}

// ---------- Forma de onda ----------

// Reamostra os picos salvos (160) para a quantidade de barras da tela.
export function resamplePeaks(peaks, count) {
  if (!Array.isArray(peaks) || peaks.length === 0) return Array.from({ length: count }, () => 0.18);
  return Array.from({ length: count }, (_, i) => {
    const start = Math.floor((i / count) * peaks.length);
    const end = Math.max(start + 1, Math.floor(((i + 1) / count) * peaks.length));
    let m = 0;
    for (let j = start; j < end; j += 1) m = Math.max(m, peaks[j] || 0);
    return m;
  });
}

// Cores dos marcadores (guardadas pelo nome no banco).
export const MARKER_COLORS = {
  violet: "#D49AE6",
  blue: "#AEB9DE",
  green: "#7ED6A2",
  amber: "#E9B872",
  pink: "#F2A7C8",
  red: "#F2A7A0",
  cyan: "#8FD3DE",
};
export const markerColor = (name) => MARKER_COLORS[name] || "#CFCAD6";
