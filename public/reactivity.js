"use strict";

const soundMotion = (() => {
  const root = document.documentElement;
  const properties = ["--sound-low", "--sound-mid", "--sound-high", "--sound-level",
    "--pulse-low", "--pulse-mid", "--pulse-high"];
  const boundariesHz = [40, 250, 2000, 12000];
  const bins = new Uint32Array(4);
  const floorDb = [-63, -63, -68], topDb = [-17, -17, -25];
  const attack = [.15, .19, .10], release = [.65, .48, .34];
  const envelope = new Float32Array(3);
  const pulse = new Float32Array(3);
  const fluxMean = new Float32Array(3), fluxDeviation = new Float32Array(3);
  const readyAt = new Float64Array(3), armed = new Uint8Array(3);
  const pulseDecay = [.21, .145, .085], minimumInterval = [.24, .16, .115];
  let previousMagnitude = new Float32Array(0);
  // Keep CSS writes sparse and reuse their strings throughout playback.
  const steps = Array.from({length: 129}, (_, i) => String(i / 128));
  const published = new Int16Array(properties.length).fill(-1);
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = preference.matches;
  let lastTime = null, nextPaint = 0;

  function publish(index, value) {
    const step = Math.round(value * 128);
    if (step !== published[index]) {
      root.style.setProperty(properties[index], steps[step]);
      published[index] = step;
    }
  }
  function reset() {
    envelope.fill(0);
    pulse.fill(0);
    fluxMean.fill(0); fluxDeviation.fill(0);
    readyAt.fill(0); armed.fill(1);
    lastTime = null; nextPaint = 0;
    for (let i = 0; i < properties.length; i++) publish(i, 0);
  }
  function configure(sampleRate, fftSize) {
    if (previousMagnitude.length !== fftSize / 2) previousMagnitude = new Float32Array(fftSize / 2);
    // Half-open frequency bands. An upper edge may coincide with Nyquist.
    for (let i = 0; i < bins.length; i++) {
      bins[i] = Math.min(fftSize / 2, Math.ceil(boundariesHz[i] * fftSize / sampleRate));
    }
  }
  function updatePulse(band, flux, fraction, now, dt) {
    // Learn the ordinary spectral motion of this band (e.g. a sustained noisy
    // cymbal). A new attack has to rise above that moving background.
    const mean = fluxMean[band], deviation = fluxDeviation[band];
    const threshold = Math.max(.15, mean + 1.65 * deviation + .065);
    const learn = -Math.expm1(-dt / .7);
    fluxMean[band] += (flux - mean) * learn;
    fluxDeviation[band] += (Math.abs(flux - mean) - deviation) * learn;
    pulse[band] *= Math.exp(-dt / pulseDecay[band]);
    if (flux < threshold * .86) armed[band] = 1;
    if (armed[band] && flux > threshold && now >= readyAt[band]) {
      pulse[band] = Math.min(1, .45 + .25 * fraction + 1.3 * (flux - threshold));
      readyAt[band] = now + minimumInterval[band];
      armed[band] = 0;
    }
  }
  function capture(spectrum, now) {
    if (reduced) return;
    // Seed the comparison after a reset or a suspended animation clock; a
    // seek, first frame or new FFT size alone should not register as an attack.
    if (lastTime !== null && (now < lastTime || now - lastTime > .35)) reset();
    const firstFrame = lastTime === null;
    const dt = firstFrame ? 1 / 30 : now - lastTime;
    if (dt <= 0) return;
    lastTime = now;
    for (let band = 0; band < envelope.length; band++) {
      // The input is in dB. Summing linear bin powers gives band energy and
      // keeps a sustained tone comparable when the user changes FFT length.
      let power = 0, risingPower = 0;
      for (let i = bins[band]; i < bins[band + 1]; i++) {
        const magnitude = 10 ** (spectrum[i] / 20);
        const rise = Math.max(0, magnitude - previousMagnitude[i]);
        previousMagnitude[i] = magnitude;
        power += magnitude * magnitude;
        risingPower += rise * rise;
      }
      const db = 10 * Math.log10(power);
      const fraction = Math.max(0, Math.min(1, (db - floorDb[band]) / (topDb[band] - floorDb[band])));
      const target = fraction * fraction;
      const timeConstant = target > envelope[band] ? attack[band] : release[band];
      envelope[band] += (target - envelope[band]) * -Math.expm1(-dt / timeConstant);
      // Positive spectral flux distinguishes a new note from a held note of
      // equal loudness. Normalize per band and attenuate changes near silence.
      const gate = Math.max(0, Math.min(1, (db - floorDb[band] - 3) / 17));
      const cadence = Math.min(1.4, (1 / 30) / dt);
      const flux = firstFrame || !power ? 0 : Math.min(1, Math.sqrt(risingPower / power) * gate * cadence);
      updatePulse(band, flux, fraction, now, dt);
    }
    if (now < nextPaint) return;
    const paintStep = 1 / 30;
    nextPaint += (Math.floor((now - nextPaint) / paintStep) + 1) * paintStep;
    const peak = Math.max(envelope[0], envelope[1], envelope[2]);
    const overall = .5 * peak + (envelope[0] + envelope[1] + envelope[2]) / 6;
    for (let i = 0; i < envelope.length; i++) {
      publish(i, envelope[i]);
      publish(4+i, pulse[i]);
    }
    publish(3, overall);
  }
  preference.addEventListener("change", event => {
    reduced = event.matches;
    reset();
  });
  reset();
  return {configure, capture, reset};
})();
