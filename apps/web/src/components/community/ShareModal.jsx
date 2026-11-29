import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageCircle, Repeat2 } from "lucide-react";
import Modal from "../ui/Modal";
import { ErrorNote } from "../ui/States";
import { apiRequest } from "../../api/client";
import { avatarColor } from "../../lib/format";
import { clock, countShare, firstTimestamp, parseClock, postUrl } from "../../lib/community";

const DESTS = [
  { id: "whatsapp", label: "WhatsApp", color: "#7ED6A2", icon: "M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.5-5A8 8 0 1 1 21 12z" },
  { id: "stories", label: "Instagram Stories", color: "#F2A7C8", icon: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM17.5 6.5h.01" },
  { id: "x", label: "X", color: "#F4F2F6", icon: "M4 4l16 16M20 4 4 20" },
  { id: "facebook", label: "Facebook", color: "#AEB9DE", icon: "M15 3h-2a4 4 0 0 0-4 4v3H6v4h3v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z" },
  { id: "telegram", label: "Telegram", color: "#AEB9DE", icon: "M21 4 3 11l6 2 2 6 3-4 4 3z" },
  { id: "email", label: "E-mail", color: "#E9B872", icon: "M3 5h18v14H3zM3 7l9 6 9-6" },
];

function previewTitle(post) {
  const name = post.author?.name || "Publicação";
  if (post.audio) return `${name} · ${post.audio.title}`;
  if (post.collabTitle) return `${name} · ${post.collabTitle}`;
  if (post.event) return `${name} · ${post.event.name}`;
  if (post.playlist) return `${name} · ${post.playlist.name}`;
  return `${name} no TrackHub`;
}

// Modal "Compartilhar publicação": prévia do link, copiar, enviar para apps,
// link público (só a autora muda) e, dentro do TrackHub, repostar ou mandar por mensagem.
export default function ShareModal({ post, onClose, onShared, onReposted }) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState("");
  const [useStart, setUseStart] = useState(true);
  const [start, setStart] = useState("0:00");
  const [publicLink, setPublicLink] = useState(true);
  const [reposting, setReposting] = useState(false);
  const [repostText, setRepostText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!post) return;
    setCopied("");
    setPublicLink(post.publicLink);
    setStart(clock(firstTimestamp(post.content)));
    setUseStart(firstTimestamp(post.content) > 0);
    setReposting(false);
    setRepostText("");
    setError("");
  }, [post?.id]);

  if (!post) return null;

  const seconds = post.audio && useStart ? parseClock(start) : null;
  const link = postUrl(post.shortId, seconds || undefined);
  const title = previewTitle(post);
  const desc = post.audio ? "Ouça a prévia e comente no TrackHub, onde produtores e artistas criam juntos." : "Veja a publicação completa no TrackHub.";

  async function counted() {
    const result = await countShare(post.id);
    if (result?.shareCount !== undefined) onShared?.(result.shareCount);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("copied");
      counted();
    } catch {
      setError("Não deu para copiar. Selecione o link e copie manualmente.");
    }
  }

  async function send(dest) {
    const text = `${title}: `;
    const encoded = encodeURIComponent(link);
    const urls = {
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text + link)}`,
      x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encoded}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encoded}`,
      telegram: `https://t.me/share/url?url=${encoded}&text=${encodeURIComponent(title)}`,
      email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${desc}\n\n${link}`)}`,
    };
    if (dest.id === "stories") {
      // Instagram não tem link de compartilhamento na web: no celular abre o menu do sistema; no computador, copia.
      try {
        if (navigator.share) {
          await navigator.share({ title, url: link });
        } else {
          await navigator.clipboard.writeText(link);
          setCopied("stories");
        }
        counted();
      } catch {
        // A pessoa fechou o menu de compartilhar.
      }
      return;
    }
    window.open(urls[dest.id], "_blank", "noopener,noreferrer");
    setCopied(`sent:${dest.label}`);
    counted();
  }

  async function togglePublic() {
    const next = !publicLink;
    setPublicLink(next);
    try {
      await apiRequest(`/community/posts/${post.id}`, { method: "PATCH", body: { publicLink: next } });
    } catch (err) {
      setPublicLink(!next);
      setError(err.message);
    }
  }

  async function repost(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await apiRequest("/community", { method: "POST", body: { kind: "text", content: repostText.trim(), repostOfId: post.id } });
      counted();
      onReposted?.(created);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const hint =
    copied === "copied"
      ? "Link copiado. Cole onde quiser."
      : copied === "stories"
        ? "Link copiado. No Instagram, crie o story e use o adesivo de link."
        : copied.startsWith("sent:")
          ? `Abrindo ${copied.slice(5)} com o link pronto…`
          : "Funciona em qualquer app: WhatsApp, Instagram, X, e-mail.";

  return (
    <Modal open onClose={onClose} title="Compartilhar publicação" size="md">
      <div className="flex flex-col gap-[18px]">
        <div className="flex flex-col gap-2">
          <span className="text-xs text-th-muted">Prévia de como o link aparece no WhatsApp, Instagram, X e outros</span>
          <div className="flex overflow-hidden rounded-[14px] border border-th-line bg-th-bg">
            <span aria-hidden="true" className="flex w-[112px] flex-none items-center justify-center text-[#0E0D11]" style={{ background: avatarColor(post.author?.id || "") }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M9 18V5l11-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="17" cy="16" r="3" />
              </svg>
            </span>
            <span className="flex min-w-0 flex-col gap-1 px-3.5 py-3">
              <span className="font-mono text-[11px] text-th-muted">{window.location.host}</span>
              <b className="truncate text-[15px]">{title}</b>
              <span className="text-[13px] leading-snug text-th-text2">{desc}</span>
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="share-link" className="text-[13px] font-semibold text-th-text2">
            Link da publicação
          </label>
          <div className="flex gap-2">
            <input id="share-link" readOnly className="input font-mono text-[13px]" value={link} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn-primary min-w-[110px] flex-none" onClick={copy}>
              {copied === "copied" ? "Copiado" : "Copiar link"}
            </button>
          </div>
          <p role="status" className={`text-xs ${copied ? "text-stage-finished" : "text-th-muted"}`}>
            {hint}
          </p>
        </div>

        {post.audio && (
          <div className="flex min-h-[44px] flex-wrap items-center gap-3 text-sm">
            <label className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" checked={useStart} onChange={(e) => setUseStart(e.target.checked)} className="h-5 w-5 accent-[#D9B8E3]" />
              Começar a prévia em
            </label>
            <label htmlFor="share-start" className="sr-only">
              Minuto e segundo de início
            </label>
            <input
              id="share-start"
              className="w-[72px] rounded-md border border-th-line bg-th-raised px-2 py-1 font-mono text-sm text-th-lilac"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              disabled={!useStart}
              aria-invalid={useStart && parseClock(start) === null}
            />
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <span className="text-[13px] font-semibold text-th-text2">Enviar para</span>
          <div className="grid grid-cols-3 gap-2">
            {DESTS.map((dest) => (
              <button
                key={dest.id}
                type="button"
                onClick={() => send(dest)}
                className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-[14px] border border-th-line bg-th-bg text-[13px] hover:border-th-hover hover:bg-th-surface"
              >
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={dest.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={dest.icon} />
                </svg>
                {dest.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3.5 rounded-[14px] border border-th-line bg-th-bg px-4 py-3.5">
          <span className="flex flex-1 flex-col gap-0.5">
            <span id="share-pub" className="text-sm font-semibold">
              Link público
            </span>
            <span className="text-xs leading-snug text-th-muted">
              {publicLink ? "Quem abrir o link vê a publicação e ouve a prévia sem precisar de conta." : "Só quem tem conta no TrackHub consegue abrir o link."}
              {!post.isMine && " Só quem publicou pode mudar."}
            </span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={publicLink}
            aria-labelledby="share-pub"
            disabled={!post.isMine}
            onClick={togglePublic}
            className={`flex h-8 w-14 flex-none rounded-full p-[3px] transition disabled:opacity-50 ${publicLink ? "justify-end bg-stage-finished" : "justify-start bg-th-line2"}`}
          >
            <span className="h-[26px] w-[26px] rounded-full bg-white" />
          </button>
        </div>

        <div className="flex flex-col gap-2 border-t border-th-line pt-4">
          <span className="text-[13px] font-semibold text-th-text2">Dentro do TrackHub</span>
          {reposting ? (
            <form onSubmit={repost} className="flex flex-col gap-2">
              <label htmlFor="repost-text" className="sr-only">
                Seu comentário
              </label>
              <textarea id="repost-text" rows={3} maxLength={1000} className="input" placeholder="Diga algo sobre esta publicação…" value={repostText} onChange={(e) => setRepostText(e.target.value)} />
              <div className="flex gap-2">
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? "Publicando…" : "Repostar"}
                </button>
                <button type="button" className="btn-secondary" onClick={() => setReposting(false)}>
                  Cancelar
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary flex-1" onClick={() => setReposting(true)}>
                <Repeat2 size={18} aria-hidden="true" /> Repostar com comentário
              </button>
              <button
                type="button"
                className="btn-secondary flex-1"
                onClick={() => {
                  counted();
                  navigate(`/chat?texto=${encodeURIComponent(link)}`);
                }}
              >
                <MessageCircle size={18} aria-hidden="true" /> Enviar por mensagem
              </button>
            </div>
          )}
        </div>
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Modal>
  );
}
