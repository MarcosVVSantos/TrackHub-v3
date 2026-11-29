import { useEffect, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import PublicShell from "../components/events/PublicShell";
import { Avatar } from "../components/ui/Avatar";
import { ErrorNote, SkeletonBlock } from "../components/ui/States";
import { PostAttachment, PostText } from "../components/community/PostCard";
import { timeAgo } from "../lib/format";

const KIND_LABEL = { track: "Faixa", collab: "Pedido de parceria", event: "Evento", playlist: "Playlist", milestone: "Faixa finalizada", image: "Imagem", text: "Publicação" };

function publishedLabel(iso) {
  const date = new Date(iso);
  const today = new Date();
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === today.toDateString()) return `publicado hoje, ${time}`;
  return `publicado em ${date.toLocaleDateString("pt-BR", { day: "numeric", month: "long" })}`;
}

// Página aberta de uma publicação (/p/<código>): quem não tem conta vê a publicação e ouve a prévia.
// Logado: vê todos os comentários, curte e comenta.
export default function PublicPost() {
  const { shortId } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();
  const { user, loading } = useAuth() || {};
  const [post, setPost] = useState(null);
  const [state, setState] = useState("loading");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const startAt = Math.max(0, Math.min(36000, Number(search.get("t")) || 0));

  useEffect(() => {
    if (loading) return;
    setState("loading");
    apiRequest(`/public/posts/${encodeURIComponent(shortId)}`)
      .then((data) => {
        setPost(data);
        setState("ok");
        document.title = `${data.author?.name} no TrackHub`;
      })
      .catch((err) => setState(err.code === "LOGIN_REQUIRED" ? "login" : "missing"));
    return () => {
      document.title = "TrackHub";
    };
  }, [shortId, loading, user?.id]);

  async function like() {
    const liked = !post.liked;
    setPost((prev) => ({ ...prev, liked, counts: { ...prev.counts, likes: prev.counts.likes + (liked ? 1 : -1) } }));
    try {
      await apiRequest(`/feed/social/${post.id}/like`, { method: "POST" });
    } catch (err) {
      setError(err.message);
    }
  }

  async function send(event) {
    event.preventDefault();
    if (!comment.trim()) return;
    setBusy(true);
    setError("");
    try {
      const created = await apiRequest(`/feed/social/${post.id}/comment`, { method: "POST", body: { content: comment.trim() } });
      setComment("");
      setPost((prev) => ({ ...prev, thread: [...prev.thread, created], counts: { ...prev.counts, comments: prev.counts.comments + 1 } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function interest() {
    try {
      await apiRequest(`/community/posts/${post.id}/interest`, { method: "POST" });
      setPost((prev) => ({ ...prev, interested: true }));
    } catch (err) {
      setError(err.message);
    }
  }

  const from = { from: location.pathname + location.search };

  if (state === "login" || state === "missing") {
    return (
      <PublicShell>
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 px-6 py-24 text-center">
          <h1 className="text-3xl font-bold">{state === "login" ? "Publicação só para quem tem conta" : "Publicação não encontrada"}</h1>
          <p className="text-th-text2">{state === "login" ? "Quem publicou deixou o link só para membros do TrackHub. É grátis e rápido entrar." : "O link pode estar errado, ou a publicação foi apagada."}</p>
          {state === "login" ? (
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link to="/login" state={from} className="btn-primary no-underline hover:text-th-bg">
                Entrar
              </Link>
              <Link to="/register" state={from} className="btn-secondary no-underline">
                Criar conta grátis
              </Link>
            </div>
          ) : (
            <Link to={user ? "/comunidade" : "/"} className="btn-secondary no-underline">
              {user ? "Ir para a Comunidade" : "Conhecer o TrackHub"}
            </Link>
          )}
        </div>
      </PublicShell>
    );
  }

  if (state === "loading" || !post) {
    return (
      <PublicShell>
        <div className="mx-auto flex max-w-[1120px] flex-wrap gap-8 px-6 py-10">
          <SkeletonBlock className="h-96 flex-[999_1_520px]" />
          <SkeletonBlock className="h-64 flex-[1_1_300px]" />
        </div>
      </PublicShell>
    );
  }

  const author = post.author || {};
  const firstName = author.name?.split(" ")[0];
  const hidden = post.counts.comments - post.thread.length;

  return (
    <PublicShell>
      <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-start gap-8 px-4 pb-16 pt-10 sm:px-6">
        <article aria-labelledby="pp-autor" className="card flex min-w-0 flex-[999_1_520px] flex-col gap-[18px] rounded-3xl p-6">
          <header className="flex flex-wrap items-center gap-3.5">
            <Avatar user={author} size="lg" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span id="pp-autor" className="text-lg font-bold">
                {author.name} <span className="font-normal text-th-muted">@{author.username}</span>
              </span>
              <span className="text-sm text-th-muted">{[author.role, author.city, publishedLabel(post.createdAt)].filter(Boolean).join(" · ")}</span>
            </span>
            <Link to={`/profile/${author.username}`} state={user ? undefined : from} className="btn-secondary no-underline">
              Ver perfil
            </Link>
          </header>

          <PostText text={post.content} large />
          <PostAttachment post={post} large startAt={startAt} onError={setError} onInterest={user ? interest : undefined} />
          {post.kind === "track" && post.audio && <p className="-mt-2 text-[13px] text-th-muted">A faixa completa e as outras versões ficam com a equipe do projeto.</p>}
          {post.kind === "collab" && !user && (
            <Link to="/register" state={from} className="btn-primary self-start no-underline hover:text-th-bg">
              Criar conta para participar
            </Link>
          )}

          <div className="flex flex-wrap items-center gap-[18px] text-sm text-th-text2">
            {user ? (
              <button type="button" onClick={like} aria-pressed={post.liked} className="inline-flex items-center gap-1.5 hover:text-white" style={{ color: post.liked ? "#F2A7C8" : undefined }}>
                <b className="text-th-text">{post.counts.likes}</b> {post.liked ? "curtidas · você curtiu" : "curtidas · Curtir"}
              </button>
            ) : (
              <span>
                <b className="text-th-text">{post.counts.likes}</b> curtidas
              </span>
            )}
            <span>
              <b className="text-th-text">{post.counts.comments}</b> comentários
            </span>
            <span>
              <b className="text-th-text">{post.counts.shares}</b> compartilhamentos
            </span>
          </div>

          <ErrorNote>{error}</ErrorNote>

          <section aria-labelledby="pp-coment" className="flex flex-col gap-3 border-t border-th-line pt-[18px]">
            <h2 id="pp-coment" className="text-base font-semibold">
              Comentários
            </h2>
            {post.thread.length === 0 && <p className="text-sm text-th-muted">Ninguém comentou ainda.</p>}
            {post.thread.map((item) => (
              <div key={item.id} className="flex gap-3">
                <Avatar user={item.user} size="sm" className="h-9 w-9" />
                <span className="flex flex-1 flex-col gap-1 rounded-[14px] bg-th-bg px-3.5 py-3">
                  <span className="text-sm">
                    <b>{item.user?.name}</b> <span className="text-th-muted">· {item.user?.role || timeAgo(item.createdAt)}</span>
                  </span>
                  <span className="whitespace-pre-line break-words text-[15px] leading-snug text-[#E6E3EA]">{item.content}</span>
                </span>
              </div>
            ))}
            {user ? (
              <form onSubmit={send} className="flex gap-2">
                <label htmlFor="pp-novo" className="sr-only">
                  Escreva um comentário
                </label>
                <input id="pp-novo" className="input rounded-full" maxLength={1000} placeholder="Escreva um comentário…" value={comment} onChange={(e) => setComment(e.target.value)} />
                <button type="submit" className="btn-primary flex-none" disabled={busy || !comment.trim()}>
                  Enviar
                </button>
              </form>
            ) : (
              <Link to="/login" state={from} className="btn-secondary self-start no-underline">
                {hidden > 0 ? `Entrar para ver os ${post.counts.comments} comentários e responder` : "Entrar para comentar"}
              </Link>
            )}
          </section>
        </article>

        <aside aria-label="Conheça o TrackHub" className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          {!user && (
            <section aria-labelledby="pp-cta" className="flex flex-col gap-3.5 rounded-3xl bg-th-text p-7 text-th-bg">
              <h2 id="pp-cta" className="text-[26px] font-extrabold leading-[1.05] tracking-tight">
                Curtiu? Entre para comentar e colaborar com {firstName}.
              </h2>
              <p className="text-[15px] leading-relaxed text-[#4A4452]">No TrackHub, produtores e artistas criam faixas juntos: versões, comentários no segundo exato e parceiros novos.</p>
              <Link to="/register" state={from} className="flex min-h-[52px] items-center justify-center rounded-[14px] bg-th-bg text-base font-bold text-white no-underline hover:bg-black hover:text-white">
                Criar conta grátis
              </Link>
              <Link to="/login" state={from} className="flex min-h-[44px] items-center justify-center text-sm font-medium text-th-bg hover:text-th-bg">
                Já tenho conta · Entrar
              </Link>
            </section>
          )}
          {post.moreFromAuthor?.length > 0 && (
            <section aria-labelledby="pp-mais" className="card flex flex-col gap-3 p-[18px]">
              <h2 id="pp-mais" className="text-[15px] font-semibold">
                Mais de {firstName}
              </h2>
              {post.moreFromAuthor.map((item) => (
                <Link key={item.shortId} to={`/p/${item.shortId}`} className="flex items-center gap-3 text-th-text no-underline hover:text-th-text">
                  <span aria-hidden="true" className="h-11 w-11 flex-none rounded-[10px] bg-th-raised" />
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-sm">{item.collabTitle || item.content || KIND_LABEL[item.kind]}</b>
                    <span className="text-xs text-th-muted">
                      {KIND_LABEL[item.kind]} · {timeAgo(item.createdAt)}
                    </span>
                  </span>
                </Link>
              ))}
            </section>
          )}
          {user && (
            <Link to="/comunidade" className="btn-secondary no-underline">
              Ir para a Comunidade
            </Link>
          )}
        </aside>
      </div>
    </PublicShell>
  );
}
