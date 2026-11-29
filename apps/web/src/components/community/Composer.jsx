import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { apiRequest, apiUpload } from "../../api/client";
import { Avatar } from "../ui/Avatar";
import { ErrorNote } from "../ui/States";
import { track as trackEvent } from "../../lib/analytics";

const ATTACH = [
  { id: "track", label: "Faixa ou versão", color: "#D49AE6", icon: <><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></> },
  { id: "collab", label: "Pedir parceria", color: "#AEB9DE", icon: <><circle cx="9" cy="8" r="4" /><path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6" /></> },
  { id: "event", label: "Evento", color: "#E9B872", icon: <path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z" /> },
  { id: "playlist", label: "Playlist", color: "#7ED6A2", icon: <><path d="M3 6h12M3 12h12M3 18h7" /><path d="M17 18V8l4-1" /><circle cx="15" cy="18" r="2" /></> },
  { id: "image", label: "Imagem", color: "#CFCAD6", icon: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 8" /></> },
];

const PLACEHOLDER = {
  track: "Conte sobre a faixa. Pedindo feedback? Diga o minuto, tipo 1:24.",
  collab: "Conte o que já tem pronto e como pensa em dividir.",
  event: "Chame a galera para o evento.",
  playlist: "Por que vale ouvir essa playlist?",
  image: "Escreva uma legenda (opcional).",
};

// Caixa de criar publicação, com anexos por tipo.
const Composer = forwardRef(function Composer({ user, onCreated }, ref) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState("");
  const [options, setOptions] = useState(null);
  const [choice, setChoice] = useState({});
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef(null);
  const imageRef = useRef(null);

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }));

  async function pick(next) {
    setError("");
    if (kind === next) {
      setKind("");
      setChoice({});
      return;
    }
    setKind(next);
    setChoice({});
    if (next === "image") {
      imageRef.current?.click();
      return;
    }
    if (!options && next !== "collab") {
      try {
        setOptions(await apiRequest("/community/shareables"));
      } catch (err) {
        setError(err.message);
      }
    }
  }

  async function uploadImage(file) {
    if (!file) {
      if (!choice.imageUrl) setKind("");
      return;
    }
    if (!["image/png", "image/jpeg"].includes(file.type)) return setError("A imagem precisa ser PNG ou JPG.");
    if (file.size > 5 * 1024 * 1024) return setError("A imagem pode ter no máximo 5 MB.");
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      form.append("image", file);
      const data = await apiUpload("/community/image", form);
      setChoice({ imageUrl: data.imageUrl, preview: URL.createObjectURL(file) });
    } catch (err) {
      setError(err.message);
      setKind("");
    } finally {
      setUploading(false);
      if (imageRef.current) imageRef.current.value = "";
    }
  }

  function body() {
    const content = text.trim();
    if (!kind) return { kind: "text", content };
    if (kind === "track") {
      if (choice.milestone) return { kind: "milestone", content, projectId: choice.milestone };
      return { kind: "track", content, fileId: choice.fileId, feedback: Boolean(choice.feedback) };
    }
    if (kind === "collab") {
      const tags = String(choice.tags || "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);
      return { kind: "collab", content, collabTitle: (choice.title || "").trim(), collabTags: tags };
    }
    if (kind === "event") return { kind: "event", content, projectId: choice.projectId };
    if (kind === "playlist") return { kind: "playlist", content, playlistId: choice.playlistId };
    return { kind: "image", content, imageUrl: choice.imageUrl };
  }

  async function submit(event) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      const payload = body();
      const created = await apiRequest("/community", { method: "POST", body: payload });
      trackEvent("publicacao_criada", { tipo: payload.kind });
      setText("");
      setKind("");
      setChoice({});
      onCreated?.(created);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  const ready = kind === "image" ? Boolean(choice.imageUrl) : kind ? true : Boolean(text.trim());
  const select = "input";
  const set = (field) => (e) => setChoice((prev) => ({ ...prev, [field]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  return (
    <section aria-label="Criar publicação" className="card flex flex-col gap-3 p-4">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <Avatar user={user} />
          <label htmlFor="nova-pub" className="sr-only">
            Escreva uma publicação
          </label>
          <textarea
            id="nova-pub"
            ref={inputRef}
            rows={text ? 3 : 1}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={PLACEHOLDER[kind] || "Compartilhe o que está criando…"}
            className="input min-h-[44px] resize-none rounded-[22px] bg-th-bg py-2.5"
          />
        </div>

        {kind && kind !== "image" && (
          <div className="ml-[52px] flex flex-col gap-2.5 rounded-xl border border-th-line bg-th-bg p-3.5">
            <div className="flex items-center">
              <span className="flex-1 text-[13px] font-semibold text-th-text2">{ATTACH.find((a) => a.id === kind).label}</span>
              <button type="button" className="btn-ghost h-8 min-h-[32px] w-8 px-0" aria-label="Remover anexo" onClick={() => pick(kind)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {kind === "track" &&
              options &&
              (options.versions.length || options.milestones.length ? (
                <>
                  <label className="flex flex-col gap-1.5 text-xs text-th-muted">
                    O que compartilhar
                    <select
                      className={select}
                      value={choice.fileId ? `f:${choice.fileId}` : choice.milestone ? `m:${choice.milestone}` : ""}
                      onChange={(e) => {
                        const [type, value] = e.target.value.split(":");
                        setChoice((prev) => ({ ...prev, fileId: type === "f" ? value : undefined, milestone: type === "m" ? value : undefined }));
                      }}
                    >
                      <option value="">Escolha…</option>
                      {options.versions.length > 0 && (
                        <optgroup label="Versões de áudio">
                          {options.versions.map((v) => (
                            <option key={v.fileId} value={`f:${v.fileId}`}>
                              {v.project}
                              {v.version ? ` · ${v.version}` : ""}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {options.milestones.length > 0 && (
                        <optgroup label="Contar que a faixa foi finalizada">
                          {options.milestones.map((m) => (
                            <option key={m.projectId} value={`m:${m.projectId}`}>
                              “{m.name}” foi para Finalizado
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  {choice.fileId && (
                    <label className="flex items-center gap-2.5 text-sm">
                      <input type="checkbox" checked={Boolean(choice.feedback)} onChange={set("feedback")} className="h-5 w-5 accent-[#D9B8E3]" />
                      Estou pedindo feedback
                    </label>
                  )}
                  <p className="text-xs text-th-muted">Quem vê a publicação ouve só essa versão. As outras continuam com a equipe do projeto.</p>
                </>
              ) : (
                <p className="text-sm text-th-muted">
                  Você ainda não tem versões de áudio. <Link to="/projects?novo=1">Crie um projeto</Link> e envie a primeira.
                </p>
              ))}

            {kind === "collab" && (
              <div className="grid gap-2.5 sm:grid-cols-[1.4fr_1fr]">
                <label className="flex flex-col gap-1.5 text-xs text-th-muted">
                  O que você procura
                  <input className="input" maxLength={100} value={choice.title || ""} onChange={set("title")} placeholder="Procuro voz feminina para drill melódico" />
                </label>
                <label className="flex flex-col gap-1.5 text-xs text-th-muted">
                  Etiquetas (separe por vírgula)
                  <input className="input" maxLength={130} value={choice.tags || ""} onChange={set("tags")} placeholder="Drill, 140 BPM, remoto" />
                </label>
              </div>
            )}

            {kind === "event" &&
              options &&
              (options.events.length ? (
                <select className={select} value={choice.projectId || ""} onChange={set("projectId")} aria-label="Evento">
                  <option value="">Escolha o evento…</option>
                  {options.events.map((e) => (
                    <option key={e.projectId} value={e.projectId}>
                      {e.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-sm text-th-muted">
                  Para divulgar aqui, publique a página do evento primeiro. <Link to="/eventos">Ver meus eventos</Link>
                </p>
              ))}

            {kind === "playlist" &&
              options &&
              (options.playlists.length ? (
                <select className={select} value={choice.playlistId || ""} onChange={set("playlistId")} aria-label="Playlist">
                  <option value="">Escolha a playlist…</option>
                  {options.playlists.map((p) => (
                    <option key={p.playlistId} value={p.playlistId}>
                      {p.name} ({p.trackCount})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-sm text-th-muted">
                  Só playlists públicas podem ser divulgadas. <Link to="/playlists">Ver minhas playlists</Link>
                </p>
              ))}
          </div>
        )}

        {kind === "image" && (choice.preview || uploading) && (
          <div className="relative ml-[52px] self-start">
            {uploading ? (
              <span className="block rounded-xl bg-th-raised px-4 py-6 text-sm text-th-muted">Enviando imagem…</span>
            ) : (
              <img src={choice.preview} alt="Prévia da imagem" className="max-h-60 rounded-xl border border-th-line object-cover" />
            )}
            {!uploading && (
              <button type="button" aria-label="Remover imagem" onClick={() => pick("image")} className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white">
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1 pl-[52px]">
          {ATTACH.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={kind === item.id}
              onClick={() => pick(item.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-3 text-sm transition hover:bg-th-raised hover:text-white ${kind === item.id ? "bg-th-raised text-white" : "text-th-text2"}`}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={item.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {item.icon}
              </svg>
              {item.label}
            </button>
          ))}
          {ready && (
            <button type="submit" className="btn-primary ml-auto" disabled={sending || uploading}>
              {sending ? "Publicando…" : "Publicar"}
            </button>
          )}
        </div>
        <input ref={imageRef} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => uploadImage(e.target.files?.[0])} />
        <ErrorNote>{error}</ErrorNote>
      </form>
    </section>
  );
});

export default Composer;
