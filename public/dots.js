"use strict";

class DotSpectrum {
  constructor(canvas) {
    this.canvas = canvas;
    this.level = new Float32Array(96);
    this.peak = new Float32Array(this.level.length);
    this.edges = new Uint16Array(this.level.length + 1);
    this.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    this.lastUpdate = null;
  }
  start(sampleRate, fftSize, name) {
    this.reset();
    soundMotion.configure(sampleRate, fftSize);
    const ceiling = Math.min(16000, sampleRate / 2);
    // A mel-spaced axis gives the lower octaves enough columns to see pitch changes.
    for (let i = 0; i < this.edges.length; i++) {
      const hz = 700 * Math.expm1(i / this.level.length * Math.log1p(ceiling / 700));
      this.edges[i] = Math.min(fftSize / 2, Math.max(1, Math.ceil(hz * fftSize / sampleRate)));
    }
    $("dot-input").textContent = name;
  }
  reset() {
    soundMotion.reset();
    this.level.fill(0); this.peak.fill(0); this.lastUpdate = null;
    $("dot-input").textContent = "等待音频";
    this.draw();
  }
  capture(spectrum, now) {
    soundMotion.capture(spectrum, now);
    const elapsed = this.lastUpdate === null ? 1 : now - this.lastUpdate;
    const reduced = this.reducedMotion.matches;
    if (reduced && elapsed < .2) return;
    this.lastUpdate = now;
    for (let band = 0; band < this.level.length; band++) {
      let db = -Infinity;
      for (let k = this.edges[band]; k < this.edges[band+1]; k++) db = Math.max(db, spectrum[k]);
      const strength = clamp((db + 78) / 62, 0, 1);
      this.level[band] = reduced ? strength : Math.max(strength, this.level[band] - elapsed * 2.4);
      this.peak[band] = reduced ? strength : Math.max(strength, this.peak[band] - elapsed * .85);
    }
    this.draw();
  }
  draw() {
    const {ctx, width, height} = surface(this.canvas);
    if (width < 1 || height < 1) return;
    const cols = Math.min(this.level.length, Math.max(1, Math.floor(width / 6)));
    const rows = 8, dy = height / (rows + 2.8), baseline = rows * dy;
    const dx = width / cols, size = Math.min(dx * .66, dy * .73);
    for (let col = 0; col < cols; col++) {
      const end = Math.floor((col + 1) * this.level.length / cols);
      let level = 0, peak = 0;
      for (let i = Math.floor(col * this.level.length / cols); i < end; i++) {
        level = Math.max(level, this.level[i]); peak = Math.max(peak, this.peak[i]);
      }
      const x = (col + .5) * dx - size/2, lit = Math.round(level * rows);
      ctx.fillStyle = "#54705b";
      ctx.fillRect(x, baseline, size, size);
      for (let row = 1; row <= lit; row++) {
        ctx.fillStyle = row > 5 ? "#e6edba" : "#b5d7a7";
        ctx.fillRect(x, baseline-row*dy, size, size);
      }
      const cap = Math.round(peak*rows);
      if (cap > lit) {
        ctx.fillStyle = "#e6edba"; ctx.fillRect(x, baseline-cap*dy, size, size);
      }
      ctx.fillStyle = "#78977c";
      for (let row = 1; row <= Math.round(level*2); row++) ctx.fillRect(x, baseline+row*dy, size, size*.75);
    }
  }
}
