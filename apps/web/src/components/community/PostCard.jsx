import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { apiRequest } from "../../api/client";
import { Avatar } from "../ui/Avatar";
import Flyer from "../events/Flyer";
import PostAudio from "./PostAudio";
import { REASON_ICONS, postUrl, shortDate } from "../../lib/community";
import { eventDateLabel } from "../../lib/events";
import { timeAgo } from "../../lib/format";

// Texto com #hashtags clicáveis (filtram a Comunidade por aquela tag).
export function PostText({ text, onTag, large = false }) {
  if (!text) return null;
  const parts = text.split(/(#\p{L}[\p{L}\p{N}_]{1,29})/gu);
  return (
    <p className={`whitespace-pre-line break-words leading-relaxed text-[#E6E3EA] ${large ? "text-lg" : "text-[15px]"}`}>
      {parts.map((part, index) =>
        /^#\p{L}[\p{L}\p{N}_]{1,29}$/u.test(part) && onTag ? (
          <button key={index} type="button" onClick={() => onTag(part.slice(1).toLowerCase())} className="font-semibold text-th-link hover:text-th-linkHover">
            {part}
          </button>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </p>
  );
}

// Anexo de cada tipo de publicação.
export function PostAttachment({ post, large = false, startAt = 0, onError, onInterest, interestBusy }) {
  return (
    <>
      {post.kind === "track" && post.audio && <PostAudio post={post} large={large} startAt={startAt} onError={onError} />}

      {post.kind === "collab" && (
        <div className="flex flex-wrap items-center gap-3.5 rounded-2xl border border-dashed border-th-hover bg-th-bg p-4">
          <span className="flex min-w-[220px] flex-1 flex-col gap-1.5">
            <span className="font-mono text-[11px] font-semibold tracking-[0.1em] text-th-link">PEDIDO DE PARCERIA</span>
            <span className="text-[17px] font-bold">{post.collabTitle}</span>
            {post.collabTags.length > 0 && (
              <span className="flex flex-wrap gap-1.5">
                {post.collabTags.map((tag) => (
                  <span key={tag} className="rounded-lg bg-th-raised px-2 py-0.5 text-xs text-th-text2">
                    {tag}
                  </span>
                ))}
              </span>
            )}
          </span>
          {onInterest && !post.isMine && (
            <button type="button" className={post.interested ? "btn-secondary" : "btn-primary"} disabled={post.interested || interestBusy} onClick={onInterest}>
              {post.interested ? (
                <>
                  <Check size={16} aria-hidden="true" /> Interesse enviado
                </>
              ) : (
                "Quero participar"
              )}
            </button>
          )}
        </div>
      )}

      {post.kind === "event" && post.event && (
        <Link to={`/e/${post.event.slug}`} className="flex items-center gap-3.5 rounded-2xl border border-th-line bg-th-bg p-3 text-th-text no-underline hover:border-th-hover hover:text-th-text">
          <Flyer event={{ name: post.event.name, coverUrl: post.event.coverUrl, type: post.event.type }} className="h-[110px] w-[88px] flex-none rounded-xl" titleClass="text-[15px]" showKind={false} />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="font-mono text-[11px] font-semibold tracking-[0.1em] text-th-lilac">
              {post.event.callOpenNow ? `CHAMADA ABERTA${post.event.callDeadline ? ` · ATÉ ${shortDate(post.event.callDeadline)}` : ""}` : "EVENTO"}
            </span>
            <span className="text-[17px] font-bold">{post.event.name}</span>
            <span className="text-[13px] text-th-text2">{[eventDateLabel(post.event.startsAt), post.event.venueName].filter(Boolean).join(" · ")}</span>
            <span className="mt-1 self-start rounded-[10px] bg-white px-3.5 py-2 text-[13px] font-semibold text-th-bg">
              {post.event.callOpenNow ? "Ver evento e se inscrever" : "Ver evento"}
            </span>
          </span>
        </Link>
      )}

      {post.kind === "playlist" && post.playlist && (
        <Link to={`/playlists/${post.playlist.id}`} className="flex items-center gap-3.5 rounded-2xl border border-th-line bg-th-bg p-3 text-th-text no-underline hover:border-th-hover hover:text-th-text">
          {post.playlist.coverUrl ? (
            <img src={post.playlist.coverUrl} alt="" className="h-[72px] w-[72px] flex-none rounded-xl object-cover" />
          ) : (
            <span aria-hidden="true" className="flex h-[72px] w-[72px] flex-none items-center justify-center rounded-xl bg-[#AEB9DE] text-[#0E1326]">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M3 6h12M3 12h12M3 18h7" />
                <path d="M17 18V8l4-1" />
                <circle cx="15" cy="18" r="2" />
              </svg>
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="truncate text-base font-bold">{post.playlist.name}</span>
            <span className="text-[13px] text-th-muted">{post.playlist.trackCount} {post.playlist.trackCount === 1 ? "faixa" : "faixas"} · Playlist pública</span>
          </span>
          <span className="btn-secondary min-h-[40px] text-sm">Ouvir</span>
        </Link>
      )}

      {post.kind === "milestone" && post.milestone && (
        <div className="flex items-center gap-3.5 rounded-2xl border border-[#2E4A3A] bg-[#16251D] px-4 py-3.5">
          <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-stage-finished text-[#08261A]">
            <Check size={22} strokeWidth={3} />
          </span>
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="text-[15px] font-bold">“{post.milestone.projectName}” foi para Finalizado</span>
            <span className="text-[13px] text-th-text2">
              {post.milestone.versions} {post.milestone.versions === 1 ? "versão" : "versões"} · {post.milestone.partners} {post.milestone.partners === 1 ? "parceiro" : "parceiros"} ·{" "}
              {post.milestone.days} {post.milestone.days === 1 ? "dia" : "dias"} do rascunho à master
            </span>
          </span>
        </div>
      )}

      {post.kind === "image" && post.imageUrl && <img src={post.imageUrl} alt="" className="max-h-[520px] w-full rounded-2xl border border-th-line object-cover" />}

      {post.repostOf && (
        <Link to={`/p/${post.repostOf.shortId}`} className="flex flex-col gap-1.5 rounded-2xl border border-th-line bg-th-bg p-3.5 text-th-text no-underline hover:border-th-hover hover:text-th-text">
          <span className="flex items-center gap-2 text-[13px]">
            <Avatar user={post.repostOf.author} size="xs" />
            <b>{post.repostOf.author?.name}</b>
            <span className="text-th-muted">· {timeAgo(post.repostOf.createdAt)}</span>
          </span>
          <span className="line-clamp-3 text-sm text-th-text2">{post.repostOf.content}</span>
        </Link>
      )}
    </>
  );
}

function PostMenu({ post, onChanged, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (event) => !ref.current?.contains(event.target) && setOpen(false);
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(postUrl(post.shortId));
      setNote("Link copiado");
      setTimeout(() => setOpen(false), 700);
    } catch {
      setNote("Não deu para copiar");
    }
  }

  async function togglePublic() {
    await apiRequest(`/community/posts/${post.id}`, { method: "PATCH", body: { publicLink: !post.publicLink } });
    onChanged({ publicLink: !post.publicLink });
    setOpen(false);
  }

  async function remove() {
    if (!window.confirm("Apagar esta publicação? Curtidas e comentários também somem.")) return;
    await apiRequest(`/community/posts/${post.id}`, { method: "DELETE" });
    onDeleted();
  }

  const item = "flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm text-th-text2 hover:bg-th-raised hover:text-th-text";
  return (
    <div ref={ref} className="relative">
      <button type="button" className="btn-ghost h-11 w-11 px-0" aria-haspopup="menu" aria-expanded={open} aria-label={`Mais opções da publicação de ${post.author?.name}`} onClick={() => setOpen((v) => !v)}>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-56 rounded-xl border border-th-line2 bg-th-surface p-1.5 shadow-2xl">
          <button role="menuitem" type="button" className={item} onClick={copy}>
            {note || "Copiar link"}
          </button>
          <Link role="menuitem" to={`/profile/${post.author?.username}`} className={`${item} no-underline`}>
            Ver perfil de {post.author?.name?.split(" ")[0]}
          </Link>
          {post.isMine && (
            <>
              <button role="menuitem" type="button" className={item} onClick={togglePublic}>
                {post.publicLink ? "Link só para quem tem conta" : "Deixar o link público"}
              </button>
              <button role="menuitem" type="button" className={`${item} text-th-danger hover:text-th-danger`} onClick={remove}>
                Apagar publicação
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Card de uma publicação no feed.
export default function PostCard({ post: initial, showReason, onTag, onShare, onDeleted }) {
  const [post, setPost] = useState(initial);
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => setPost(initial), [initial]);

  const patch = (changes) => setPost((prev) => ({ ...prev, ...changes }));

  async function like() {
    setBusy("like");
    const liked = !post.liked;
    patch({ liked, counts: { ...post.counts, likes: post.counts.likes + (liked ? 1 : -1) } });
    try {
      await apiRequest(`/feed/social/${post.id}/like`, { method: "POST" });
    } catch (err) {
      patch({ liked: !liked, counts: post.counts });
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function save() {
    const saved = !post.saved;
    patch({ saved, counts: { ...post.counts, saves: post.counts.saves + (saved ? 1 : -1) } });
    try {
      await apiRequest(`/feed/social/${post.id}/save`, { method: saved ? "POST" : "DELETE" });
    } catch (err) {
      patch({ saved: !saved, counts: post.counts });
      setError(err.message);
    }
  }

  async function interest() {
    setBusy("interest");
    try {
      await apiRequest(`/community/posts/${post.id}/interest`, { method: "POST" });
      patch({ interested: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function sendComment(event) {
    event.preventDefault();
    const content = comment.trim();
    if (!content) return;
    setBusy("comment");
    setError("");
    try {
      const created = await apiRequest(`/feed/social/${post.id}/comment`, { method: "POST", body: { content } });
      setComment("");
      patch({ thread: [...post.thread, created], counts: { ...post.counts, comments: post.counts.comments + 1 } });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  const headingId = `h-${post.id}`;
  const action = "inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-2.5 text-sm sm:px-3 text-th-text2 transition hover:bg-th-raised hover:text-white";

  return (
    <article aria-labelledby={headingId} className="flex flex-col gap-3.5 rounded-[20px] border border-th-line bg-th-surface p-[18px]">
      {showReason && post.reason && (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-th-muted">
          <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#D9B8E3" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d={REASON_ICONS[post.reason.icon] || REASON_ICONS.chat} />
          </svg>
          {post.reason.label}
        </span>
      )}
      <header className="flex items-center gap-3">
        <Link to={`/profile/${post.author?.username}`} aria-hidden="true" tabIndex={-1}>
          <Avatar user={post.author} />
        </Link>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span id={headingId} className="truncate text-[15px] font-semibold">
            <Link to={`/profile/${post.author?.username}`} className="text-th-text no-underline hover:text-th-text hover:underline">
              {post.author?.name}
            </Link>{" "}
            <span className="font-normal text-th-muted">@{post.author?.username}</span>
          </span>
          <span className="text-[13px] text-th-muted">
            {[post.author?.role, null].filter(Boolean).join("")}
            {post.author?.role ? " · " : ""}
            <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
          </span>
        </span>
        <PostMenu post={post} onChanged={patch} onDeleted={() => onDeleted?.(post.id)} />
      </header>

      <PostText text={post.content} onTag={onTag} />
      <PostAttachment post={post} onError={setError} onInterest={interest} interestBusy={busy === "interest"} />

      {error && (
        <p role="alert" className="text-sm text-th-danger">
          {error}
        </p>
      )}

      <div className="-mx-1.5 flex flex-wrap items-center gap-0.5 border-t border-th-line pt-2">
        <button type="button" className={action} aria-pressed={post.liked} disabled={busy === "like"} onClick={like} style={{ color: post.liked ? "#F2A7C8" : undefined }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={post.liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
          </svg>
          <span className="hidden sm:inline">Curtir · </span>
          <span className="sr-only sm:hidden">Curtir, </span>
          {post.counts.likes}
        </button>
        <button type="button" className={action} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M4 5h16v11H9l-5 4z" />
          </svg>
          <span className="hidden sm:inline">Comentar · </span>
          <span className="sr-only sm:hidden">Comentar, </span>
          {post.counts.comments}
        </button>
        <button type="button" className={action} aria-pressed={post.saved} onClick={save} style={{ color: post.saved ? "#D9B8E3" : undefined }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={post.saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M6 3h12v18l-6-4-6 4z" />
          </svg>
          <span className="sr-only sm:not-sr-only">{post.saved ? "Salvo" : "Salvar"}</span>
        </button>
        <span className="flex-1" />
        <button type="button" className={`${action} font-semibold text-th-text`} onClick={() => onShare?.(post, (shares) => patch({ counts: { ...post.counts, shares } }))}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12v7h16v-7M12 3v12M7 8l5-5 5 5" />
          </svg>
          Compartilhar · {post.counts.shares}
        </button>
      </div>

      {open && (
        <div className="flex flex-col gap-2.5">
          {post.thread.map((item) => (
            <div key={item.id} className="flex gap-2.5">
              <Avatar user={item.user} size="sm" className="mt-0.5 h-8 w-8" />
              <span className="flex flex-1 flex-col gap-1 rounded-xl bg-th-bg px-3 py-2.5">
                <span className="text-[13px]">
                  <b>{item.user?.name}</b> <span className="text-th-muted">· {timeAgo(item.createdAt)}</span>
                </span>
                <span className="whitespace-pre-line break-words text-sm leading-snug text-[#E6E3EA]">{item.content}</span>
              </span>
            </div>
          ))}
          <form onSubmit={sendComment} className="flex gap-2 pl-[42px]">
            <label htmlFor={`c-${post.id}`} className="sr-only">
              Escreva um comentário
            </label>
            <input id={`c-${post.id}`} className="input rounded-full" maxLength={1000} placeholder="Escreva um comentário…" value={comment} onChange={(e) => setComment(e.target.value)} />
            <button type="submit" className="btn-primary flex-none" disabled={busy === "comment" || !comment.trim()}>
              Enviar
            </button>
          </form>
          {post.counts.comments > post.thread.length && (
            <Link to={`/p/${post.shortId}`} className="pl-[42px] text-[13px]">
              Ver todos os {post.counts.comments} comentários
            </Link>
          )}
        </div>
      )}
    </article>
  );
}
