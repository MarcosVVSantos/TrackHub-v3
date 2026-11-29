// Prévia de link (Open Graph) para WhatsApp, Instagram, X, Telegram etc.
//
// O site é um app React: o HTML que chega é sempre o mesmo, então quem gera a prévia
// (o "robô" do WhatsApp, por exemplo) veria só "TrackHub". O vercel.json manda SÓ esses robôs
// para esta função, que devolve um HTML pequeno com título, descrição e imagem do evento
// ou da publicação. Pessoas continuam indo direto para o app.

const API_URL = (process.env.API_URL || process.env.VITE_API_URL || "https://trackhub-api.onrender.com").replace(/\/$/, "");
const TIMEOUT_MS = 4000;

const escape = (value = "") =>
  String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

const cut = (text = "", max = 160) => {
  const clean = String(text).replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

// Só aceita imagem com https (evita que um link estranho vire a imagem da prévia).
const httpsOnly = (url) => (typeof url === "string" && /^https:\/\//i.test(url) ? url : null);

async function getJson(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${API_URL}${path}`, { signal: controller.signal, headers: { Accept: "application/json" } });
    return response.ok ? await response.json() : null;
  } catch {
    // API dormindo ou fora do ar: devolve a prévia genérica em vez de travar o robô.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function dateLabel(iso) {
  try {
    return new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short", timeZone: "America/Sao_Paulo" }).replace(/\./g, "");
  } catch {
    return "";
  }
}

async function eventPreview(slug) {
  const event = await getJson(`/public/events/${encodeURIComponent(slug)}`);
  if (!event) return null;
  const info = event.eventInfo || {};
  const parts = [dateLabel(info.startsAt), info.venueName].filter(Boolean).join(" · ");
  return {
    title: event.name,
    description: cut([parts, event.callOpenNow ? "Inscrições abertas para artistas." : "", event.description].filter(Boolean).join(" — ")),
    image: httpsOnly(event.coverUrl),
    type: "website",
  };
}

async function postPreview(id) {
  const post = await getJson(`/public/posts/${encodeURIComponent(id)}`);
  if (!post) return null;
  const name = post.author?.name || "TrackHub";
  const subject = post.audio?.title || post.collabTitle || post.event?.name || post.playlist?.name;
  return {
    title: subject ? `${name} · ${subject}` : `${name} no TrackHub`,
    description: cut(post.content || (post.audio ? "Ouça a prévia e comente no TrackHub, onde produtores e artistas criam juntos." : "Veja a publicação completa no TrackHub.")),
    image: httpsOnly(post.imageUrl) || httpsOnly(post.event?.coverUrl) || httpsOnly(post.author?.avatarUrl),
    type: post.audio ? "music.song" : "article",
  };
}

export default async function handler(req, res) {
  const kind = req.query.kind === "event" ? "event" : "post";
  const id = String(req.query.id || "").slice(0, 80);
  const origin = `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
  const path = kind === "event" ? `/e/${id}` : `/p/${id}`;
  const url = `${origin}${path}${req.query.t ? `?t=${Number(req.query.t) || 0}` : ""}`;

  const data = (/^[a-z0-9-]{1,80}$/i.test(id) ? await (kind === "event" ? eventPreview(id) : postPreview(id)) : null) || {
    title: "TrackHub",
    description: "Onde produtores e artistas criam faixas juntos, do rascunho ao master.",
    image: null,
    type: "website",
  };
  const image = data.image || `${origin}/og-default.png`;

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${escape(data.title)}</title>
<meta name="description" content="${escape(data.description)}">
<meta property="og:site_name" content="TrackHub">
<meta property="og:type" content="${escape(data.type)}">
<meta property="og:title" content="${escape(data.title)}">
<meta property="og:description" content="${escape(data.description)}">
<meta property="og:url" content="${escape(url)}">
<meta property="og:image" content="${escape(image)}">
<meta property="og:locale" content="pt_BR">
<meta name="twitter:card" content="${data.image ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${escape(data.title)}">
<meta name="twitter:description" content="${escape(data.description)}">
<meta name="twitter:image" content="${escape(image)}">
<link rel="canonical" href="${escape(url)}">
</head>
<body><a href="${escape(url)}">${escape(data.title)}</a></body>
</html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  // Cache curto na borda da Vercel: a prévia acompanha mudanças no evento sem sobrecarregar a API.
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  res.status(200).send(html);
}
