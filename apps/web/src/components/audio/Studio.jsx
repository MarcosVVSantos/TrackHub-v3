import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download } from "lucide-react";
import { apiRequest } from "../../api/client";
import { usePlayer } from "../../context/PlayerContext";
import { StudioEngine, checkCors } from "../../lib/studioEngine";
import { analyzeUrl } from "../../lib/audioPeaks";
import { fmt, hasLoudness, markerColor, matchGains, resamplePeaks, signed } from "../../lib/audioTools";
import { avatarColor, initials, timeAgo } from "../../lib/format";
import { versionOf } from "../project/TrackPanel";
import { Kbd, LilacChip } from "./bits";
import { AbPanel, CommentsPanel, LoopPanel, LufsPanel, MarkersPanel, PitchPanel, SingleVersionNote } from "./AudioPanels";

const TOOLS = [
  ["ab", "Comparar versões", "M7 4v16M17 4v16M3 8h8M13 16h8"],
  ["loop", "Loop", "M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"],
  ["markers", "Marcadores", "M5 21V4h11l-2 4 2 4H5"],
  ["pitch", "Tom e velocidade", "M3 12h4l3-8 4 16 3-8h4"],
  ["lufs", "Volume (LUFS)", "M4 20V10M9 20V4M14 20v-7M19 20v-11"],
];

const memberRole = (project, userId) => {
  if (userId === project.ownerId) return "dono";
  return project.members?.find((m) => m.userId === userId)?.roleLabel || null;
};

// Inicial colorida (mesma cor do avatar da pessoa).
function Dot({ user, size = 28, className = "", title }) {
  const name = user?.name || "";
  return (
    <span
      title={title}
      className={`flex flex-none items-center justify-center rounded-full border-[3px] border-th-surface font-bold text-th-sidebar ${className}`}
      style={{ width: size, height: size, fontSize: size < 27 ? 9 : 10, background: avatarColor(user?.id || name) }}
    >
      {initials(name)}
    </span>
  );
}

export default function Studio({
  project,
  files, // só áudios, do mais novo para o mais antigo (como vem da API)
  fileId,
  onSelectFile,
  currentUser,
  isOwner,
  canEdit,
  canComment,
  isVisitor,
  onUploadRequest,
  onFileUpdated,
  onReload,
}) {
  const player = usePlayer();
  const ordered = useMemo(() => [...files].reverse(), [files]); // v1, v2, v3... da esquerda para a direita
  const selected = files.find((file) => file.id === fileId) || files[0];

  const [tool, setTool] = useState("none");
  const [ab, setAb] = useState({ a: null, b: null, cur: "B" });
  const [match, setMatch] = useState(true);
  const [loop, setLoop] = useState({ a: 0, b: 0, on: false });
  const [semitones, setSemitones] = useState(0);
  const [speed, setSpeed] = useState(100);
  const [markers, setMarkers] = useState(project.markers || []);
  const [comments, setComments] = useState([]);
  const [error, setError] = useState("");
  const [cors, setCors] = useState(null); // null = ainda testando
  const [tick, setTick] = useState({ time: 0, duration: 0, playing: false, errorId: null });
  const [analyzing, setAnalyzing] = useState(() => new Set());
  const [dragging, setDragging] = useState(false);
  const engineRef = useRef(null);
  const dragRef = useRef(null);
  const waveRef = useRef(null);
  const [bars, setBars] = useState(120);

  useEffect(() => setMarkers(project.markers || []), [project.markers]);

  // ---------- A/B: quem é A, quem é B, quem você ouve ----------
  const fileById = useCallback((id) => files.find((file) => file.id === id), [files]);
  const abReady = tool === "ab" && files.length > 1 && fileById(ab.a) && fileById(ab.b);
  const heard = abReady ? fileById(ab.cur === "A" ? ab.a : ab.b) : selected;
  const partner = abReady ? fileById(ab.cur === "A" ? ab.b : ab.a) : null;

  function pickTool(id) {
    const next = tool === id ? "none" : id;
    if (tool === "ab" && next !== "ab" && heard) onSelectFile(heard.id); // sai do A/B ouvindo a mesma versão
    if (next === "ab" && files.length > 1) {
      const index = ordered.findIndex((file) => file.id === selected.id);
      const other = ordered[index - 1] || ordered[index + 1];
      setAb((prev) => (fileById(prev.a) && fileById(prev.b) ? prev : { a: other.id, b: selected.id, cur: "B" }));
    }
    setTool(next);
  }

  // ---------- motor ----------
  useEffect(() => {
    let alive = true;
    const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 3000));
    Promise.race([checkCors(files[0]?.url), timeout]).then((ok) => alive && setCors(Boolean(ok)));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (cors === null) return undefined;
    const engine = new StudioEngine({ cors, onTick: setTick });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [cors]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !heard) return;
    engine.setVersions({ activeId: heard.id, activeUrl: heard.url, partnerId: partner?.id || null, partnerUrl: partner?.url || null });
  }, [cors, heard?.id, heard?.url, partner?.id, partner?.url]);

  useEffect(() => {
    engineRef.current?.setGains(abReady && match ? matchGains(fileById(ab.a), fileById(ab.b)) || {} : {});
  }, [cors, abReady, match, ab.a, ab.b, heard?.id, files]);

  useEffect(() => engineRef.current?.setLoop(loop), [cors, loop]);
  useEffect(() => engineRef.current?.setSpeed(speed / 100), [cors, speed]);
  useEffect(() => {
    engineRef.current?.setSemitones(semitones).catch(() => setError("Não deu para ligar a mudança de tom neste navegador."));
  }, [cors, semitones]);

  // Um som de cada vez: se o player de baixo começar a tocar, o estúdio pausa.
  useEffect(() => {
    if (player?.isPlaying && engineRef.current?.playing) engineRef.current.pause();
  }, [player?.isPlaying]);

  const toggle = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!engine.playing && player?.isPlaying) player.togglePlay();
    engine.toggle();
  }, [player]);

  const seek = useCallback((t) => engineRef.current?.seek(t), []);
  const D = tick.duration || heard?.durationSec || 0;
  const pos = Math.min(tick.time, D || tick.time);

  // Atalhos: Espaço toca/pausa, setas andam 5 s (fora de campos de texto e botões).
  useEffect(() => {
    function onKey(event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      if (event.key === " " && !target.closest?.("button, a, [role='switch']")) {
        event.preventDefault();
        toggle();
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const engine = engineRef.current;
        if (engine) engine.seek(engine.time + (event.key === "ArrowLeft" ? -5 : 5));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  // Quantas barras cabem na onda (uma a cada ~5 px, no máximo 120).
  useEffect(() => {
    const el = waveRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setBars(Math.max(40, Math.min(120, Math.floor(entry.contentRect.width / 5)))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // ---------- comentários ----------
  useEffect(() => {
    setComments([]);
    if (!heard || !canComment) return;
    let alive = true;
    apiRequest(`/projects/${project.id}/files/${heard.id}/comments`)
      .then((list) => alive && setComments(list))
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [heard?.id, canComment]);

  async function addComment({ content, atSeconds = null, endSeconds = null }) {
    const created = await apiRequest(`/projects/${project.id}/files/${heard.id}/comments`, {
      method: "POST",
      body: { content, atSeconds, endSeconds },
    });
    setComments((list) => [...list, created].sort((a, b) => (a.atSeconds ?? 1e9) - (b.atSeconds ?? 1e9)));
    return created;
  }

  async function removeComment(comment) {
    try {
      await apiRequest(`/projects/${project.id}/files/${heard.id}/comments/${comment.id}`, { method: "DELETE" });
      setComments((list) => list.filter((item) => item.id !== comment.id));
    } catch (err) {
      setError(err.message);
    }
  }

  // ---------- análise das versões antigas ----------
  // Versões enviadas antes desta ferramenta não têm LUFS/BPM. Se o armazenamento deixar o site
  // ler o arquivo (CORS), um editor analisa aqui mesmo, uma de cada vez, e salva para todos.
  useEffect(() => {
    if (!cors || !canEdit) return undefined;
    const pending = files.filter((file) => !hasLoudness(file) && !analyzing.has(file.id));
    if (!pending.length) return undefined;
    let alive = true;
    (async () => {
      for (const file of pending) {
        if (!alive) return;
        setAnalyzing((set) => new Set(set).add(file.id));
        const result = await analyzeUrl(file.url);
        if (!alive) return;
        if (result && Object.values(result).some((value) => value !== null && value !== undefined)) {
          const typedBpm = project.bpm && !files.some((f) => Number.isFinite(f.bpm));
          const adopt = file.id === files[0].id && !project.tempoConfirmed && !typedBpm;
          try {
            const saved = await apiRequest(`/projects/${project.id}/files/${file.id}/analysis`, {
              method: "PATCH",
              body: { ...result, adopt },
            });
            onFileUpdated?.(file.id, saved);
            if (adopt) onReload?.();
          } catch {
            /* fica sem análise; não atrapalha o resto */
          }
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [cors, canEdit, files.map((f) => `${f.id}:${hasLoudness(f)}`).join(",")]);

  // ---------- marcadores ----------
  async function createMarker() {
    const start = Math.round(pos);
    const body = { name: "Nova seção", startSec: start, endSec: Math.min(Math.max(D, start + 1), start + 20) };
    try {
      const created = await apiRequest(`/projects/${project.id}/markers`, { method: "POST", body });
      setMarkers((list) => [...list, created].sort((a, b) => a.startSec - b.startSec));
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateMarker(marker, patch) {
    setMarkers((list) => list.map((m) => (m.id === marker.id ? { ...m, ...patch } : m)));
    try {
      await apiRequest(`/projects/${project.id}/markers/${marker.id}`, { method: "PATCH", body: patch });
    } catch (err) {
      setError(err.message);
      setMarkers((list) => list.map((m) => (m.id === marker.id ? marker : m)));
    }
  }

  async function deleteMarker(marker) {
    setMarkers((list) => list.filter((m) => m.id !== marker.id));
    try {
      await apiRequest(`/projects/${project.id}/markers/${marker.id}`, { method: "DELETE" });
    } catch (err) {
      setError(err.message);
      setMarkers((list) => [...list, marker].sort((a, b) => a.startSec - b.startSec));
    }
  }

  function loopMarker(marker) {
    setLoop({ a: marker.startSec, b: Math.min(marker.endSec, D || marker.endSec), on: true });
    setTool("loop");
    seek(marker.startSec);
  }

  // ---------- download ----------
  async function download(file) {
    setError("");
    try {
      const { url, filename } = await apiRequest(`/projects/${project.id}/files/${file.id}/download`);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError(err.message);
    }
  }

  // ---------- onda: clicar busca, arrastar seleciona um trecho ----------
  const timeAt = (event) => {
    const rect = waveRef.current.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) * D;
  };
  function onDown(event) {
    if (!D) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { t0: timeAt(event), x0: event.clientX, moved: false, before: loop };
  }
  function onMove(event) {
    const drag = dragRef.current;
    if (!drag) return;
    if (!drag.moved && Math.abs(event.clientX - drag.x0) < 6) return;
    drag.moved = true;
    setDragging(true);
    const t = timeAt(event);
    setLoop({ a: Math.min(drag.t0, t), b: Math.max(drag.t0, t), on: drag.before.on });
  }
  function onUp(event) {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (!drag) return;
    if (!drag.moved) {
      seek(drag.t0);
      return;
    }
    const t = timeAt(event);
    const a = Math.min(drag.t0, t);
    const b = Math.max(drag.t0, t);
    if (b - a < 1) {
      setLoop(drag.before);
      return;
    }
    setLoop({ a, b, on: true });
    if (tool !== "ab") setTool("loop");
    seek(a);
  }

  if (!heard) return null;

  const pct = (t) => `${D ? ((Math.min(D, Math.max(0, t)) / D) * 100).toFixed(2) : 0}%`;
  const widthPct = (a, b) => `${D ? (((Math.min(b, D) - Math.max(0, a)) / D) * 100).toFixed(2) : 0}%`;
  const lo = Math.min(loop.a, loop.b);
  const hi = Math.max(loop.a, loop.b);
  const showSel = (tool === "loop" || loop.on || dragging) && hi > lo;
  const peaks = resamplePeaks(heard.peaks, bars);
  const pointNotes = comments.filter((c) => c.atSeconds !== null && c.endSeconds === null);
  const rangeNotes = comments.filter((c) => c.atSeconds !== null && c.endSeconds !== null);
  const previewChanged = semitones !== 0 || speed !== 100;
  const failed = tick.errorId === heard.id;
  const role = memberRole(project, heard.uploader?.id);
  const minuteTicks = [];
  for (let m = 1; m * 60 < D - 20; m += 1) minuteTicks.push(m * 60);

  const panelProps = {
    project, files, ordered, heard, D, pos, canEdit, canComment, isOwner, currentUser, cors,
    loop, setLoop, lo, hi, markers, loopMarker, seek, addComment, removeComment, comments,
    setError, onSelectFile, analyzing,
  };

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Player da faixa" className="flex flex-col gap-3.5 rounded-[22px] border border-th-line bg-th-surface p-4 sm:p-[22px]">
        {/* Ouvindo: versões */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] text-th-muted">Ouvindo</span>
          <div role="radiogroup" aria-label="Versão" className="flex flex-wrap gap-1.5">
            {ordered.map((file) => {
              const on = file.id === heard.id;
              return (
                <button
                  key={file.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    if (abReady) {
                      // No A/B, escolher uma versão troca a que você está ouvindo.
                      if (file.id === ab.a) return setAb((p) => ({ ...p, cur: "A" }));
                      if (file.id === ab.b) return setAb((p) => ({ ...p, cur: "B" }));
                      return setAb((p) => (p.cur === "A" ? { ...p, a: file.id } : { ...p, b: file.id }));
                    }
                    return onSelectFile(file.id);
                  }}
                  className={`min-h-[40px] min-w-[52px] rounded-[20px] border px-3 font-mono text-sm font-semibold ${
                    on ? "border-white bg-white text-th-bg" : "border-th-line2 bg-transparent text-th-text2 hover:border-th-hover"
                  }`}
                >
                  {versionOf(file)}
                </button>
              );
            })}
          </div>
          <span className="ml-0 text-[13px] text-th-text2 sm:ml-2">
            enviada por <b className="text-th-text">{heard.uploader?.name || "alguém"}</b>
            {role ? ` (${role})` : ""} · {timeAgo(heard.createdAt)}
          </span>
          <span className="flex-1" />
          {previewChanged && (
            <LilacChip>
              Prévia alterada: {semitones !== 0 ? `${signed(semitones)} ${Math.abs(semitones) === 1 ? "semitom" : "semitons"}` : "tom original"} · {speed}%
            </LilacChip>
          )}
          {!isVisitor && (
            <button type="button" className="btn-secondary min-h-[40px] px-3 text-sm" onClick={() => download(heard)}>
              <Download size={16} aria-hidden="true" /> Baixar {versionOf(heard)}
            </button>
          )}
        </div>

        {/* Marcadores de seção */}
        {markers.length > 0 && (
          <div aria-label="Marcadores de seção" role="list" className="relative h-[30px] sm:h-9">
            {markers.map((marker) => (
              <button
                key={marker.id}
                type="button"
                role="listitem"
                onClick={() => loopMarker(marker)}
                aria-label={`${marker.name}, ${fmt(marker.startSec)}–${fmt(marker.endSec)}. Tocar este trecho em loop`}
                className="absolute top-0 h-full overflow-hidden text-ellipsis whitespace-nowrap border-0 border-l border-t-4 border-l-th-bg bg-transparent px-2 pt-1.5 text-left text-xs font-semibold text-[#E6E3EA] hover:bg-th-raised/50"
                style={{ left: pct(marker.startSec), width: widthPct(marker.startSec, marker.endSec), borderTopColor: markerColor(marker.color) }}
              >
                {marker.name}
              </button>
            ))}
          </div>
        )}

        {/* Comentários de trecho */}
        {rangeNotes.length > 0 && (
          <div className="relative h-[22px] sm:h-[26px]" aria-label="Comentários em trechos" role="list">
            {rangeNotes.map((note) => (
              <button
                key={note.id}
                type="button"
                role="listitem"
                onClick={() => {
                  setLoop({ a: note.atSeconds, b: note.endSeconds, on: true });
                  seek(note.atSeconds);
                }}
                aria-label={`${note.user?.name}, trecho ${fmt(note.atSeconds)}–${fmt(note.endSeconds)}: ${note.content}. Tocar em loop`}
                className="absolute top-0 h-full border-0 bg-transparent p-0"
                style={{ left: pct(note.atSeconds), width: widthPct(note.atSeconds, note.endSeconds) }}
              >
                <span aria-hidden="true" className="absolute inset-x-0 top-[10px] h-2 rounded-t-md border-2 border-b-0 border-stage-finished sm:top-3" />
                <span className="absolute left-0 top-0 -translate-x-1/2">
                  <Dot user={note.user} size={24} className="border-2" title={`${note.user?.name}: ${note.content}`} />
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Forma de onda */}
        {failed ? (
          <div role="alert" className="flex min-h-[160px] flex-col items-start justify-center gap-3 rounded-2xl border border-th-line2 bg-th-bg p-5">
            <p className="m-0 font-semibold">Não conseguimos carregar o áudio da {versionOf(heard)}</p>
            <p className="m-0 text-sm text-th-text2">Pode ser a conexão ou o arquivo. Os comentários e marcadores continuam salvos.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary" onClick={() => onReload?.()}>
                Tentar de novo
              </button>
              {files.length > 1 && (
                <button type="button" className="btn-secondary" onClick={() => onSelectFile((files.find((f) => f.id !== heard.id) || files[0]).id)}>
                  Ouvir a {versionOf(files.find((f) => f.id !== heard.id))}
                </button>
              )}
              {!isVisitor && (
                <button type="button" className="btn-secondary" onClick={() => download(heard)}>
                  Baixar o arquivo original
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            ref={waveRef}
            role="group"
            aria-label={`Forma de onda da ${versionOf(heard)}. Clique para ir a um ponto ou arraste para selecionar um trecho. Pelo teclado, use a ferramenta Loop.`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => {
              dragRef.current = null;
              setDragging(false);
            }}
            className="relative flex h-[110px] cursor-crosshair touch-none select-none items-center gap-0.5 sm:h-40"
          >
            {peaks.map((peak, index) => {
              const t = ((index + 0.5) / peaks.length) * D;
              const inSel = showSel && t >= lo && t <= hi;
              return (
                <span
                  key={index}
                  className="pointer-events-none min-w-0 flex-1 rounded-[3px]"
                  style={{
                    height: `${Math.max(6, Math.min(96, Math.round(peak * 92) + 4))}%`,
                    background: t <= pos ? "#D9B8E3" : inSel ? "#8C7A9C" : "#3D3746",
                  }}
                />
              );
            })}
            {showSel && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-1.5 -top-1.5 border-x-[3px] border-th-lilac bg-th-lilac/[0.12]"
                style={{ left: pct(lo), width: widthPct(lo, hi) }}
              />
            )}
            {pointNotes.map((note) => (
              <span key={note.id} className="pointer-events-none absolute -top-3.5 -translate-x-1/2" style={{ left: pct(note.atSeconds) }}>
                <Dot user={note.user} title={`${note.user?.name} em ${fmt(note.atSeconds)}: ${note.content}`} />
              </span>
            ))}
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-2.5 -top-2.5 -ml-px w-[3px] rounded-sm bg-white" style={{ left: pct(pos) }} />
          </div>
        )}
        <div aria-hidden="true" className="relative h-4 font-mono text-[11px] text-[#6E6878]">
          <span className="absolute left-0">0:00</span>
          {minuteTicks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: pct(t) }}>
              {fmt(t)}
            </span>
          ))}
          <span className="absolute right-0">{fmt(D)}</span>
        </div>

        {/* Controles */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" className="ib-ctl" aria-label="Voltar 5 segundos" onClick={() => seek(pos - 5)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={tick.playing ? "Pausar" : `Tocar ${versionOf(heard)}`}
            onClick={toggle}
            disabled={cors === null}
            className="flex h-[52px] w-[52px] items-center justify-center rounded-full border-0 bg-white text-th-bg hover:bg-th-text2 disabled:opacity-60 sm:h-14 sm:w-14"
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24">
              <path d={tick.playing ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5v14l11-7z"} fill="currentColor" />
            </svg>
          </button>
          <button type="button" className="ib-ctl" aria-label="Avançar 5 segundos" onClick={() => seek(pos + 5)}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" />
            </svg>
          </button>
          <span className="font-mono text-sm text-th-text sm:text-[15px]">
            {fmt(pos)} <span className="text-[#6E6878]">/ {fmt(D)}</span>
          </span>
          {loop.on && hi > lo && (
            <LilacChip>
              Loop · <span className="font-mono">{fmt(lo)}–{fmt(hi)}</span>
            </LilacChip>
          )}
          <span className="flex-1" />
          <span className="hidden items-center gap-1.5 text-xs text-th-muted md:flex">
            <Kbd>Espaço</Kbd> tocar <Kbd>←</Kbd>
            <Kbd>→</Kbd> 5 s
          </span>
        </div>

        {/* Ferramentas */}
        <div role="toolbar" aria-label="Ferramentas de áudio" className="-mx-4 flex gap-2 overflow-x-auto border-t border-th-line px-4 pt-3.5 sm:mx-0 sm:flex-wrap sm:px-0">
          {TOOLS.map(([id, label, icon]) => {
            const on = tool === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                aria-controls="painel-audio"
                onClick={() => pickTool(id)}
                className={`inline-flex min-h-[44px] flex-none cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold ${
                  on ? "border-white bg-white text-th-bg" : "border-th-line2 bg-transparent text-[#E6E3EA] hover:border-[#6E6878]"
                }`}
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={icon} />
                </svg>
                {label}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <p role="alert" className="m-0 text-sm text-th-danger">
          {error}
        </p>
      )}

      <div id="painel-audio" aria-live="polite">
        {tool === "none" && <CommentsPanel {...panelProps} />}
        {tool === "ab" &&
          (files.length < 2 ? (
            <SingleVersionNote file={files[0]} canEdit={canEdit} onUploadRequest={onUploadRequest} />
          ) : (
            abReady && (
              <AbPanel
                {...panelProps}
                ab={ab}
                setAb={setAb}
                match={match}
                setMatch={setMatch}
                fileById={fileById}
                onToggle={() => setAb((p) => ({ ...p, cur: p.cur === "A" ? "B" : "A" }))}
              />
            )
          ))}
        {tool === "loop" && <LoopPanel {...panelProps} />}
        {tool === "markers" && (
          <MarkersPanel {...panelProps} onCreate={createMarker} onUpdate={updateMarker} onDelete={deleteMarker} />
        )}
        {tool === "pitch" && (
          <PitchPanel
            {...panelProps}
            semitones={semitones}
            setSemitones={setSemitones}
            speed={speed}
            setSpeed={setSpeed}
            canPitch={Boolean(cors) && typeof window !== "undefined" && Boolean(window.AudioWorkletNode)}
          />
        )}
        {tool === "lufs" && <LufsPanel {...panelProps} />}
      </div>
    </div>
  );
}
