// Pecinhas visuais das ferramentas de áudio, iguais ao design.

export function Switch({ on, onClick, labelledBy, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      onClick={onClick}
      className={`flex h-8 w-14 flex-none cursor-pointer rounded-2xl border-0 p-[3px] transition ${on ? "justify-end bg-stage-finished" : "justify-start bg-th-line2"}`}
    >
      <span className="h-[26px] w-[26px] rounded-full bg-white" />
    </button>
  );
}

export function Kbd({ children }) {
  return (
    <span className="rounded-[5px] border border-b-2 border-th-line2 bg-th-bg px-1.5 py-0.5 font-mono text-[11px] text-[#E6E3EA]">{children}</span>
  );
}

export function Panel({ id, title, children, aside }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-[18px] rounded-[20px] border border-th-line2 bg-th-surface p-[18px] sm:p-[22px]">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={id} className="m-0 flex-1 text-lg font-bold">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

// Botão quadrado 44×44 (−, +, lixeira).
export function IconBtn({ label, onClick, disabled, children }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-[10px] border border-th-line2 bg-transparent text-lg text-th-text hover:bg-th-raised disabled:cursor-not-allowed disabled:opacity-35"
    >
      {children}
    </button>
  );
}

export const LilacChip = ({ children, className = "" }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-[10px] border border-th-hover bg-[#2B2236] px-[11px] py-[5px] text-[13px] font-semibold text-[#E6CCEE] ${className}`}>
    {children}
  </span>
);

export const OkIcon = ({ size = 16 }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="m5 12 5 5 9-10" />
  </svg>
);

export const WarnIcon = ({ size = 18, color }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color || "currentColor"} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none">
    <path d="M12 8v5M12 16.5v.5M12 3 2 20h20z" />
  </svg>
);
