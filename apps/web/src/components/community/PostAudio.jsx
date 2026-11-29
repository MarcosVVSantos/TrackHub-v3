import { useMemo, useState } from "react";
import { usePlayer } from "../../context/PlayerContext";
import { formatTime } from "../../lib/format";
import { postAudioUrl } from "../../lib/community";

const BARS = 56;

function resample(peaks, size) {
  if (!Array.isArray(peaks) || !peaks.length) return null;
  return Array.from({ length: size }, (_, i) => {
    const start = Math.floor((i / size) * peaks.length);
    const end = Math.max(start + 1, Math.floor(((i + 1) / size) * peaks.length));
    return Math.max(...peaks.slice(start, end));
  });
}

// Sem forma de onda salva: desenha barras "de enfeite" a partir do código do post.
function fakeBars(seed, size) {
  let hash = 0;
  for (const char of String(seed)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return Array.from({ length: size }, (_, k) => 0.25 + Math.abs(Math.sin(k * 0.45 + (hash % 97)) * 0.55 + Math.sin(k * 0.13) * 0.2));
}

// Player da publicação: botão de play, título, dados da faixa e forma de onda com o progresso.
export default function PostAudio({ post, large = false, startAt = 0, onError }) {
  const player = usePlayer();
  const [loading, setLoading] = useState(false);
  const audio = post.audio;
  const id = `post-${post.shortId}`;
  const isCurrent = player.current?.id === id;
  const playing = isCurrent && player.isPlaying;
  const bars = useMemo(() => resample(audio.peaks, large ? 64 : BARS) || fakeBars(post.shortId, large ? 64 : BARS), [audio.peaks, post.shortId, large]);
  const ratio = isCurrent && player.duration ? Math.min(1, player.progress / player.duration) : 0;
  const meta = [audio.genre, audio.bpm && `${audio.bpm} BPM`, audio.durationSec && formatTime(audio.durationSec)].filter(Boolean).join(" · ");

  async function toggle() {
    if (isCurrent) return player.togglePlay();
    setLoading(true);
    try {
      const url = await postAudioUrl(post.shortId);
      await player.playTrack({ id, title: audio.title, subtitle: post.author?.name, audioUrl: url, coverUrl: post.author?.avatarUrl });
      if (startAt) setTimeout(() => player.seek?.(startAt), 300);
    } catch (err) {
      onError?.(err.message || "Não foi possível tocar a faixa.");
    } finally {
      setLoading(false);
    }
  }

  function seekTo(event) {
    if (!isCurrent || !player.duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    player.seek?.(((event.clientX - rect.left) / rect.width) * player.duration);
  }

  return (
    <div className={`flex flex-col gap-3 rounded-2xl border border-th-line bg-th-bg ${large ? "gap-4 rounded-[20px] p-5" : "p-3.5"}`}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          disabled={loading}
          aria-label={`${playing ? "Pausar" : "Tocar"} ${audio.title}`}
          className={`flex flex-none items-center justify-center rounded-full bg-white text-th-bg transition hover:bg-th-text2 disabled:opacity-60 ${large ? "h-16 w-16" : "h-12 w-12"}`}
        >
          <svg aria-hidden="true" width={large ? 22 : 16} height={large ? 22 : 16} viewBox="0 0 24 24">
            <path d={playing ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5v14l11-7z"} fill="currentColor" />
          </svg>
        </button>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`truncate font-semibold ${large ? "text-xl font-bold" : "text-[15px]"}`}>{audio.title}</span>
          {meta && <span className={`text-th-muted ${large ? "text-sm" : "text-xs"}`}>{meta}</span>}
        </span>
        {large && startAt > 0 ? (
          <span className="flex-none rounded-[10px] bg-[#2B2236] px-3 py-1.5 font-mono text-[13px] font-semibold text-[#E6CCEE]">Começa em {formatTime(startAt)}</span>
        ) : (
          post.feedback && <span className="flex-none rounded-[10px] bg-[#2B2236] px-2.5 py-1 text-xs font-semibold text-[#E6CCEE]">Pedindo feedback</span>
        )}
      </div>
      <span
        aria-hidden="true"
        onClick={seekTo}
        className={`flex items-center gap-0.5 ${isCurrent ? "cursor-pointer" : ""} ${large ? "h-[72px] gap-[3px]" : "h-11"}`}
      >
        {bars.map((value, index) => (
          <span
            key={index}
            className="flex-1 rounded-sm"
            style={{
              height: `${Math.max(8, Math.round(value * (large ? 72 : 44)))}px`,
              background: index / bars.length < ratio ? "#D9B8E3" : "#3D3746",
            }}
          />
        ))}
      </span>
    </div>
  );
}
