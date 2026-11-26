"use strict";

class SignalLab {
  constructor() {
    this.node = null;
    this.rate = 0;
    this.frozen = false;
    this.hasFrame = false;
    this.hz = null;
    this.source = "";
    $("freeze").addEventListener("click", () => {
      this.frozen = !this.frozen;
      this.status();
    });
    $("fft-size").addEventListener("change", () => {
      this.configure();
      this.draw();
    });
    this.configure();
  }
  configure() {
    const size = Number($("fft-size").value);
    if (this.node) this.node.fftSize = size;
    this.wave = new Float32Array(size);
    this.spectrum = new Float32Array(size / 2);
    if (this.stereo) {
      for (const channel of this.stereo) channel.fftSize = size;
      this.mix = new Float32Array(size/2);
      this.right = new Float32Array(size/2);
    }
    this.hasFrame = false;
    this.hz = null;
    this.frozen = false;
    this.status();
    this.metrics();
  }
  start(ctx, input, sourceName, stereo=false) {
    this.rate = ctx.sampleRate;
    this.source = sourceName;
    this.node = ctx.createAnalyser();
    this.node.smoothingTimeConstant = 0;
    input.connect(this.node);
    if (stereo) {
      this.splitter = ctx.createChannelSplitter(2);
      input.connect(this.splitter);
      this.stereo = [0,1].map(index => {
        const channel = ctx.createAnalyser();
        channel.smoothingTimeConstant = 0;
        this.splitter.connect(channel,index);
        return channel;
      });
    }
    this.configure();
  }
  stop() {
    if (this.node) this.node.disconnect();
    if (this.splitter) this.splitter.disconnect();
    this.splitter = this.stereo = this.mix = this.right = null;
    this.node = null;
    this.status();
  }
  clear() {
    this.rate = 0;
    this.source = "";
    this.configure();
    this.draw();
  }
  status() {
    $("freeze").disabled = !this.hasFrame;
    $("freeze").setAttribute("aria-pressed", String(this.frozen));
    $("freeze").textContent = this.frozen ? "解除冻结" : "冻结一帧";
    $("fft-size").disabled = this.frozen;
    const activity = this.frozen ? "已冻结" : this.node ? "实时分析" : "最后一帧";
    const waiting = document.body.dataset.room === "listen" ? "等待播放录音" : "等待输入 · 播放示范或打开麦克风";
    $("lab-source").textContent = this.node || this.hasFrame ? this.source + " · " + activity : waiting;
  }
  metrics() {
    $("fs").textContent = this.rate ? (this.rate / 1000) + " kHz" : "—";
    $("window-ms").textContent = this.rate ? (1000 * this.wave.length / this.rate).toFixed(1) + " ms" : "—";
    $("bins").textContent = this.rate ? (this.rate / this.wave.length).toFixed(2) + " Hz" : "—";
    $("f0").textContent = this.hz ? this.hz.toFixed(1) + " Hz" : "—";
    $("period").textContent = this.hz ? (1000 / this.hz).toFixed(2) + " ms" : "—";
  }
  readStereoSpectrum() {
    this.stereo[0].getFloatFrequencyData(this.mix);
    this.stereo[1].getFloatFrequencyData(this.right);
    for (let i=0; i<this.mix.length; i++) {
      const power = (10 ** (this.mix[i]/10) + 10 ** (this.right[i]/10)) * .5;
      this.mix[i] = 10 * Math.log10(power);
    }
    return this.mix;
  }
  capture(hz, stereoSpectrum=null) {
    if (!this.node || this.frozen) return;
    this.node.getFloatTimeDomainData(this.wave);
    if (stereoSpectrum) this.spectrum.set(stereoSpectrum);
    else this.node.getFloatFrequencyData(this.spectrum);
    this.hz = hz;
    if (!this.hasFrame) { this.hasFrame = true; this.status(); }
    this.metrics();
    this.draw();
  }
  draw() {
    this.plot($("wave"), false);
    this.plot($("fft"), true);
  }
  plot(canvas, spectral) {
    const {ctx, width, height} = surface(canvas);
    const left = 41, top = 18, bottom = height - 22, right = width - 12;
    if (right <= left) return;
    const plotHeight = bottom - top, plotWidth = right - left;
    const maxX = spectral ? Math.min(3000, (this.rate || 48000) / 2) : 24;
    const x = v => left + v / maxX * plotWidth;
    const count = Math.min(this.wave.length, Math.max(2, Math.round((this.rate || 48000) * .024)));
    const first = this.wave.length - count;
    let limit = 1;
    if (!spectral && this.hasFrame) {
      let max = .035;
      for (let i = first; i < this.wave.length; i++) max = Math.max(max, Math.abs(this.wave[i]));
      limit = Math.ceil(max * 20) / 20;
    }
    const y = v => spectral ? top + clamp(-v / 90, 0, 1) * plotHeight : top + (1 - v / limit) * .5 * plotHeight;
    ctx.font = "11px Consolas, monospace"; ctx.textBaseline = "middle"; ctx.fillStyle = "#b7cdc0";
    for (const v of (spectral ? [0,-30,-60,-90] : [limit,0,-limit])) {
      const yy = y(v);
      line(ctx,left,yy,right,yy,"#3f584c"); ctx.textAlign = "right";
      ctx.fillText(spectral ? String(v) : Number(v.toFixed(2)).toString(),left-5,yy);
    }
    for (let i = 0; i <= 3; i++) {
      const value = maxX * i / 3, xx = x(value);
      line(ctx,xx,top,xx,bottom,"#3f584c");
      ctx.textAlign = i === 3 ? "right" : i === 0 ? "left" : "center";
      ctx.fillText(spectral ? (i === 3 ? "3 kHz" : (value ? value/1000 + "k" : "0")) : value + (i === 3 ? " ms" : ""),xx,height-9);
    }
    if (!this.hasFrame) return;
    const samples = spectral ? Math.min(this.spectrum.length, Math.floor(maxX * this.wave.length / this.rate) + 1) : count;
    ctx.beginPath();
    for (let i=0; i<samples; i++) {
      const xx = spectral ? x(i * this.rate / this.wave.length) : x(i * 1000 / this.rate);
      const yy = y(spectral ? this.spectrum[i] : this.wave[first+i]);
      if (!i) ctx.moveTo(xx,yy); else ctx.lineTo(xx,yy);
    }
    ctx.strokeStyle = spectral ? "#f4bb92" : "#a6e4bf"; ctx.lineWidth = 1.7; ctx.stroke();
    if (!spectral && this.hz) {
      const periodMs = 1000/this.hz;
      const end = Math.min(this.wave.length-1, first+Math.floor(count/3));
      let crossing = first;
      while (crossing < end && !(this.wave[crossing] <= 0 && this.wave[crossing+1] > 0)) crossing++;
      const from = (crossing-first)*1000/this.rate, to = from+periodMs;
      if (to <= maxX) {
        line(ctx,x(from),12,x(to),12,"#cde9b3");
        for (const ms of [from,to]) line(ctx,x(ms),9,x(ms),16,"#cde9b3");
        ctx.textAlign="center"; ctx.fillStyle="#d8edcc"; ctx.fillText("T₀",x((from+to)/2),6);
      }
    }
    if (spectral) {
      ctx.lineTo(right,bottom); ctx.lineTo(left,bottom); ctx.closePath();
      ctx.fillStyle = "#eab28522"; ctx.fill();
      if (this.hz) {
        let lastLabel = -Infinity;
        for (let h=1; h<=5 && h*this.hz<maxX; h++) {
          const xx=x(h*this.hz);
          ctx.setLineDash([2,4]); line(ctx,xx,top,xx,bottom,h===1?"#c9efb7":"#a4c8a79a"); ctx.setLineDash([]);
          if (xx-lastLabel>26 && xx<right-12) {
            ctx.textAlign="center"; ctx.fillStyle="#d8edcc";
            ctx.fillText(h===1?"f₀":h+"f₀",xx,8); lastLabel=xx;
          }
        }
      }
    }
  }
}
