import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { apiRequest } from "../../api/client";
import { KEYS } from "../../lib/audioTools";
import { versionOf } from "../project/TrackPanel";

// Chip "≈ 94 BPM · Lá menor (estimado)" no cabeçalho do projeto, com o painel "Andamento e tom".
// O BPM vem da análise da versão mais nova; quem é editor confere de ouvido e confirma para todas.
export default function TempoChip({ project, audioFiles, canEdit, onSaved }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(project.bpm || "");
  const [key, setKey] = useState(project.musicalKey || "");
  const [typing, setTyping] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const boxRef = useRef(null);

  const bpm = project.bpm;
  // BPM digitado na criação do projeto (sem análise nenhuma) já é "de ouvido".
  const confirmed = Boolean(project.tempoConfirmed) || (Boolean(bpm) && !audioFiles.some((file) => Number.isFinite(file.bpm)));
  const detected = !bpm && !project.musicalKey;
  const source = audioFiles.find((file) => Number.isFinite(file.bpm) || file.musicalKey);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.key === "Escape") setOpen(false);
      if (event.type === "pointerdown" && boxRef.current && !boxRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  function toggle() {
    setDraft(bpm || "");
    setKey(project.musicalKey || "");
    setTyping(!bpm);
    setError("");
    setOpen((value) => !value);
  }

  async function confirm() {
    const value = Number(draft);
    if (!Number.isFinite(value) || value < 40 || value > 240) return setError("Digite um BPM entre 40 e 240.");
    setSaving(true);
    setError("");
    try {
      const saved = await apiRequest(`/projects/${project.id}/tempo`, { method: "PUT", body: { bpm: Math.round(value), key: key || null } });
      onSaved?.(saved);
      setOpen(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (audioFiles.length === 0 && !bpm) return null;

  const label = detected ? "BPM e tom: não detectados" : `${bpm ? `${confirmed ? "" : "≈ "}${bpm} BPM` : "BPM ?"}`;
  const content = (
    <>
      <span className="font-mono">{label}</span>
      {!detected && project.musicalKey && <span className="font-medium text-th-muted">· {project.musicalKey}</span>}
      {!detected && (
        <span className={`rounded-[7px] px-[7px] py-px text-[11px] ${confirmed ? "bg-[#1C2B23] text-stage-finished" : "bg-th-raised text-th-text2"}`}>
          {confirmed ? "confirmado" : "estimado"}
        </span>
      )}
    </>
  );
  const chipBase = "inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] border border-th-line bg-th-surface px-[11px] text-[13px]";
  const chipClass = `${chipBase} font-semibold text-th-text`;

  const options = bpm ? [
    { value: Math.round(bpm / 2), label: "Metade" },
    { value: bpm, label: confirmed ? "Atual" : "Detectado" },
    { value: bpm * 2, label: "Dobro" },
  ].filter((o) => o.value >= 40 && o.value <= 240) : [];

  return (
    <div ref={boxRef} className="relative flex flex-wrap items-center gap-2">
      {canEdit ? (
        <button type="button" className={`${chipClass} cursor-pointer hover:border-th-hover`} aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>
          {content}
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      ) : (
        <span className={chipClass}>{content}</span>
      )}
      {!confirmed && source && !detected && (
        <span className={`${chipBase} font-medium text-th-muted`}>Detectado na {versionOf(source)}</span>
      )}

      {open && (
        <div
          role="dialog"
          aria-labelledby="bpm-t"
          className="absolute left-0 top-[46px] z-30 flex w-[min(440px,calc(100vw-32px))] flex-col gap-4 rounded-[18px] border border-th-hover bg-th-surface p-5 shadow-[0_20px_50px_rgba(0,0,0,0.55)]"
        >
          <div className="flex flex-col gap-1">
            <h2 id="bpm-t" className="m-0 text-base font-bold">
              {bpm ? "Andamento e tom" : "Não deu para detectar nesta versão"}
            </h2>
            <p className="m-0 text-[13px] leading-normal text-th-text2">
              {bpm ? (
                <>
                  É uma <b className="text-th-text">estimativa</b> feita ao enviar a versão. O detector às vezes erra pelo dobro ou pela metade: confira de ouvido.
                </>
              ) : (
                "Acontece com trechos sem bateria, áudio muito curto ou com muitas mudanças de andamento. Se você sabe, digite à mão:"
              )}
            </p>
          </div>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 p-0 text-[13px] font-semibold text-th-text2">BPM</legend>
            {options.length > 0 && (
              <div role="radiogroup" aria-label="Escolher BPM" className="grid grid-cols-3 gap-2">
                {options.map((option) => {
                  const on = Number(draft) === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setDraft(option.value)}
                      className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 rounded-[10px] border border-th-line2 ${on ? "bg-white text-th-bg" : "bg-transparent text-th-text hover:bg-th-bg"}`}
                    >
                      <span className="font-mono text-lg font-semibold">{option.value}</span>
                      <span className="text-[11px]">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {typing ? (
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-th-text2">
                Digite o BPM
                <input
                  className="min-h-[44px] w-full rounded-[10px] border border-th-line2 bg-th-bg px-3.5 font-mono text-[15px] text-th-text"
                  type="number"
                  inputMode="numeric"
                  min="40"
                  max="240"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
              </label>
            ) : (
              <button type="button" onClick={() => setTyping(true)} className="self-start px-1 text-sm text-th-link hover:text-th-linkHover">
                Nenhum desses? Digitar à mão
              </button>
            )}
          </fieldset>
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-th-text2">
            Tom
            <select
              className="min-h-[44px] w-full rounded-[10px] border border-th-line2 bg-th-bg px-3.5 text-[15px] text-th-text"
              value={key}
              onChange={(event) => setKey(event.target.value)}
            >
              <option value="">Não sei</option>
              {KEYS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p role="alert" className="m-0 text-sm text-th-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="button" className="btn-primary" onClick={confirm} disabled={saving}>
              {bpm ? "Confirmar para todos" : "Salvar"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
