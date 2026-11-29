import { useState } from "react";
import { Trash2, UploadCloud } from "lucide-react";
import Avatar from "../ui/Avatar";
import { timeAgo } from "../../lib/format";
import {
  dB,
  fmt,
  hasLoudness,
  isReady,
  loudnessMessage,
  loudnessStatus,
  markerColor,
  peakMessage,
  resamplePeaks,
  scalePct,
  signed,
  transposeKey,
} from "../../lib/audioTools";
import { versionOf } from "../project/TrackPanel";
import { IconBtn, Kbd, LilacChip, OkIcon, Panel, Switch, WarnIcon } from "./bits";

const TONE = { ok: "#7ED6A2", warn: "#F0CB94", danger: "#F2A7A0", muted: "#A39DAD" };

// Nome do marcador que bate com o trecho selecionado (para o texto do comentário).
const markerOf = (markers, lo, hi) => markers.find((m) => Math.abs(m.startSec - lo) < 1 && Math.abs(m.endSec - hi) < 1);

function CommentItem({ comment, seek, canDelete, onDelete, markers }) {
  const range = comment.endSeconds !== null && comment.endSeconds !== undefined;
  const marker = range ? markerOf(markers, comment.atSeconds, comment.endSeconds) : null;
  return (
    <li className="flex gap-3 rounded-2xl border border-th-line bg-th-surface p-3.5">
      <Avatar user={comment.user} size="md" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <b>{comment.user?.name}</b>
          {comment.atSeconds !== null && (
            <button
              type="button"
              onClick={() => seek(comment.atSeconds)}
              className={`rounded-[7px] px-2 py-0.5 font-mono text-xs ${range ? "bg-[#1C2B23] text-stage-finished" : "bg-th-raised text-th-lilac"}`}
              aria-label={`Ir para ${fmt(comment.atSeconds)}`}
            >
              {range ? `${marker ? `${marker.name} · ` : ""}${fmt(comment.atSeconds)}–${fmt(comment.endSeconds)}` : fmt(comment.atSeconds)}
            </button>
          )}
          <span className="text-xs text-th-muted">{timeAgo(comment.createdAt)}</span>
        </span>
        <p className="m-0 whitespace-pre-wrap break-words text-[15px] text-[#E6E3EA]">{comment.content}</p>
      </div>
      {canDelete && (
        <button type="button" onClick={() => onDelete(comment)} aria-label="Excluir comentário" className="btn-ghost h-9 w-9 flex-none px-0">
          <Trash2 size={16} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

// Sem ferramenta aberta: comentários da versão (com o momento atual, se quiser).
export function CommentsPanel({ heard, comments, canComment, currentUser, isOwner, pos, seek, addComment, removeComment, markers }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  if (!canComment) {
    return <p className="m-0 text-sm text-th-muted">Arraste na onda para ouvir um trecho em loop, ou abra uma ferramenta acima.</p>;
  }

  async function send(event) {
    event.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    setError("");
    try {
      await addComment({ content: text.trim(), atSeconds: at });
      setText("");
      setAt(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-labelledby="com-t" className="flex flex-col gap-3">
      <h2 id="com-t" className="m-0 text-[17px] font-semibold">
        Comentários na {versionOf(heard)}
      </h2>
      <form onSubmit={send} className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="chip"
          aria-pressed={at !== null}
          onClick={() => setAt(at === null ? Math.round(pos * 10) / 10 : null)}
          aria-label={at !== null ? `Comentando em ${fmt(at)}. Clique para tirar o momento` : `Comentar no momento atual, ${fmt(pos)}`}
        >
          {at !== null ? `Em ${fmt(at)} ✕` : `Em ${fmt(pos)}`}
        </button>
        <label htmlFor="comment-audio" className="sr-only">
          Comentário
        </label>
        <input
          id="comment-audio"
          className="input min-w-0 flex-1 basis-60"
          value={text}
          maxLength={1000}
          onChange={(event) => setText(event.target.value)}
          placeholder={at !== null ? `O que acontece em ${fmt(at)}?` : "Deixe um comentário sobre esta versão"}
        />
        <button type="submit" disabled={sending || !text.trim()} className="btn-primary">
          Enviar
        </button>
      </form>
      {error && (
        <p role="alert" className="m-0 text-sm text-th-danger">
          {error}
        </p>
      )}
      {comments.length === 0 ? (
        <p className="m-0 text-sm text-th-muted">Ninguém comentou esta versão ainda.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              seek={seek}
              markers={markers}
              canDelete={comment.user?.id === currentUser?.id || isOwner}
              onDelete={removeComment}
            />
          ))}
        </ul>
      )}
      <p className="m-0 text-[13px] text-th-muted">Dica: arraste na onda para comentar um trecho inteiro, ou abra uma ferramenta acima.</p>
    </section>
  );
}

export function SingleVersionNote({ file, canEdit, onUploadRequest }) {
  const next = `v${(parseInt(String(versionOf(file)).replace(/\D/g, ""), 10) || 1) + 1}`;
  return (
    <Panel id="ab-vazio" title="Comparar precisa de duas versões">
      <p className="m-0 text-sm text-th-text2">
        Este projeto só tem a <span className="font-mono text-th-text">{versionOf(file)}</span>. Quando alguém subir a{" "}
        <span className="font-mono text-th-text">{next}</span>, dá para ouvir as duas lado a lado.
      </p>
      {canEdit && (
        <button type="button" className="btn-primary self-start" onClick={onUploadRequest}>
          <UploadCloud size={16} aria-hidden="true" /> Subir {next}
        </button>
      )}
    </Panel>
  );
}

function MiniWave({ file, longer, playedFrac, on }) {
  const peaks = resamplePeaks(file.peaks, 90);
  const width = longer && file.durationSec ? `${((file.durationSec / longer) * 100).toFixed(2)}%` : "100%";
  return (
    <span aria-hidden="true" className="flex h-12 items-center gap-0.5" style={{ width }}>
      {peaks.map((peak, k) => (
        <span
          key={k}
          className="flex-1 rounded-sm"
          style={{ height: `${Math.max(8, Math.round(peak * 90) + 6)}%`, background: k / peaks.length < playedFrac ? (on ? "#D9B8E3" : "#6E6878") : "#3D3746" }}
        />
      ))}
    </span>
  );
}

function Seg({ files, value, other, onPick, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-th-bg p-1">
      {files.map((file) => {
        const on = file.id === value;
        return (
          <button
            key={file.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={file.id === other}
            onClick={() => onPick(file.id)}
            className={`min-h-[40px] min-w-[48px] rounded-[9px] border-0 px-3 font-mono text-sm font-bold disabled:cursor-not-allowed disabled:opacity-35 ${
              on ? "bg-white text-th-bg" : "bg-transparent text-th-text2 hover:bg-th-raised"
            }`}
          >
            {versionOf(file)}
          </button>
        );
      })}
    </div>
  );
}

export function AbPanel({ ordered, ab, setAb, match, setMatch, fileById, onToggle, pos }) {
  const A = fileById(ab.a);
  const B = fileById(ab.b);
  const both = hasLoudness(A) && hasLoudness(B);
  const louder = both && A.lufs > B.lufs ? A : B;
  const diff = both ? Math.abs(A.lufs - B.lufs) : 0;
  const longer = Math.max(A.durationSec || 0, B.durationSec || 0);

  let matchNote;
  if (!both) matchNote = "Ainda não temos o volume das duas versões; elas tocam como foram enviadas.";
  else if (match) matchNote = `Ligado: igualamos as duas em ${dB(Math.min(A.lufs, B.lufs))} LUFS. Sem isso, a ${versionOf(louder)} tocaria ${dB(diff).replace("−", "")} dB mais alta.`;
  else matchNote = `Desligado: a ${versionOf(louder)} está ${dB(diff).replace("−", "")} dB mais alta e vai parecer melhor só por isso.`;

  let durNote = "";
  if (A.durationSec && B.durationSec) {
    const d = Math.round(Math.abs(A.durationSec - B.durationSec));
    durNote =
      d === 0
        ? `As duas têm a mesma duração (${fmt(A.durationSec)}).`
        : `${versionOf(A.durationSec > B.durationSec ? A : B)} é ${d} s mais longa (${fmt(longer)} contra ${fmt(Math.min(A.durationSec, B.durationSec))}). Alinhamos pelo começo.`;
  }

  const row = (letter, file) => {
    const on = ab.cur === letter;
    return (
      <div className={`flex items-center gap-3 rounded-[14px] border-2 bg-th-bg px-3 py-2.5 ${on ? "border-th-lilac" : "border-th-line"}`}>
        <span className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[9px] bg-th-raised font-mono font-bold text-th-lilac">{letter}</span>
        <span className="flex w-[120px] flex-none flex-col gap-0.5 sm:w-[170px]">
          <span className="truncate text-sm font-semibold">
            <span className="font-mono">{versionOf(file)}</span> · {file.uploader?.name}
          </span>
          <span className="text-xs text-th-muted">
            {timeAgo(file.createdAt)} · <span className="font-mono">{fmt(file.durationSec)}</span>
          </span>
        </span>
        <span className="hidden min-w-0 flex-1 sm:block">
          <MiniWave file={file} longer={longer} playedFrac={file.durationSec ? pos / file.durationSec : 0} on={on} />
        </span>
        <span className="ml-auto w-[92px] flex-none text-right text-xs font-bold text-th-text">{on ? `Tocando ${letter}` : letter}</span>
      </div>
    );
  };

  return (
    <Panel id="ab-t" title="Comparar versões" aside={<span className="text-[13px] text-th-muted">As duas tocam juntas; você só troca o que ouve.</span>}>
      <div className="flex flex-wrap items-stretch gap-5">
        <div className="flex flex-[1_1_260px] flex-col gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-[22px] font-mono text-base font-bold text-th-lilac">A</span>
            <Seg files={ordered} value={ab.a} other={ab.b} label="Versão A" onPick={(id) => setAb((p) => ({ ...p, a: id }))} />
          </div>
          <div className="flex items-center gap-2.5">
            <span className="w-[22px] font-mono text-base font-bold text-th-lilac">B</span>
            <Seg files={ordered} value={ab.b} other={ab.a} label="Versão B" onPick={(id) => setAb((p) => ({ ...p, b: id }))} />
          </div>
          <div className="flex items-center gap-3.5 rounded-[14px] border border-th-line bg-th-bg p-3.5">
            <span className="flex flex-1 flex-col gap-1">
              <span id="ab-match" className="text-sm font-semibold">
                Igualar volume
              </span>
              <span className="text-xs leading-[1.45] text-th-text2">Versões mais altas parecem melhores sem ser. {matchNote}</span>
            </span>
            <Switch on={match} onClick={() => setMatch(!match)} labelledBy="ab-match" />
          </div>
        </div>

        <div className="flex flex-[0_1_300px] flex-col items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onToggle}
            onKeyDown={(event) => {
              const k = (event.key || "").toLowerCase();
              if (k === "a") setAb((p) => ({ ...p, cur: "A" }));
              if (k === "b") setAb((p) => ({ ...p, cur: "B" }));
            }}
            aria-label={`Alternar entre A e B no mesmo segundo. Agora tocando ${versionOf(ab.cur === "A" ? A : B)}`}
            className="grid h-28 w-[260px] max-w-full cursor-pointer grid-cols-2 gap-1.5 rounded-[28px] border-2 border-th-hover bg-th-bg p-2"
          >
            {["A", "B"].map((letter) => (
              <span
                key={letter}
                className={`flex items-center justify-center rounded-[20px] font-mono text-[44px] font-bold ${ab.cur === letter ? "bg-white text-th-bg" : "bg-transparent text-th-muted"}`}
              >
                {letter}
              </span>
            ))}
          </button>
          <span className="text-[13px] text-th-text2">
            Troca no mesmo segundo: <span className="font-mono text-th-text">{fmt(pos)}</span>
          </span>
          <span className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-th-muted">
            Com o botão em foco: <Kbd>A</Kbd> <Kbd>B</Kbd> ou <Kbd>Espaço</Kbd>
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        {row("A", A)}
        {row("B", B)}
        {durNote && <p className="m-0 text-[13px] text-th-text2">{durNote}</p>}
      </div>
    </Panel>
  );
}

export function LoopPanel({ loop, setLoop, lo, hi, D, markers, loopMarker, canComment, addComment, seek }) {
  const [composer, setComposer] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const hasSel = hi > lo;

  // Se ainda não tem trecho, começa com 15 s a partir de onde está tocando.
  const sel = hasSel ? { a: lo, b: hi } : { a: 0, b: Math.min(D || 15, 15) };
  const nudge = (end, delta) => {
    const next = { ...sel, on: loop.on };
    next[end] = Math.min(D || Infinity, Math.max(0, next[end] + delta));
    if (next.b - next.a < 1) return;
    setLoop(next);
  };
  const marker = markerOf(markers, sel.a, sel.b);

  async function send() {
    if (!text.trim()) return;
    setSending(true);
    setError("");
    try {
      await addComment({ content: text.trim(), atSeconds: Math.round(sel.a * 10) / 10, endSeconds: Math.round(sel.b * 10) / 10 });
      setText("");
      setComposer(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Panel
      id="loop-t"
      title={
        <>
          Loop · <span className="font-mono text-th-lilac">{fmt(sel.a)}–{fmt(sel.b)}</span>{" "}
          <span className="text-sm font-medium text-th-muted">({Math.round(sel.b - sel.a)} s)</span>
        </>
      }
      aside={
        <>
          <span id="loop-on" className="text-sm font-semibold">
            Repetir trecho
          </span>
          <Switch
            on={loop.on}
            labelledBy="loop-on"
            onClick={() => {
              setLoop({ ...sel, on: !loop.on });
              if (!loop.on) seek(sel.a);
            }}
          />
        </>
      }
    >
      <p className="m-0 text-sm text-th-text2">Arraste na onda para escolher o trecho, ou ajuste pelos botões. Também dá para usar um marcador pronto.</p>
      <div className="flex flex-wrap gap-5">
        <div role="group" aria-label="Início do trecho" className="flex items-center gap-2">
          <span className="w-12 text-[13px] font-semibold text-th-text2">Início</span>
          <IconBtn label="Início 1 segundo antes" onClick={() => nudge("a", -1)}>
            −
          </IconBtn>
          <span className="min-w-[56px] text-center font-mono text-lg font-semibold" aria-live="polite">
            {fmt(sel.a)}
          </span>
          <IconBtn label="Início 1 segundo depois" onClick={() => nudge("a", 1)}>
            +
          </IconBtn>
        </div>
        <div role="group" aria-label="Fim do trecho" className="flex items-center gap-2">
          <span className="w-8 text-[13px] font-semibold text-th-text2">Fim</span>
          <IconBtn label="Fim 1 segundo antes" onClick={() => nudge("b", -1)}>
            −
          </IconBtn>
          <span className="min-w-[56px] text-center font-mono text-lg font-semibold" aria-live="polite">
            {fmt(sel.b)}
          </span>
          <IconBtn label="Fim 1 segundo depois" onClick={() => nudge("b", 1)}>
            +
          </IconBtn>
        </div>
      </div>
      {markers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] font-semibold text-th-text2">Usar marcador</span>
          {markers.map((m) => (
            <button key={m.id} type="button" className="btn-secondary min-h-[40px] border-t-[3px]" style={{ borderTopColor: markerColor(m.color) }} onClick={() => loopMarker(m)}>
              {m.name}
            </button>
          ))}
        </div>
      )}
      {canComment &&
        (composer ? (
          <div className="flex flex-col gap-2.5 rounded-[14px] border border-th-hover bg-th-bg p-4">
            <span className="text-[13px] text-th-text2">
              Comentário no trecho{" "}
              <span className="rounded-[7px] bg-[#2B2236] px-2 py-0.5 font-mono text-[#E6CCEE]">
                {marker ? marker.name : "trecho selecionado"} · {fmt(sel.a)}–{fmt(sel.b)}
              </span>
              , não só num segundo.
            </span>
            <label className="sr-only" htmlFor="range-c">
              Comentário sobre o trecho
            </label>
            <textarea
              id="range-c"
              className="input min-h-[72px] leading-[1.45]"
              rows={2}
              maxLength={1000}
              value={text}
              autoFocus
              onChange={(event) => setText(event.target.value)}
              placeholder="Ex.: no refrão inteiro a voz pode subir 1 dB."
            />
            {error && (
              <p role="alert" className="m-0 text-sm text-th-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setComposer(false)}>
                Cancelar
              </button>
              <button type="button" className="btn-primary" disabled={sending || !text.trim()} onClick={send}>
                Comentar trecho
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn-primary self-start"
            onClick={() => {
              if (!hasSel) setLoop({ ...sel, on: loop.on });
              setComposer(true);
            }}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M4 5h16v11H9l-5 4z" />
            </svg>
            Comentar este trecho
          </button>
        ))}
    </Panel>
  );
}

function MarkerName({ marker, canEdit, onUpdate }) {
  const [value, setValue] = useState(marker.name);
  if (!canEdit) return <span className="flex-[1_1_180px] font-semibold">{marker.name}</span>;
  const save = () => {
    const name = value.trim();
    if (!name) return setValue(marker.name);
    if (name !== marker.name) onUpdate(marker, { name: name.slice(0, 40) });
    return null;
  };
  return (
    <>
      <label className="sr-only" htmlFor={`mk-${marker.id}`}>
        Nome do marcador
      </label>
      <input
        id={`mk-${marker.id}`}
        className="min-h-[44px] w-auto flex-[1_1_180px] rounded-[10px] border border-th-line2 bg-th-bg px-3.5 text-[15px] font-semibold text-th-text"
        value={value}
        maxLength={40}
        onChange={(event) => setValue(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      />
    </>
  );
}

export function MarkersPanel({ markers, ordered, pos, canEdit, loopMarker, onCreate, onUpdate, onDelete }) {
  const tags = ordered.map(versionOf);
  const appliesTo = tags.length > 1 ? `${tags.slice(0, -1).join(", ")} e ${tags[tags.length - 1]}` : tags[0];
  return (
    <Panel
      id="mk-t"
      title={
        <>
          Marcadores de seção <span className="text-sm font-medium text-th-muted">· {markers.length}</span>
        </>
      }
      aside={<span className="chip border-th-line text-[#E6E3EA]">Valem para {appliesTo}</span>}
    >
      {markers.length === 0 ? (
        <p className="m-0 text-sm text-th-text2">
          Marque Intro, Verso, Refrão… e a equipe toca cada parte com um clique. {canEdit ? "Vá até o começo de uma seção e adicione." : "Quem edita o projeto pode criar."}
        </p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {markers.map((marker) => (
            <li
              key={marker.id}
              className="flex flex-wrap items-center gap-3 rounded-[14px] border border-l-[6px] border-th-line bg-th-bg px-2.5 py-2"
              style={{ borderLeftColor: markerColor(marker.color) }}
            >
              <MarkerName key={marker.name} marker={marker} canEdit={canEdit} onUpdate={onUpdate} />
              <span className="min-w-[100px] font-mono text-sm text-th-text2">
                {fmt(marker.startSec)}–{fmt(marker.endSec)}
              </span>
              <button type="button" className="btn-secondary min-h-[40px]" onClick={() => loopMarker(marker)}>
                Loop
              </button>
              {canEdit && (
                <IconBtn label={`Apagar marcador ${marker.name}`} onClick={() => onDelete(marker)}>
                  <Trash2 size={18} aria-hidden="true" />
                </IconBtn>
              )}
            </li>
          ))}
        </ol>
      )}
      {canEdit && (
        <button type="button" className="btn-primary self-start" onClick={onCreate} disabled={markers.length >= 30}>
          + Marcador em <span className="font-mono">{fmt(pos)}</span>
        </button>
      )}
    </Panel>
  );
}

function Stepper({ id, label, valueLabel, value, min, max, step, onChange, downLabel, upLabel, ticks, disabled }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="flex justify-between text-[13px] font-semibold text-th-text2">
        {label} <span className="font-mono text-th-text">{valueLabel}</span>
      </label>
      <div className="flex items-center gap-2.5">
        <IconBtn label={downLabel} onClick={() => onChange(Math.max(min, value - step))} disabled={disabled || value <= min}>
          −
        </IconBtn>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-valuetext={valueLabel}
          className="h-11 w-full cursor-pointer accent-th-lilac disabled:cursor-not-allowed disabled:opacity-40"
        />
        <IconBtn label={upLabel} onClick={() => onChange(Math.min(max, value + step))} disabled={disabled || value >= max}>
          +
        </IconBtn>
      </div>
      <div aria-hidden="true" className="flex justify-between px-[54px] font-mono text-[11px] text-[#6E6878]">
        {ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}

export function PitchPanel({ project, semitones, setSemitones, speed, setSpeed, canPitch }) {
  const label = `${signed(semitones)} ${Math.abs(semitones) === 1 ? "semitom" : "semitons"}`;
  const key = project.musicalKey;
  const bpm = project.bpm;
  const changed = semitones !== 0 || speed !== 100;
  return (
    <Panel
      id="pt-t"
      title={
        <>
          Tom e velocidade <span className="text-sm font-medium text-th-muted">· prévia</span>
        </>
      }
      aside={
        <button
          type="button"
          className="btn-secondary"
          disabled={!changed}
          onClick={() => {
            setSemitones(0);
            setSpeed(100);
          }}
        >
          Voltar ao original
        </button>
      }
    >
      <p role="note" className="m-0 flex items-start gap-2.5 rounded-xl border border-th-hover bg-[#2B2236] px-3.5 py-3 text-sm leading-normal text-th-text">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#D9B8E3" strokeWidth="2.2" strokeLinecap="round" className="mt-0.5 flex-none">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v6M12 7.5v.5" />
        </svg>
        <span>
          <b>Isso só muda o que você ouve; o arquivo continua igual.</b> Ex.: quem canta testa o beat no tom dela antes de gravar, sem ninguém subir versão nova.
        </span>
      </p>
      <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr))]">
        <div className="flex flex-col gap-2">
          <Stepper
            id="pt-tom"
            label="Tom"
            valueLabel={label}
            value={semitones}
            min={-6}
            max={6}
            step={1}
            onChange={setSemitones}
            downLabel="Descer meio tom"
            upLabel="Subir meio tom"
            ticks={["−6", "0", "+6"]}
            disabled={!canPitch}
          />
          <span className="text-sm text-th-text2">
            {!canPitch
              ? "A mudança de tom ainda não está disponível para estes arquivos (falta liberar o acesso do site ao armazenamento). A velocidade funciona normalmente."
              : !key
                ? semitones === 0
                  ? "No tom original."
                  : `${label} em relação ao original.`
                : semitones === 0
                  ? `No tom original: ${key}`
                  : `${key} → ${transposeKey(key, semitones)}`}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <Stepper
            id="pt-vel"
            label="Velocidade"
            valueLabel={`${speed}%`}
            value={speed}
            min={70}
            max={130}
            step={5}
            onChange={setSpeed}
            downLabel="Mais devagar 5%"
            upLabel="Mais rápido 5%"
            ticks={["70%", "100%", "130%"]}
          />
          <span className="text-sm text-th-text2">
            {bpm ? (speed === 100 ? `${bpm} BPM, como foi gravada` : `${bpm} → ${Math.round((bpm * speed) / 100)} BPM`) : speed === 100 ? "Velocidade original" : `${speed}% da velocidade original`} · o tom
            não muda junto
          </span>
        </div>
      </div>
    </Panel>
  );
}

export function LufsPanel({ heard, ordered, onSelectFile, analyzing, cors, canEdit }) {
  const ready = isReady(heard);
  const has = hasLoudness(heard);
  const lm = has ? loudnessMessage(heard.lufs) : null;
  const pm = has ? peakMessage(heard.truePeak) : null;

  let missing = null;
  if (!has) {
    if (analyzing.has(heard.id)) missing = `Analisando o volume da ${versionOf(heard)}… Isso leva alguns segundos.`;
    else if (canEdit && cors === false)
      missing = "Esta versão foi enviada antes da análise de volume existir, e o armazenamento ainda não deixa o site ler o arquivo para analisar. As próximas versões já chegam analisadas.";
    else missing = "Esta versão foi enviada antes da análise de volume existir. As próximas versões já chegam analisadas.";
  }

  return (
    <Panel
      id="lu-t"
      title={
        <>
          Volume da <span className="font-mono">{versionOf(heard)}</span>
        </>
      }
      aside={
        has &&
        (ready ? (
          <span className="inline-flex items-center gap-2 rounded-xl bg-stage-finished px-3.5 py-2 text-sm font-bold text-[#08261A]">
            <OkIcon /> Pronta para lançar
          </span>
        ) : (
          <span className="inline-flex items-center gap-2 rounded-xl bg-[#3A2F22] px-3.5 py-2 text-sm font-bold text-[#F0CB94]">Ainda não está pronta</span>
        ))
      }
    >
      {missing ? (
        <p role="status" className="m-0 text-sm text-th-text2">
          {missing}
        </p>
      ) : (
        <div className="grid gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))]">
          <div className="flex flex-col gap-2.5">
            <span className="text-[13px] font-semibold text-th-text2">Volume percebido (LUFS integrado)</span>
            <span className="font-mono text-4xl font-semibold">
              {dB(heard.lufs)} <span className="text-[15px] text-th-muted">LUFS</span>
            </span>
            <div role="img" aria-label={`Escala de −24 a −6 LUFS. Esta versão: ${dB(heard.lufs)}. Spotify e YouTube: −14. Apple Music: −16.`} className="relative mt-[18px] h-[70px]">
              <span className="absolute inset-x-0 top-6 h-3.5 rounded-[7px] bg-th-raised" />
              <span className="absolute top-6 h-3.5 border-x border-stage-finished bg-[#1C2B23]" style={{ left: "44.4%", width: "11.2%" }} />
              <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-[11px] text-th-text2" style={{ left: scalePct(-14, -24, -6) }}>
                Spotify · YouTube −14
              </span>
              <span className="absolute top-4 h-[30px] w-0.5 bg-th-text2" style={{ left: scalePct(-14, -24, -6) }} />
              <span className="absolute top-[46px] -translate-x-1/2 whitespace-nowrap text-[11px] text-th-muted" style={{ left: scalePct(-16, -24, -6) }}>
                Apple Music −16
              </span>
              <span className="absolute top-[22px] h-[22px] w-0.5 bg-[#6E6878]" style={{ left: scalePct(-16, -24, -6) }} />
              <span className="absolute top-[18px] h-[26px] w-[26px] -translate-x-1/2 rounded-full border-4 border-th-bg bg-white" style={{ left: scalePct(heard.lufs, -24, -6) }} />
            </div>
            <div aria-hidden="true" className="flex justify-between font-mono text-[11px] text-[#6E6878]">
              <span>−24 mais baixa</span>
              <span>−6 mais alta</span>
            </div>
            <p className="m-0 flex gap-2.5 text-sm leading-normal text-th-text">
              {lm.ok ? (
                <span className="mt-0.5 flex-none text-stage-finished">
                  <OkIcon size={18} />
                </span>
              ) : (
                <WarnIcon color="#F0CB94" />
              )}
              {lm.text}
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <span className="text-[13px] font-semibold text-th-text2">Pico máximo (True Peak)</span>
            <span className="font-mono text-4xl font-semibold">
              {dB(heard.truePeak)} <span className="text-[15px] text-th-muted">dBTP</span>
            </span>
            <div role="img" aria-label={`Escala de −6 a +1 dB. Pico desta versão: ${dB(heard.truePeak)}. Acima de −1 há risco de distorção.`} className="relative mt-[18px] h-[70px]">
              <span className="absolute inset-x-0 top-6 h-3.5 rounded-[7px] bg-th-raised" />
              <span
                className="absolute right-0 top-6 h-3.5 rounded-r-[7px]"
                style={{ left: scalePct(-1, -6, 1), background: "repeating-linear-gradient(135deg, #5A2A2A 0 6px, #3A2224 6px 12px)" }}
              />
              <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-[11px] text-[#F2A7A0]" style={{ left: scalePct(-1, -6, 1) }}>
                −1 limite
              </span>
              <span className="absolute top-[18px] h-[26px] w-[26px] -translate-x-1/2 rounded-full border-4 border-th-bg bg-white" style={{ left: scalePct(heard.truePeak, -6, 1) }} />
            </div>
            <div aria-hidden="true" className="flex justify-between font-mono text-[11px] text-[#6E6878]">
              <span>−6</span>
              <span>+1</span>
            </div>
            <p className="m-0 flex gap-2.5 text-sm leading-normal text-th-text">
              {pm.ok ? (
                <span className="mt-0.5 flex-none text-stage-finished">
                  <OkIcon size={18} />
                </span>
              ) : (
                <WarnIcon color="#F2A7A0" />
              )}
              {pm.text}
            </p>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="pb-2 text-left text-[13px] text-th-muted">Todas as versões. Clique para ver o detalhe.</caption>
          <thead>
            <tr className="text-left text-xs uppercase tracking-[0.06em] text-th-muted">
              <th scope="col" className="p-2 font-semibold">
                Versão
              </th>
              <th scope="col" className="p-2 font-semibold">
                LUFS
              </th>
              <th scope="col" className="p-2 font-semibold">
                Pico
              </th>
              <th scope="col" className="p-2 font-semibold">
                Situação
              </th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((file) => {
              const status = analyzing.has(file.id) && !hasLoudness(file) ? { label: "Analisando…", tone: "muted" } : loudnessStatus(file);
              const sel = file.id === heard.id;
              return (
                <tr key={file.id} className={sel ? "bg-th-raised" : ""}>
                  <td className="border-t border-th-line px-2 py-1">
                    <button
                      type="button"
                      aria-pressed={sel}
                      onClick={() => onSelectFile(file.id)}
                      className="min-h-[40px] rounded-lg border border-th-line2 bg-transparent px-2.5 font-mono font-semibold text-th-text hover:border-th-hover"
                    >
                      {versionOf(file)}
                    </button>
                  </td>
                  <td className="border-t border-th-line px-2 py-1 font-mono">{dB(file.lufs)}</td>
                  <td className="border-t border-th-line px-2 py-1 font-mono">{dB(file.truePeak)}</td>
                  <td className="border-t border-th-line px-2 py-1">
                    <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: TONE[status.tone] }}>
                      {status.tone === "ok" ? (
                        <OkIcon size={14} />
                      ) : status.tone !== "muted" ? (
                        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                          <path d="M12 8v5M12 16.5v.5" />
                        </svg>
                      ) : null}
                      {status.label}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="m-0 text-xs text-th-muted">“Pronta para lançar”: entre −16 e −13 LUFS e pico até −1 dB. É uma referência, não uma regra: o ouvido de quem mixa decide.</p>
    </Panel>
  );
}

export { LilacChip };
