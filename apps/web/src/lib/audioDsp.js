// Análise de áudio "de verdade", feita no navegador (dentro de um Web Worker).
// Tudo aqui é matemática pura sobre Float32Array, sem DOM, para dar para testar no Node.
//
// - LUFS integrado (volume percebido), seguindo a recomendação ITU-R BS.1770 / EBU R128.
// - True Peak aproximado (pico "entre as amostras", com sobreamostragem 4x).
// - BPM estimado pela regularidade dos ataques (fluxo espectral + autocorrelação).
// - Tom estimado pelo cromagrama (quanto de cada nota aparece) comparado com perfis de Krumhansl.
//
// BPM e tom são ESTIMATIVAS: a tela sempre deixa a equipe conferir e corrigir.

export const ROOTS = ["Dó", "Dó♯", "Ré", "Mi♭", "Mi", "Fá", "Fá♯", "Sol", "Sol♯", "Lá", "Si♭", "Si"];

const log10 = (x) => Math.log(x) / Math.LN10;

// ---------- Filtros ----------

// Biquad (filtro de 2ª ordem) aplicado no lugar (sobrescreve o array).
function biquad(data, b0, b1, b2, a1, a2) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[i] = y;
  }
  return data;
}

// "Pesagem K": imita a sensibilidade do ouvido (graves contam menos, agudos um pouco mais).
// Coeficientes calculados para qualquer taxa de amostragem (mesma fórmula da libebur128).
function kWeight(channel, sampleRate) {
  const out = Float32Array.from(channel);
  {
    const f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
    const K = Math.tan((Math.PI * f0) / sampleRate);
    const Vh = Math.pow(10, G / 20);
    const Vb = Math.pow(Vh, 0.4996667741545416);
    const a0 = 1 + K / Q + K * K;
    biquad(out, (Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0);
  }
  {
    const f0 = 38.13547087602444, Q = 0.5003270373238773;
    const K = Math.tan((Math.PI * f0) / sampleRate);
    const a0 = 1 + K / Q + K * K;
    biquad(out, 1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0);
  }
  return out;
}

// ---------- Volume ----------

// LUFS integrado. channels: lista de Float32Array (1 ou 2 canais).
// Mono é tratado como "mono duplicado" (como os serviços de streaming tocam).
export function integratedLoudness(channels, sampleRate) {
  const weighted = channels.slice(0, 2).map((ch) => kWeight(ch, sampleRate));
  const channelGain = weighted.length === 1 ? 2 : 1;
  const len = weighted[0].length;
  const block = Math.round(sampleRate * 0.4);
  const hop = Math.round(sampleRate * 0.1);
  if (len < block) return null;

  // Soma acumulada dos quadrados: cada bloco de 400 ms sai em O(1).
  const cum = new Float64Array(len + 1);
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (const ch of weighted) s += ch[i] * ch[i];
    cum[i + 1] = cum[i] + s * channelGain;
  }
  const powers = [];
  for (let start = 0; start + block <= len; start += hop) powers.push((cum[start + block] - cum[start]) / block);

  const loud = (p) => -0.691 + 10 * log10(p);
  const absGated = powers.filter((p) => p > 0 && loud(p) > -70);
  if (!absGated.length) return null;
  const relThreshold = loud(absGated.reduce((a, b) => a + b, 0) / absGated.length) - 10;
  const gated = absGated.filter((p) => loud(p) > relThreshold);
  if (!gated.length) return null;
  return loud(gated.reduce((a, b) => a + b, 0) / gated.length);
}

// Sinc com janela de Hann, 4 fases (sobreamostragem 4x), 8 amostras de cada lado.
const TAPS = 8;
const PHASES = [0.25, 0.5, 0.75].map((frac) => {
  const k = [];
  for (let n = -TAPS + 1; n <= TAPS; n++) {
    const t = n - frac;
    const sinc = Math.abs(t) < 1e-9 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const w = 0.5 * (1 + Math.cos((Math.PI * t) / TAPS));
    k.push(sinc * w);
  }
  return k;
});

// True Peak em dBTP. Só interpola perto dos picos (amostras acima de -4 dB do pico),
// que é onde o pico "entre amostras" pode estar. Muito mais rápido e dá o mesmo resultado.
export function truePeak(channels) {
  let samplePeak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) {
    const v = Math.abs(ch[i]);
    if (v > samplePeak) samplePeak = v;
  }
  if (samplePeak === 0) return null;
  const limit = samplePeak * 0.63;
  let peak = samplePeak;
  for (const ch of channels) {
    for (let i = TAPS; i < ch.length - TAPS; i++) {
      if (Math.abs(ch[i]) < limit && Math.abs(ch[i + 1]) < limit) continue;
      for (const kernel of PHASES) {
        let s = 0;
        for (let j = 0; j < kernel.length; j++) s += kernel[j] * ch[i - TAPS + 1 + j];
        const v = Math.abs(s);
        if (v > peak) peak = v;
      }
    }
  }
  return 20 * log10(peak);
}

// ---------- FFT ----------

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

function hann(n) {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

// Espectro de magnitude quadro a quadro (callback recebe cada quadro).
function stft(signal, size, hop, onFrame) {
  const win = hann(size);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const mag = new Float32Array(size / 2);
  for (let start = 0; start + size <= signal.length; start += hop) {
    for (let i = 0; i < size; i++) { re[i] = signal[start + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < size / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
    onFrame(mag);
  }
}

// Mistura os canais e reduz para ~11 kHz (média de blocos: um filtro passa-baixa simples).
export function toMono11k(channels, sampleRate) {
  const factor = Math.max(1, Math.round(sampleRate / 11025));
  const len = Math.floor(channels[0].length / factor);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let s = 0;
    for (const ch of channels) for (let j = 0; j < factor; j++) s += ch[i * factor + j];
    out[i] = s / (factor * channels.length);
  }
  return { signal: out, rate: sampleRate / factor };
}

// Trecho central (pula a intro, que costuma ter pouco ritmo).
function middle(signal, rate, seconds) {
  const want = Math.floor(rate * seconds);
  if (signal.length <= want) return signal;
  const start = Math.min(Math.floor(signal.length * 0.15), signal.length - want);
  return signal.subarray(start, start + want);
}

// ---------- Andamento ----------

export function estimateBpm(mono, rate) {
  const signal = middle(mono, rate, 120);
  const size = 1024, hop = 128;
  const fps = rate / hop;
  let prev = null;
  const flux = [];
  stft(signal, size, hop, (mag) => {
    const logMag = Float32Array.from(mag, (m) => Math.log1p(100 * m));
    let s = 0;
    if (prev) for (let k = 1; k < logMag.length; k++) { const d = logMag[k] - prev[k]; if (d > 0) s += d; }
    flux.push(s);
    prev = logMag;
  });
  if (flux.length < fps * 6) return null;

  // Tira a "tendência" (média móvel de ~0,5 s) e fica só com os picos de ataque.
  const win = Math.round(fps * 0.25);
  const onset = new Float32Array(flux.length);
  for (let i = 0; i < flux.length; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - win); j <= Math.min(flux.length - 1, i + win); j++) { s += flux[j]; c++; }
    onset[i] = Math.max(0, flux[i] - s / c);
  }
  // Suaviza um pouco (gaussiana de ~2 quadros): o pulso raramente cai num número exato de quadros.
  const smooth = new Float32Array(onset.length);
  const g = [0.06, 0.24, 0.4, 0.24, 0.06];
  for (let i = 2; i < onset.length - 2; i++) {
    let s = 0;
    for (let j = 0; j < 5; j++) s += g[j] * onset[i - 2 + j];
    smooth[i] = s;
  }
  onset.set(smooth);

  const ac = (lag) => {
    let s = 0;
    for (let i = lag; i < onset.length; i++) s += onset[i] * onset[i - lag];
    return s / (onset.length - lag);
  };
  const minLag = Math.floor((60 * fps) / 180);
  const maxLag = Math.ceil((60 * fps) / 60);
  const acs = new Float64Array(maxLag * 2 + 2);
  for (let lag = 1; lag < acs.length; lag++) acs[lag] = ac(lag);

  // Pontua cada andamento somando o pulso e o dobro dele (o compasso confirma o tempo),
  // com uma leve preferência por andamentos comuns (em torno de 115 BPM).
  let best = -1, bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * fps) / lag;
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 115) / 0.7, 2));
    const score = (acs[lag] + 0.5 * acs[Math.min(acs.length - 1, lag * 2)]) * prior;
    if (score > best) { best = score; bestLag = lag; }
  }
  if (!bestLag || best <= 0) return null;
  // Interpolação parabólica para não ficar preso em números inteiros de quadros.
  const y0 = acs[bestLag - 1], y1 = acs[bestLag], y2 = acs[bestLag + 1];
  const denom = y0 - 2 * y1 + y2;
  const shift = denom ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom)) : 0;
  return Math.round(((60 * fps) / (bestLag + shift)) * 10) / 10;
}

// ---------- Tom ----------

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlation(a, b) {
  const ma = a.reduce((x, y) => x + y, 0) / a.length;
  const mb = b.reduce((x, y) => x + y, 0) / b.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

export function estimateKey(mono, rate) {
  const signal = middle(mono, rate, 150);
  const size = 4096, hop = 2048;
  const chroma = new Float64Array(12);
  // Pré-calcula a nota de cada faixa de frequência (de 55 Hz a 2 kHz).
  const pcOf = new Int8Array(size / 2).fill(-1);
  for (let k = 1; k < size / 2; k++) {
    const f = (k * rate) / size;
    if (f < 55 || f > 2000) continue;
    const midi = 69 + 12 * Math.log2(f / 440);
    pcOf[k] = ((Math.round(midi) % 12) + 12) % 12;
  }
  let frames = 0;
  stft(signal, size, hop, (mag) => {
    const frame = new Float64Array(12);
    for (let k = 1; k < mag.length; k++) if (pcOf[k] >= 0) frame[pcOf[k]] += mag[k] * mag[k];
    const total = frame.reduce((a, b) => a + b, 0);
    if (total < 1e-6) return;
    for (let i = 0; i < 12; i++) chroma[i] += Math.sqrt(frame[i] / total);
    frames++;
  });
  if (!frames) return null;

  let best = { score: -2, name: null };
  for (let root = 0; root < 12; root++) {
    const rotated = Array.from({ length: 12 }, (_, i) => chroma[(i + root) % 12]);
    const maj = correlation(rotated, MAJOR);
    const min = correlation(rotated, MINOR);
    if (maj > best.score) best = { score: maj, name: `${ROOTS[root]} maior` };
    if (min > best.score) best = { score: min, name: `${ROOTS[root]} menor` };
  }
  return best.name;
}

// ---------- Tudo junto ----------

const round1 = (x) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);

export function analyzeChannels(channels, sampleRate) {
  const out = { lufs: null, truePeak: null, bpm: null, key: null };
  try { out.lufs = round1(integratedLoudness(channels, sampleRate)); } catch { /* segue sem */ }
  try { out.truePeak = round1(truePeak(channels)); } catch { /* segue sem */ }
  try {
    const { signal, rate } = toMono11k(channels, sampleRate);
    out.bpm = estimateBpm(signal, rate);
    out.key = estimateKey(signal, rate);
  } catch { /* segue sem */ }
  return out;
}
