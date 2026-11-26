"use strict";

const soundMotion = (() => {
  const root = document.documentElement;
  const properties = ["--sound-low", "--sound-mid", "--sound-high", "--sound-level"];
  const boundariesHz = [40, 250, 2000, 12000];
  const bins = new Uint32Array(4);
  const floorDb = [-63, -63, -68], topDb = [-17, -17, -25];
  const attack = [.15, .19, .10], release = [.65, .48, .34];
  const envelope = new Float32Array(3);
  // Keep CSS writes sparse and reuse their strings throughout playback.
  const steps = Array.from({length: 129}, (_, i) => String(i / 128));
  const published = new Int16Array(4).fill(-1);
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
    lastTime = null; nextPaint = 0;
    for (let i = 0; i < properties.length; i++) publish(i, 0);
  }
  function configure(sampleRate, fftSize) {
    // Half-open frequency bands. An upper edge may coincide with Nyquist.
    for (let i = 0; i < bins.length; i++) {
      bins[i] = Math.min(fftSize / 2, Math.ceil(boundariesHz[i] * fftSize / sampleRate));
    }
  }
  function capture(spectrum, now) {
    if (reduced) return;
    const dt = lastTime === null ? 1 / 30 : Math.max(0, Math.min(.2, now - lastTime));
    lastTime = now;
    for (let band = 0; band < envelope.length; band++) {
      // The input is in dB. Summing linear bin powers gives band energy and
      // keeps a sustained tone comparable when the user changes FFT length.
      let power = 0;
      for (let i = bins[band]; i < bins[band + 1]; i++) {
        power += 10 ** (spectrum[i] / 10);
      }
      const db = 10 * Math.log10(power);
      const fraction = Math.max(0, Math.min(1, (db - floorDb[band]) / (topDb[band] - floorDb[band])));
      const target = fraction * fraction;
      const timeConstant = target > envelope[band] ? attack[band] : release[band];
      envelope[band] += (target - envelope[band]) * -Math.expm1(-dt / timeConstant);
    }
    if (now < nextPaint) return;
    nextPaint = now + .05;
    const peak = Math.max(envelope[0], envelope[1], envelope[2]);
    const overall = .5 * peak + (envelope[0] + envelope[1] + envelope[2]) / 6;
    for (let i = 0; i < envelope.length; i++) publish(i, envelope[i]);
    publish(3, overall);
  }
  preference.addEventListener("change", event => {
    reduced = event.matches;
    reset();
  });
  reset();
  return {configure, capture, reset};
})();
