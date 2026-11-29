// Análise de áudio no navegador, antes do upload (ou depois, para versões antigas):
// forma de onda e duração aqui mesmo; LUFS, pico, BPM e tom num Web Worker.
// Assim o servidor nunca precisa decodificar áudio.
const MAX_BYTES = 200 * 1024 * 1024;
const WORKER_TIMEOUT_MS = 45000;

function peaksOf(buffer, count) {
  const channel = buffer.getChannelData(0);
  const block = Math.max(1, Math.floor(channel.length / count));
  const raw = [];
  for (let i = 0; i < count; i += 1) {
    let peak = 0;
    const start = i * block;
    for (let j = start; j < Math.min(start + block, channel.length); j += 4) {
      const value = Math.abs(channel[j]);
      if (value > peak) peak = value;
    }
    raw.push(peak);
  }
  const max = Math.max(...raw, 0.0001);
  return raw.map((value) => Math.round((value / max) * 1000) / 1000);
}

// Manda os canais para o worker. Se o navegador não tiver Worker (ou demorar demais), segue sem.
function runDsp(buffer) {
  return new Promise((resolve) => {
    let worker;
    try {
      worker = new Worker(new URL("./audioAnalysis.worker.js", import.meta.url), { type: "module" });
    } catch {
      resolve({});
      return;
    }
    const channels = [];
    for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c += 1) channels.push(buffer.getChannelData(c).slice());
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({});
    }, WORKER_TIMEOUT_MS);
    worker.onmessage = (event) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(event.data?.result || {});
    };
    worker.onerror = () => {
      clearTimeout(timer);
      worker.terminate();
      resolve({});
    };
    worker.postMessage({ id: 1, channels, sampleRate: buffer.sampleRate }, channels.map((ch) => ch.buffer));
  });
}

async function decode(arrayBuffer) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  const context = new AudioCtx();
  try {
    return await context.decodeAudioData(arrayBuffer);
  } finally {
    context.close?.();
  }
}

// Usado no upload: tudo de uma vez. Devolve null se não der para decodificar.
export async function analyzeAudio(file, count = 160) {
  if (!file || !file.type?.startsWith("audio/") || file.size > MAX_BYTES) return null;
  try {
    const buffer = await decode(await file.arrayBuffer());
    if (!buffer) return null;
    const dsp = await runDsp(buffer);
    return {
      durationSec: Math.round(buffer.duration * 10) / 10,
      peaks: peaksOf(buffer, count),
      bpm: dsp.bpm ?? null,
      key: dsp.key ?? null,
      lufs: dsp.lufs ?? null,
      truePeak: dsp.truePeak ?? null,
    };
  } catch {
    return null;
  }
}

// Versões antigas (enviadas antes desta análise existir): baixa o arquivo e analisa.
// Só funciona se o armazenamento permitir leitura pelo site (CORS); senão devolve null.
export async function analyzeUrl(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const buffer = await decode(await response.arrayBuffer());
    if (!buffer) return null;
    return runDsp(buffer);
  } catch {
    return null;
  }
}
