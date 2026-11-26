"use strict";

const $ = id => document.getElementById(id);
const beat = 60 / 96;
const song = [
  ["A", 60, 1], ["B", 60, 1], ["C", 67, 1], ["D", 67, 1],
  ["E", 69, 1], ["F", 69, 1], ["G", 67, 2],
  ["H", 65, 1], ["I", 65, 1], ["J", 64, 1], ["K", 64, 1],
  ["L", 62, .5], ["M", 62, .5], ["N", 62, .5], ["O", 62, .5], ["P", 60, 2]
];
let scoreEnd = 0;
const notes = song.map(([letter, midi, beats], i) => {
  const note = {letter, midi, start: scoreEnd, duration: beats * beat};
  scoreEnd += note.duration;
  note.end = scoreEnd;
  const token = document.createElement("span");
  token.className = "letter";
  token.textContent = letter;
  $(i < 7 ? "first" : "second").append(token);
  note.token = token;
  return note;
});
const toHz = midi => 440 * 2 ** ((midi - 69) / 12);
const toMidi = hz => 69 + 12 * Math.log2(hz / 440);
function noteName(midi) {
  const n = Math.round(midi);
  return ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);
}
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const register = () => Number($("register").value);
const noteAt = seconds => notes.findIndex(n => seconds < n.end);
const roll = $("roll"), dial = $("dial");
let mode = "idle", active = -1, cursor = 0, hasCursor = false;
let generation = 0, context = null, stream = null, source = null, analyser = null;
let frame, spectrum, detector, raf = 0, startTime = 0, previousSample = -1;
let trace = [], centsNow = null, errors = [];

function surface(canvas) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return {ctx, width, height};
}
function line(ctx, x1, y1, x2, y2, color, thickness = 1) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = color; ctx.lineWidth = thickness; ctx.stroke();
}
function rounded(ctx, x, y, w, h, r, fill) {
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); ctx.fill();
}
function drawRoll() {
  const {ctx, width, height} = surface(roll);
  if (width < 50) return;
  const left = 27, right = width - 5, top = 7, bottom = height - 28;
  const shift = register();
  const x = t => left + (right - left) * t / scoreEnd;
  const y = midi => bottom - ((midi - shift - 59) / 11) * (bottom - top);
  ctx.font = "11px Consolas, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  for (const midi of [60,62,64,65,67,69]) {
    const yy = y(midi);
    ctx.fillStyle = "#52675b"; ctx.fillText(noteName(midi + shift), 0, yy);
    line(ctx, left, yy, right, yy, "#dde2d7");
  }
  for (let b = 0; b <= 16; b++) {
    const xx = x(b * beat);
    ctx.setLineDash(b % 4 ? [2, 5] : []);
    line(ctx, xx, top, xx, bottom, b === 8 ? "#aab9a8" : "#e0e5d9");
    ctx.setLineDash([]);
  }
  ctx.font = "11px Consolas, monospace";
  for (const t of [0,2.5,5,7.5,10]) {
    ctx.textAlign = t === 10 ? "right" : (t === 0 ? "left" : "center");
    ctx.fillStyle = "#607064"; ctx.fillText(t + "s", x(t), height - 12);
  }
  notes.forEach((note, i) => {
    const yy = y(note.midi + shift), xx = x(note.start) + 1;
    const w = Math.max(2, x(note.end) - xx - 2);
    rounded(ctx, xx, yy - 5, w, 10, 3, i === active ? "#b34a30" : "#e8a28c");
    if (w > 10) {
      ctx.textAlign = "center"; ctx.fillStyle = "#64564b"; ctx.font = "bold 11px Georgia, serif";
      ctx.fillText(note.letter, xx + w / 2, yy - 13);
    }
  });
  let last = null;
  for (const sample of trace) {
    if (sample.midi === null) { last = null; continue; }
    const xx = x(sample.time), rawY = y(sample.midi), yy = clamp(rawY, top, bottom);
    if (last) line(ctx, last.x, last.y, xx, yy, "#237a65", 2.4);
    else { ctx.beginPath(); ctx.arc(xx, yy, 1.7, 0, Math.PI * 2); ctx.fillStyle = "#237a65"; ctx.fill(); }
    last = {x: xx, y: yy};
  }
  if (hasCursor) {
    const xx = x(cursor);
    line(ctx, xx, top, xx, bottom, "#355849", 1.25);
    ctx.fillStyle = "#355849"; ctx.beginPath(); ctx.moveTo(xx - 3.5, top);
    ctx.lineTo(xx + 3.5, top); ctx.lineTo(xx, top + 5); ctx.closePath(); ctx.fill();
  }
}
function drawDial() {
  const {ctx, width, height} = surface(dial);
  if (!width) return;
  const cx = width / 2, cy = height * 1.26, radius = Math.min(width * .47, height * 1.1);
  const angle = value => -Math.PI / 2 + value / 100 * 0.99;
  const point = (a, r) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  ctx.lineCap = "round";
  for (const [from,to,color] of [[-100,-25,"#a8bda6"],[-25,25,"#a8d8b1"],[25,100,"#e6a58b"]]) {
    ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.arc(cx, cy, radius, angle(from), angle(to)); ctx.stroke();
  }
  for (let v = -100; v <= 100; v += 10) {
    const a = angle(v), p = point(a, radius - 4), q = point(a, radius - (v % 50 ? 8 : 12));
    line(ctx, ...p, ...q, "#a2b4a0", 1);
  }
  const value = centsNow === null ? 0 : clamp(centsNow, -100, 100);
  const a = angle(value), end = point(a, radius - 12), base = point(a, radius * .42);
  line(ctx, ...base, ...end, centsNow === null ? "#97ab99" : "#fff3d5", 2);
  ctx.font = "11px sans-serif"; ctx.textBaseline = "bottom"; ctx.textAlign = "center";
  ctx.fillStyle = "#dae3d5";
  for (const [value,label] of [[-100,"偏低"],[100,"偏高"]]) {
    const p = point(angle(value), radius); ctx.fillText(label, p[0], Math.min(height, p[1] + 20));
  }
}
function setMeter(label, detail = "音高偏差 · 音分", frequency = null, cents = null) {
  centsNow = cents;
  if ($("reading").textContent !== label) $("reading").textContent = label;
  $("reading").className = cents === null ? "" : Math.abs(cents) <= 25 ? "tune" : "off";
  $("deviation").textContent = detail;
  $("measured").textContent = frequency ? noteName(toMidi(frequency)) : "—";
  $("measured-hz").textContent = frequency ? frequency.toFixed(1) + " Hz" : "— Hz";
  drawDial();
}
function setNote(index) {
  if (active >= 0) notes[active].token.classList.remove("current");
  active = index;
  if (active >= 0) notes[active].token.classList.add("current");
  const midi = notes[Math.max(0, active)].midi + register();
  $("target").textContent = noteName(midi);
  $("target-hz").textContent = toHz(midi).toFixed(1) + " Hz";
}
function showNotice(message) {
  $("notice").textContent = message;
  $("notice").hidden = !message;
}
function updateControls() {
  const recording = ["request", "count", "practice"].includes(mode);
  $("practice-label").textContent = recording ? (mode === "request" ? "取消请求" : "停止跟唱") : "开始跟唱";
  $("demo-label").textContent = mode === "demo" ? "停止示范" : "听示范";
  $("practice").classList.toggle("stop", recording);
  $("demo").classList.toggle("stop", mode === "demo");
  $("register").disabled = mode !== "idle";
  $("mic-status").textContent = stream ? "麦克风已开" : mode === "request" ? "等待授权" : "麦克风关闭";
  $("mic-status").classList.toggle("on", !!stream);
}
function updateProgress() {
  $("progress").style.width = (100 * cursor / scoreEnd) + "%";
  $("time").textContent = "00:" + String(Math.floor(cursor + .0001)).padStart(2, "0");
}
function release() {
  generation++;
  cancelAnimationFrame(raf);
  if (stream) stream.getTracks().forEach(track => track.stop());
  if (source) source.disconnect();
  if (analyser) analyser.disconnect();
  if (context && context.state !== "closed") context.close().catch(() => {});
  stream = source = analyser = context = null;
  mode = "idle";
  updateControls();
}
function finish(completed = false) {
  const wasSinging = mode === "practice";
  const oldMode = mode;
  release();
  if (completed) { cursor = scoreEnd; updateProgress(); }
  $("transport").textContent = completed ? (wasSinging ? "跟唱结束" : "示范结束") : "已停止";
  if (completed && wasSinging && errors.length) {
    const mean = Math.round(errors.reduce((sum, n) => sum + n, 0) / errors.length);
    setMeter("跟唱完成", "有效发声平均偏差 " + mean + " 音分");
  } else if (completed && wasSinging) {
    setMeter("未检测到歌声", "靠近麦克风，再试一次");
  } else {
    setMeter("等待跟唱", oldMode === "demo" && completed ? "点击“开始跟唱”试一遍" : undefined);
  }
  setNote(completed ? notes.length - 1 : -1);
  drawRoll();
}
function reset() {
  trace = []; errors = []; cursor = 0; hasCursor = false; previousSample = -1;
  setNote(-1); updateProgress(); showNotice(""); drawRoll();
}
function tone(ctx, at, length, hz, volume, type, harmonics = false) {
  const oscillator = ctx.createOscillator(), gain = ctx.createGain();
  if (harmonics) oscillator.setPeriodicWave(ctx.createPeriodicWave(
    new Float32Array(5), new Float32Array([0,1,.29,.12,.05])));
  else oscillator.type = type;
  oscillator.frequency.value = hz;
  gain.gain.setValueAtTime(.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + .012);
  gain.gain.exponentialRampToValueAtTime(volume * .49, at + length * .63);
  gain.gain.exponentialRampToValueAtTime(.0001, at + length);
  oscillator.connect(gain); gain.connect(ctx.destination);
  oscillator.start(at); oscillator.stop(at + length + .005);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
}
function sampleVoice(t) {
  analyser.getFloatTimeDomainData(frame);
  analyser.getFloatFrequencyData(spectrum);
  const frequency = detector.estimate(frame, spectrum);
  const measuredAt = t - Math.min(.026, frame.length / (2 * context.sampleRate));
  if (measuredAt < 0) return;
  const index = noteAt(measuredAt);
  if (index < 0) return;
  const midi = frequency ? toMidi(frequency) : null;
  trace.push({time: measuredAt, midi});
  if (midi === null || noteAt(t) !== index) {
    setMeter("等待发声", "唱出字母或轻轻哼唱");
    return;
  }
  const cents = 100 * (midi - notes[index].midi - register());
  const label = Math.abs(cents) <= 25 ? "音准合适" : (cents < 0 ? "偏低 ↑" : "偏高 ↓");
  const roundedCents = Math.round(cents);
  errors.push(Math.abs(cents));
  setMeter(label, (roundedCents > 0 ? "+" : "") + roundedCents + " 音分", frequency, cents);
}
function tick() {
  if (!context) return;
  const t = context.currentTime - startTime;
  if (mode === "count" && t < 0) {
    const count = clamp(Math.ceil(-t / beat), 1, 4);
    const text = "预备 · " + count;
    if ($("transport").textContent !== text) $("transport").textContent = text;
    if ($("reading").textContent !== "预备 " + count) setMeter("预备 " + count, "听起始音，四拍后开唱");
  } else if (t >= 0) {
    if (t >= scoreEnd) { finish(true); return; }
    if (mode === "count") { mode = "practice"; updateControls(); }
    cursor = t; hasCursor = true;
    const index = noteAt(t);
    if (index !== active) {
      setNote(index);
      $("transport").textContent = (mode === "practice" ? "跟唱中" : "示范中") + " · " + notes[index].letter;
    }
    if (mode === "practice" && t - previousSample >= .032) { sampleVoice(t); previousSample = t; }
    updateProgress(); drawRoll();
  }
  raf = requestAnimationFrame(tick);
}
async function begin(kind) {
  const same = kind === "demo" ? mode === "demo" : ["request","count","practice"].includes(mode);
  if (mode !== "idle") finish();
  if (same) return;
  reset();
  const id = ++generation;
  mode = kind === "demo" ? "demo" : "request"; updateControls();
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) throw new Error("此浏览器不支持网页音频，请用新版 Chrome、Edge 或 Safari 打开。");
    const ctx = new AudioCtor();
    context = ctx;
    const ready = ctx.resume();
    if (kind === "demo") {
      await ready;
      if (id !== generation) return;
      startTime = ctx.currentTime + .06;
      for (const n of notes) tone(ctx, startTime + n.start, n.duration * .92, toHz(n.midi + register()), .25, "sine", true);
      setMeter("旋律示范", "跟随音条，听每个字母的音高");
    } else {
      $("transport").textContent = "等待麦克风授权";
      setMeter("等待授权", "请允许浏览器使用麦克风");
      await ready;
      if (id !== generation) return;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("浏览器未开放麦克风。请用独立浏览器通过 HTTPS 或 localhost 打开此页。");
      const input = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}});
      if (id !== generation) { input.getTracks().forEach(track => track.stop()); return; }
      stream = input;
      input.getAudioTracks()[0].addEventListener("ended", () => {
        if (generation === id) { finish(); showNotice("麦克风已断开。重新连接后，可再次开始跟唱。"); }
      }, {once:true});
      source = ctx.createMediaStreamSource(input);
      analyser = ctx.createAnalyser(); analyser.fftSize = 4096; analyser.smoothingTimeConstant = 0;
      source.connect(analyser);
      frame = new Float32Array(analyser.fftSize); spectrum = new Float32Array(analyser.frequencyBinCount);
      detector = new VoicePitch(ctx.sampleRate, analyser.fftSize);
      const countAt = ctx.currentTime + .06;
      startTime = countAt + 4 * beat;
      tone(ctx, countAt, beat * .82, toHz(notes[0].midi + register()), .21, "sine", true);
      for (let i = 1; i < 4; i++) tone(ctx, countAt + i * beat, .062, 840, .10, "sine");
      mode = "count"; updateControls();
    }
    tick();
  } catch (error) {
    if (id !== generation) return;
    finish();
    const messages = {NotAllowedError:"麦克风访问被拒绝。请在浏览器地址栏的站点权限中允许麦克风，再点“开始跟唱”。",
      NotFoundError:"没有找到麦克风。连接麦克风后，请再试一次。",
      NotReadableError:"暂时无法读取麦克风。请检查系统输入设备，关闭占用麦克风的应用后重试。"};
    showNotice(messages[error.name] || error.message || "音频启动失败，请重试。");
  }
}
$("practice").addEventListener("click", () => begin("practice"));
$("demo").addEventListener("click", () => begin("demo"));
$("register").addEventListener("change", () => { reset(); setMeter("等待跟唱"); $("transport").textContent = "准备就绪"; });
$("help").addEventListener("click", () => $("guide").showModal());
$("close-guide").addEventListener("click", () => $("guide").close());
$("guide").addEventListener("click", e => {
  if (e.target !== $("guide")) return;
  const bounds = $("guide").getBoundingClientRect();
  if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) $("guide").close();
});
document.addEventListener("visibilitychange", () => { if (document.hidden && mode !== "idle") finish(); });
window.addEventListener("pagehide", () => { if (mode !== "idle") finish(); });
new ResizeObserver(() => { drawRoll(); drawDial(); }).observe($("score-title").closest("main"));
reset(); setMeter("等待跟唱"); updateControls();
