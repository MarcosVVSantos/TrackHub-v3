// Ajudantes da Comunidade.
import { apiRequest } from "../api/client";

export const SORTS = [
  { id: "rel", label: "Relevantes", icon: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" },
  { id: "rec", label: "Mais recentes", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" },
];

export const KINDS = [
  { id: "all", label: "Tudo" },
  { id: "tracks", label: "Faixas" },
  { id: "collab", label: "Pedidos de parceria" },
  { id: "events", label: "Eventos" },
  { id: "playlists", label: "Playlists" },
];

// Ícones (caminhos SVG) dos motivos de "por que apareceu".
export const REASON_ICONS = {
  pin: "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  check: "M20 6 9 17l-5-5",
  music: "M9 18V5l11-2v13",
  chat: "M4 5h16v11H9l-5 4z",
};

export function postUrl(shortId, seconds) {
  const base = `${window.location.origin}/p/${shortId}`;
  return seconds ? `${base}?t=${Math.round(seconds)}` : base;
}

// "1:24" no texto vira 84 segundos (usado para sugerir onde a prévia começa).
export function firstTimestamp(text = "") {
  const match = /(\d{1,2}):([0-5]\d)/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

export function parseClock(value) {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(String(value).trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function clock(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Pede o link do áudio da publicação (link assinado, válido por pouco tempo).
export async function postAudioUrl(shortId) {
  const data = await apiRequest(`/public/posts/${shortId}/audio?format=json`);
  return data.url;
}

export function shortDate(iso) {
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// Avisa a API que a publicação foi compartilhada (conta no "Compartilhar · N").
export function countShare(postId) {
  return apiRequest(`/community/posts/${postId}/share`, { method: "POST" }).catch(() => null);
}
