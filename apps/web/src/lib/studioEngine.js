// Motor de áudio da página do projeto ("estúdio").
// É separado do player global de baixo: aqui dá para tocar em loop, mudar tom e velocidade
// e comparar duas versões tocando juntas (A/B), trocando só o que você ouve.
//
// Cada versão tem seu próprio elemento <audio>. Tom (pitch) precisa passar o som pela
// Web Audio API, e isso só funciona se o armazenamento liberar CORS para o site.
// Sem CORS, tudo continua funcionando, menos o tom (a tela explica o motivo).

const SYNC_TOLERANCE = 0.06; // segundos de diferença aceitos entre A e B antes de corrigir

// Testa uma vez se o arquivo pode ser lido pelo site (necessário para tom e análise).
const corsCache = new Map();
export function checkCors(url) {
  if (!url) return Promise.resolve(false);
  let origin;
  try {
    origin = new URL(url, window.location.href).origin;
  } catch {
    return Promise.resolve(false);
  }
  if (origin === window.location.origin) return Promise.resolve(true);
  if (!corsCache.has(origin)) {
    corsCache.set(
      origin,
      fetch(url, { headers: { Range: "bytes=0-1" } })
        .then((res) => res.ok || res.status === 206)
        .catch(() => false)
    );
  }
  return corsCache.get(origin);
}

export class StudioEngine {
  constructor({ cors = false, onTick } = {}) {
    this.cors = cors;
    this.onTick = onTick;
    this.els = new Map(); // fileId -> { el, url, source, shifter, gain }
    this.activeId = null; // versão que você ouve (e que manda no relógio)
    this.partnerId = null; // segunda versão do A/B, tocando junto sem som
    this.loop = { a: 0, b: 0, on: false };
    this.speed = 1;
    this.semitones = 0;
    this.gains = {}; // fileId -> ganho linear (igualar volume)
    this.playing = false;
    this.ctx = null;
    this.workletReady = null;
    this.raf = 0;
    this.lastTick = 0;
    this.errorId = null;
  }

  // ---------- elementos ----------

  ensure(fileId, url) {
    let item = this.els.get(fileId);
    if (item && item.url === url) return item;
    if (item) {
      // Link assinado novo (o antigo expira): troca o endereço e mantém a posição.
      const at = item.el.currentTime;
      item.el.src = url;
      item.url = url;
      try {
        item.el.currentTime = at;
      } catch {
        /* metadados ainda não carregados */
      }
      return item;
    }
    const el = new Audio();
    el.preload = "metadata";
    if (this.cors) el.crossOrigin = "anonymous";
    el.preservesPitch = true;
    el.mozPreservesPitch = true;
    el.webkitPreservesPitch = true;
    el.src = url;
    el.addEventListener("error", () => {
      this.errorId = fileId;
      if (fileId === this.activeId) {
        this.playing = false;
        this.emit(true);
      }
    });
    el.addEventListener("ended", () => {
      if (fileId === this.activeId && !this.loop.on) {
        this.pause();
      }
    });
    el.addEventListener("loadedmetadata", () => this.emit(true));
    item = { el, url, source: null, shifter: null, gain: null };
    this.els.set(fileId, item);
    this.applyRates(item);
    // Se o tom já está ligado, a versão nova também passa pela Web Audio.
    if (this.ctx && this.workletReady) {
      this.workletReady.then(() => {
        this.connect(item);
        this.applyRates(item);
        this.applyGains();
      });
    }
    return item;
  }

  setVersions({ activeId, activeUrl, partnerId = null, partnerUrl = null }) {
    const previous = this.activeId ? this.els.get(this.activeId) : null;
    const at = previous ? previous.el.currentTime : 0;
    const wasPlaying = this.playing;
    const changed = activeId !== this.activeId;

    this.ensure(activeId, activeUrl);
    if (partnerId) this.ensure(partnerId, partnerUrl);

    // Quem saiu da jogada para de tocar.
    for (const [id, item] of this.els) {
      if (id !== activeId && id !== partnerId) item.el.pause();
    }
    this.activeId = activeId;
    this.partnerId = partnerId;
    this.errorId = null;

    if (changed && previous) this.seek(at);
    this.applyGains();
    if (wasPlaying) this.play();
    else this.emit(true);
  }

  // Troca o que você ouve no A/B sem perder o segundo (as duas já estão tocando).
  swap(toId) {
    if (!toId || toId === this.activeId) return;
    if (toId === this.partnerId) {
      this.partnerId = this.activeId;
      this.activeId = toId;
      this.applyGains();
      this.emit(true);
    }
  }

  // ---------- reprodução ----------

  get active() {
    return this.els.get(this.activeId)?.el || null;
  }

  get partner() {
    return this.partnerId ? this.els.get(this.partnerId)?.el || null : null;
  }

  async play() {
    const el = this.active;
    if (!el) return false;
    if (this.ctx?.state === "suspended") this.ctx.resume().catch(() => null);
    try {
      if (this.loop.on && (el.currentTime < this.loop.a || el.currentTime >= this.loop.b)) this.seek(this.loop.a);
      await el.play();
      if (this.partner) {
        this.partner.currentTime = el.currentTime;
        this.partner.play().catch(() => null);
      }
      this.playing = true;
      this.startTicking();
      this.emit(true);
      return true;
    } catch (error) {
      this.playing = false;
      this.emit(true);
      if (error?.name !== "AbortError" && error?.name !== "NotAllowedError") this.errorId = this.activeId;
      return false;
    }
  }

  pause() {
    for (const item of this.els.values()) item.el.pause();
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.emit(true);
  }

  toggle() {
    return this.playing ? this.pause() : this.play();
  }

  seek(seconds) {
    const t = Math.max(0, seconds || 0);
    for (const id of [this.activeId, this.partnerId]) {
      const el = id && this.els.get(id)?.el;
      if (!el) continue;
      const max = Number.isFinite(el.duration) ? el.duration : t;
      try {
        el.currentTime = Math.min(t, max);
      } catch {
        /* ainda sem metadados */
      }
    }
    this.emit(true);
  }

  get time() {
    return this.active?.currentTime || 0;
  }

  get duration() {
    const d = this.active?.duration;
    return Number.isFinite(d) ? d : 0;
  }

  setLoop(loop) {
    this.loop = { ...loop };
    if (loop.on && this.playing && (this.time < loop.a || this.time >= loop.b)) this.seek(loop.a);
  }

  startTicking() {
    cancelAnimationFrame(this.raf);
    const tick = () => {
      if (!this.playing) return;
      const el = this.active;
      if (el) {
        if (this.loop.on && this.loop.b > this.loop.a && el.currentTime >= this.loop.b) this.seek(this.loop.a);
        const partner = this.partner;
        if (partner && !partner.paused && Math.abs(partner.currentTime - el.currentTime) > SYNC_TOLERANCE) {
          // A versão mais curta acaba antes: aí não há o que sincronizar.
          if (!Number.isFinite(partner.duration) || el.currentTime < partner.duration) partner.currentTime = el.currentTime;
        } else if (partner && partner.paused && !el.paused && el.currentTime < (partner.duration || 0)) {
          partner.currentTime = el.currentTime;
          partner.play().catch(() => null);
        }
      }
      this.emit();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  // Avisa a tela no máximo 10 vezes por segundo (ou na hora, quando force = true).
  emit(force = false) {
    const now = performance.now();
    if (!force && now - this.lastTick < 100) return;
    this.lastTick = now;
    this.onTick?.({ time: this.time, duration: this.duration, playing: this.playing, errorId: this.errorId, activeId: this.activeId });
  }

  // ---------- velocidade, tom e volume ----------

  applyRates(item) {
    item.el.playbackRate = this.speed;
    if (item.shifter) item.shifter.parameters.get("pitch").value = Math.pow(2, this.semitones / 12);
  }

  setSpeed(rate) {
    this.speed = rate;
    for (const item of this.els.values()) this.applyRates(item);
  }

  get canPitch() {
    return this.cors && typeof window !== "undefined" && Boolean(window.AudioWorkletNode);
  }

  async setSemitones(semitones) {
    this.semitones = semitones;
    if (semitones !== 0 && this.canPitch) await this.ensureGraph();
    for (const item of this.els.values()) this.applyRates(item);
  }

  // Liga os elementos na Web Audio (só uma vez; depois disso o som sempre passa por aqui).
  async ensureGraph() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this.workletReady = this.ctx.audioWorklet.addModule("/pitch-shifter.worklet.js");
    }
    await this.workletReady;
    for (const item of this.els.values()) this.connect(item);
    this.applyGains();
  }

  connect(item) {
    if (item.source || !this.ctx) return;
    item.source = this.ctx.createMediaElementSource(item.el);
    item.shifter = new AudioWorkletNode(this.ctx, "pitch-shifter", { outputChannelCount: [2] });
    item.gain = this.ctx.createGain();
    item.source.connect(item.shifter).connect(item.gain).connect(this.ctx.destination);
    item.el.volume = 1;
  }

  // gains: { [fileId]: ganho linear } para igualar volume no A/B.
  setGains(gains) {
    this.gains = gains || {};
    this.applyGains();
  }

  applyGains() {
    for (const [id, item] of this.els) {
      const heard = id === this.activeId;
      const g = heard ? this.gains[id] ?? 1 : 0;
      if (item.gain) {
        item.gain.gain.value = g;
      } else {
        // Sem Web Audio, o <audio> só consegue abaixar (volume vai de 0 a 1).
        item.el.volume = Math.max(0, Math.min(1, g));
      }
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    for (const item of this.els.values()) {
      item.el.pause();
      item.el.removeAttribute("src");
      item.el.load();
    }
    this.els.clear();
    this.ctx?.close?.().catch(() => null);
  }
}
