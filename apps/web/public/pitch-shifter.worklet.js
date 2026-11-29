// Muda o tom sem mudar a velocidade (prévia, só no navegador de quem ouve).
// Técnica de "linha de atraso": duas cabeças de leitura andando em velocidade diferente
// da gravação, com cruzamento suave entre elas para não estalar. Simples e leve.
class PitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: "pitch", defaultValue: 1, minValue: 0.5, maxValue: 2, automationRate: "k-rate" }];
  }

  constructor() {
    super();
    this.size = 4096; // ~93 ms a 44,1 kHz: janela de cada "grão"
    this.buffers = [];
    this.write = 0;
    this.phase = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length) return true;
    const ratio = parameters.pitch[0];
    const size = this.size;
    while (this.buffers.length < input.length) this.buffers.push(new Float32Array(size));

    const frames = input[0].length;
    if (Math.abs(ratio - 1) < 1e-4) {
      for (let c = 0; c < output.length; c += 1) {
        const src = input[c] || input[0];
        output[c].set(src);
        const buf = this.buffers[c] || this.buffers[0];
        for (let i = 0; i < frames; i += 1) buf[(this.write + i) % size] = src[i];
      }
      this.write = (this.write + frames) % size;
      return true;
    }

    const step = 1 - ratio; // quanto o atraso muda por amostra
    for (let i = 0; i < frames; i += 1) {
      for (let c = 0; c < input.length; c += 1) this.buffers[c][this.write] = input[c][i];
      this.phase = (this.phase + step / size + 1) % 1;
      const p2 = (this.phase + 0.5) % 1;
      // Peso em forma de seno: quando uma cabeça "pula", ela está em silêncio.
      const g1 = Math.sin(Math.PI * this.phase);
      const g2 = Math.sin(Math.PI * p2);
      const d1 = this.phase * size;
      const d2 = p2 * size;
      for (let c = 0; c < output.length; c += 1) {
        const buf = this.buffers[Math.min(c, this.buffers.length - 1)];
        output[c][i] = g1 * this.read(buf, d1) + g2 * this.read(buf, d2);
      }
      this.write = (this.write + 1) % size;
    }
    return true;
  }

  read(buf, delay) {
    const size = this.size;
    let pos = this.write - delay;
    while (pos < 0) pos += size;
    const i0 = Math.floor(pos) % size;
    const i1 = (i0 + 1) % size;
    const frac = pos - Math.floor(pos);
    return buf[i0] * (1 - frac) + buf[i1] * frac;
  }
}

registerProcessor("pitch-shifter", PitchShifter);
