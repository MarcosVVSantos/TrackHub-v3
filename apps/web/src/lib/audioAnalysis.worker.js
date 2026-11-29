// Roda a análise pesada (LUFS, pico, BPM, tom) fora da tela principal, para nada travar.
import { analyzeChannels } from "./audioDsp";

self.onmessage = (event) => {
  const { id, channels, sampleRate } = event.data || {};
  try {
    self.postMessage({ id, result: analyzeChannels(channels, sampleRate) });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) });
  }
};
