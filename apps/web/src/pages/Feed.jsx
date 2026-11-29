import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowUp, Info, Plus, X } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { ErrorNote, SkeletonBlock } from "../components/ui/States";
import Composer from "../components/community/Composer";
import PostCard from "../components/community/PostCard";
import ShareModal from "../components/community/ShareModal";
import CommunitySidebar from "../components/community/CommunitySidebar";
import { KINDS, SORTS } from "../lib/community";

const NEW_POSTS_POLL_MS = 60 * 1000;

// Comunidade: feed com "Relevantes" e "Mais recentes", filtros por tipo e por #hashtag.
// O estado dos filtros fica na URL (?ordem=, ?tipo=, ?tag=) para dar para voltar e compartilhar.
export default function Feed() {
  const { user } = useAuth() || {};
  const [params, setParams] = useSearchParams();
  const sort = SORTS.some((s) => s.id === params.get("ordem")) ? params.get("ordem") : "rel";
  const kind = KINDS.some((k) => k.id === params.get("tipo")) ? params.get("tipo") : "all";
  const tag = params.get("tag") || "";

  const [posts, setPosts] = useState(null);
  const [next, setNext] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const [sidebar, setSidebar] = useState(null);
  const [sharing, setSharing] = useState(null);
  // No celular a caixa de publicar fica escondida atrás do botão "+", como no canvas.
  const [composeOpen, setComposeOpen] = useState(false);
  const composerRef = useRef(null);
  const infoRef = useRef(null);

  function setFilter(key, value) {
    const copy = new URLSearchParams(params);
    if (value) copy.set(key, value);
    else copy.delete(key);
    setParams(copy, { replace: true });
  }

  const query = useCallback(
    (extra = "") => `/community?sort=${sort}&kind=${kind}${tag ? `&tag=${encodeURIComponent(tag)}` : ""}${extra}`,
    [sort, kind, tag]
  );

  const load = useCallback(async () => {
    setPosts(null);
    setError("");
    setNewCount(0);
    try {
      const data = await apiRequest(query());
      setPosts(data.items);
      setNext(sort === "rec" ? data.nextBefore : data.nextPage);
    } catch (err) {
      setError(err.message);
      setPosts([]);
    }
  }, [query, sort]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    apiRequest("/community/sidebar").then(setSidebar).catch(() => {});
  }, []);

  // Em "Mais recentes", avisa quando chegam publicações novas (sem pular a tela sozinho).
  useEffect(() => {
    if (sort !== "rec" || !posts?.length) return undefined;
    const since = posts[0].createdAt;
    const timer = setInterval(() => {
      apiRequest(`/community/new-count?since=${encodeURIComponent(since)}`)
        .then((data) => setNewCount(data.count))
        .catch(() => {});
    }, NEW_POSTS_POLL_MS);
    return () => clearInterval(timer);
  }, [sort, posts]);

  useEffect(() => {
    if (!infoOpen) return undefined;
    const onClick = (event) => !infoRef.current?.contains(event.target) && setInfoOpen(false);
    const onKey = (event) => event.key === "Escape" && setInfoOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [infoOpen]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const extra = sort === "rec" ? `&before=${encodeURIComponent(next)}` : `&page=${next}`;
      const data = await apiRequest(query(extra));
      setPosts((prev) => [...prev, ...data.items.filter((item) => !prev.some((p) => p.id === item.id))]);
      setNext(sort === "rec" ? data.nextBefore : data.nextPage);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMore(false);
    }
  }

  function created(post) {
    setPosts((prev) => [post, ...(prev || [])]);
  }

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-wrap items-start justify-center gap-8 px-3 pb-16 pt-5 sm:px-6 lg:pt-8">
      <div className="flex min-w-0 max-w-[680px] flex-[1_1_520px] flex-col gap-[18px]">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="flex-1 text-2xl font-bold tracking-tight sm:text-[32px]">Comunidade</h1>
          <button type="button" className="btn-icon sm:hidden" aria-label="Escrever publicação" aria-expanded={composeOpen} onClick={() => {
              setComposeOpen((v) => !v);
              setTimeout(() => composerRef.current?.focus(), 50);
            }}>
            <Plus size={18} aria-hidden="true" />
          </button>
          <div ref={infoRef} className="relative flex w-full items-center gap-1.5 sm:w-auto">
            <div role="radiogroup" aria-label="Ordenar publicações" className="grid flex-1 grid-cols-2 rounded-xl border border-th-line bg-th-surface p-1 sm:flex">
              {SORTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={sort === item.id}
                  onClick={() => setFilter("ordem", item.id === "rel" ? "" : item.id)}
                  className={`flex min-h-[38px] items-center justify-center gap-2 rounded-[9px] px-3.5 text-sm font-semibold ${sort === item.id ? "bg-white text-th-bg" : "text-th-text2"}`}
                >
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={item.icon} />
                  </svg>
                  {item.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn-icon h-11 w-11 flex-none rounded-xl" aria-label="Como a ordem funciona" aria-expanded={infoOpen} onClick={() => setInfoOpen((v) => !v)}>
              <Info size={18} aria-hidden="true" />
            </button>
            {infoOpen && (
              <div role="dialog" aria-label="Como ordenamos a Comunidade" className="absolute right-0 top-[54px] z-20 flex w-[min(360px,calc(100vw-24px))] flex-col gap-3 rounded-2xl border border-th-line2 bg-th-surface p-[18px] shadow-2xl">
                <b className="text-[15px]">Como ordenamos a Comunidade</b>
                <p className="text-sm leading-relaxed text-th-text2">
                  <b className="text-th-text">Relevantes</b> mistura o que é recente com o que está gerando conversa: comentários e compartilhamentos pesam mais que curtidas. Ganham força quem você segue, os gêneros dos seus projetos e eventos perto de você.
                </p>
                <p className="text-sm leading-relaxed text-th-text2">Toda publicação perde força com o tempo, então nada fica preso no topo. Cada post mostra por que apareceu para você.</p>
                <p className="text-sm leading-relaxed text-th-text2">
                  <b className="text-th-text">Mais recentes</b> é a ordem do relógio: da mais nova para a mais antiga, sem filtro.
                </p>
              </div>
            )}
          </div>
        </div>

        <div role="group" aria-label="Filtrar por tipo" className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {KINDS.map((item) => (
            <button key={item.id} type="button" className="chip min-h-[40px] flex-none px-4 text-sm" aria-pressed={kind === item.id} onClick={() => setFilter("tipo", item.id === "all" ? "" : item.id)}>
              {item.label}
            </button>
          ))}
          {tag && (
            <button type="button" className="chip min-h-[40px] gap-2 border-th-lilac px-4 text-sm text-th-lilac" onClick={() => setFilter("tag", "")} aria-label={`Tirar filtro #${tag}`}>
              #{tag} <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className={composeOpen ? "" : "hidden sm:block"}>
          <Composer
            ref={composerRef}
            user={user}
            onCreated={(post) => {
              created(post);
              setComposeOpen(false);
            }}
          />
        </div>

        {sort === "rec" && newCount > 0 && (
          <button type="button" className="btn-secondary self-center rounded-full bg-th-surface" onClick={load}>
            <ArrowUp size={16} aria-hidden="true" />
            {newCount} {newCount === 1 ? "publicação nova" : "publicações novas"} · Mostrar
          </button>
        )}

        <p role="status" className="sr-only">
          {sort === "rel" ? "Mostrando as publicações mais relevantes primeiro" : "Mostrando as publicações mais recentes primeiro"}
        </p>

        <ErrorNote>{error}</ErrorNote>

        {!posts && [1, 2, 3].map((key) => <SkeletonBlock key={key} className="h-56" />)}

        {posts?.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            showReason={sort === "rel"}
            onTag={(value) => setFilter("tag", value)}
            onShare={(item, updateShares) => setSharing({ post: item, updateShares })}
            onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
          />
        ))}

        {posts?.length === 0 && !error && (
          <div className="card flex flex-col items-center gap-2.5 p-8 text-center">
            <b className="text-[17px]">Nada por aqui ainda</b>
            <span className="text-sm text-th-text2">{kind !== "all" || tag ? "Ninguém publicou desse tipo. Que tal ser o primeiro?" : "Seja a primeira pessoa a publicar: uma faixa, um pedido de parceria ou um evento."}</span>
          </div>
        )}

        {next !== null && next !== undefined && posts?.length > 0 && (
          <button type="button" className="btn-secondary self-center" disabled={loadingMore} onClick={loadMore}>
            {loadingMore ? "Carregando…" : "Carregar mais"}
          </button>
        )}
      </div>

      <CommunitySidebar data={sidebar} onTag={(value) => setFilter("tag", value)} />

      {sharing && (
        <ShareModal
          post={sharing.post}
          onClose={() => setSharing(null)}
          onShared={(shares) => sharing.updateShares?.(shares)}
          onReposted={(post) => {
            created(post);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}
    </div>
  );
}
