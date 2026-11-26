"use strict";

// First find a repeating period. Then refine the frequency using spectral peaks
// near its harmonics. A strong second harmonic alone cannot select the octave.
class VoicePitch {
  constructor(sampleRate, fftSize) {
    this.rate = sampleRate;
    this.fftSize = fftSize;
    this.stride = Math.max(1, Math.ceil(sampleRate / 14000));
    this.reducedRate = sampleRate / this.stride;
    const length = Math.min(Math.floor(fftSize / this.stride), Math.round(0.052 * this.reducedRate));
    this.wave = new Float32Array(length);
    this.minLag = Math.max(2, Math.floor(this.reducedRate / 1050));
    this.maxLag = Math.min(Math.floor(length / 2), Math.ceil(this.reducedRate / 65));
    this.difference = new Float32Array(this.maxLag + 1);
  }

  estimate(frame, spectrum) {
    const wave = this.wave;
    const step = this.stride;
    let position = frame.length - wave.length * step;
    let energy = 0;
    let mean = 0;
    for (let i = 0; i < wave.length; i++) {
      let value = 0;
      for (let j = 0; j < step; j++) value += frame[position++];
      wave[i] = value / step;
      energy += wave[i] * wave[i];
      mean += wave[i];
    }
    if (energy / wave.length - (mean / wave.length) ** 2 < 0.003 ** 2) return null;

    // YIN cumulative mean normalized difference, with a constant comparison span.
    const diff = this.difference;
    const span = wave.length - this.maxLag;
    let total = 0;
    diff[0] = 1;
    for (let lag = 1; lag <= this.maxLag; lag++) {
      let squared = 0;
      for (let i = 0; i < span; i++) squared += (wave[i] - wave[i + lag]) ** 2;
      total += squared;
      diff[lag] = total > 0 ? squared * lag / total : 1;
    }
    let lag = this.minLag;
    while (lag < this.maxLag - 1 && diff[lag] >= 0.16) lag++;
    if (diff[lag] >= 0.16) return null;
    while (lag < this.maxLag - 1 && diff[lag + 1] < diff[lag]) lag++;
    const curvature = diff[lag - 1] - 2 * diff[lag] + diff[lag + 1];
    const correction = curvature > 0 ? (diff[lag - 1] - diff[lag + 1]) / (2 * curvature) : 0;
    const periodicPitch = this.reducedRate / (lag + Math.max(-0.5, Math.min(0.5, correction)));
    return this.refine(periodicPitch, spectrum);
  }

  refine(pitch, spectrum) {
    if (!spectrum) return pitch;
    const binHz = this.rate / this.fftSize;
    let weight = 0;
    let sum = 0;
    for (let harmonic = 1; harmonic <= 6; harmonic++) {
      const center = Math.round(pitch * harmonic / binHz);
      if (center < 3 || center + 3 >= spectrum.length) continue;
      let peak = center;
      for (let k = center - 2; k <= center + 2; k++) {
        if (spectrum[k] > spectrum[peak]) peak = k;
      }
      const left = spectrum[peak - 1], middle = spectrum[peak], right = spectrum[peak + 1];
      if (!Number.isFinite(left + middle + right) || middle < -78 || middle <= left || middle <= right) continue;
      const offset = 0.5 * (left - right) / (left - 2 * middle + right);
      const measured = (peak + offset) * binHz / harmonic;
      if (Math.abs(1200 * Math.log2(measured / pitch)) > 28) continue;
      const strength = 10 ** (middle / 20);
      sum += strength * measured;
      weight += strength;
    }
    return weight > 0 ? pitch * 0.45 + (sum / weight) * 0.55 : pitch;
  }
}
