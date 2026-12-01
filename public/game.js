"use strict";

const voiceGame = (() => {
  const islands = [
    [-3, 7, 0], [8.8, 14.1, .32], [16.2, 22.2, .64],
    [24.5, 29.6, .25], [32, 38.2, .62], [40.7, 49, .18]
  ];
  const startX = 1.2, finishX = 46.6, speed = 4.8;
  const canvas = $("game-canvas"), envelopeCanvas = $("game-envelope");
  const sensitivity = $("game-sensitivity");
  const trace = new Float32Array(90);
  const simKeys = new Set(["ArrowRight", "KeyD", "Space", "ArrowUp"]);
  const keysDown = new Set();
  let visible = false, status = "idle", inputMode = "", generation = 0;
  let microphone, micSource, context, analyser, samples, frame, lastTime = 0, lastRead = 0;
  let walkPointer, jumpQueued = false, primed = true;
  let noise = -66, walkThreshold, jumpThreshold, level = -80;
  let calibration = [], calibrationEnd = 0, traceIndex = 0;
  let x, y, velocity, onIsland, stride, camera;

  function resetRound() {
    x = startX; y = 0; velocity = 0; onIsland = islands[0]; stride = 0; camera = x;
    level = -80; primed = true; jumpQueued = false; walkPointer = undefined;
    lastTime = lastRead = traceIndex = 0;
    calibration = []; trace.fill(-80); keysDown.clear();
    updateThresholds();
  }
  function updateThresholds() {
    const adjustment = (55 - Number(sensitivity.value)) * .29;
    walkThreshold = clamp(clamp(noise + 8, -54, -31) + adjustment, -69, -24);
    jumpThreshold = clamp(clamp(noise + 22, -36, -17) + adjustment, walkThreshold + 9, -10);
    $("game-walk-line").style.left = displayLevel(walkThreshold) * 100 + "%";
    $("game-jump-line").style.left = displayLevel(jumpThreshold) * 100 + "%";
    $("game-walk-threshold").textContent = Math.round(walkThreshold);
    $("game-jump-threshold").textContent = Math.round(jumpThreshold);
  }
  function displayLevel(db) { return clamp((db + 75) / 75, 0, 1); }
  function report(message) {
    const node = $("game-status");
    if (node.textContent !== message) node.textContent = message;
  }
  function result(title, detail) {
    $("game-result").hidden = !title;
    $("game-result-title").textContent = title;
    $("game-result-detail").textContent = detail;
  }
  function setControls() {
    const active = status === "running" || status === "calibrating" || status === "request";
    $("game-mic").hidden = $("game-keys").hidden = active;
    $("game-mic").textContent = status === "won" || status === "lost" ? "声控再玩一次" : "开启麦克风";
    $("game-stop").hidden = !active;
    $("game-stop").textContent = status === "request" ? "取消授权" : "结束本轮";
    $("game-touch").hidden = status !== "running" || inputMode !== "keys";
    sensitivity.disabled = inputMode === "keys";
    $("game-source").textContent = inputMode === "keys" ? "按键模拟" : status === "request" ? "等待授权" : microphone ? "麦克风输入" : "麦克风关闭";
  }
  function paint() {
    if (!visible) return;
    renderIslandGame(canvas, islands, {x, y, stride, camera, grounded: !!onIsland, finishX});
  }
  function updateReadout() {
    const percent = Math.round(clamp((x-startX)/(finishX-startX),0,1)*100);
    $("game-progress").value = percent;
    $("game-progress-text").textContent = percent + "%";
    $("game-db").textContent = !inputMode || status === "request" ? "— dBFS" : Math.round(level) + " dBFS";
    $("game-fill").style.transform = "scaleX(" + (inputMode ? displayLevel(level) : 0) + ")";
    if (visible) drawEnvelope();
  }
  function drawEnvelope() {
    const {ctx, width, height} = surface(envelopeCanvas);
    if (width < 50) return;
    const left = 28, right = width - 9, top = 10, bottom = height - 18;
    const chartY = db => bottom - displayLevel(db) * (bottom - top);
    ctx.font = "10px Consolas, monospace";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#b3cdc8";
    ctx.textAlign = "right";
    for (const db of [0,-25,-50,-75]) {
      const py = chartY(db);
      ctx.fillText(db, left - 5, py);
      line(ctx, left, py, right, py, "#365861");
    }
    ctx.setLineDash([3,4]);
    for (const [db, color] of [[walkThreshold,"#84cdb2"],[jumpThreshold,"#edb86b"]]) {
      line(ctx, left, chartY(db), right, chartY(db), color);
    }
    ctx.setLineDash([]);
    ctx.fillText("0 s", right, height - 8);
    ctx.textAlign = "left";
    ctx.fillText("−3 s", left, height - 8);
    if (!traceIndex) return;
    ctx.beginPath();
    for (let i = 0; i < trace.length; i++) {
      const px = left + i / (trace.length - 1) * (right - left);
      const py = chartY(trace[(traceIndex + i) % trace.length]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.lineWidth = 1.6; ctx.strokeStyle = "#f5ebaf"; ctx.stroke();
  }
  function closeInput() {
    generation++;
    cancelAnimationFrame(frame);
    const oldStream = microphone, oldContext = context;
    micSource?.disconnect();
    microphone = micSource = context = analyser = null;
    inputMode = ""; walkPointer = undefined; keysDown.clear(); jumpQueued = false;
    $("game-walk").setAttribute("aria-pressed", "false");
    oldStream?.getTracks().forEach(track => track.stop());
    if (oldContext && oldContext.state !== "closed") oldContext.close().catch(() => {});
  }
  function stopRound(outcome = "idle", message = "") {
    closeInput();
    status = outcome;
    if (status === "idle") {
      resetRound();
      result("让声音带你起跳", "开启麦克风开始，也可用按键试玩。");
      report(message || "等你发出第一声。");
    } else if (status === "won") {
      result("成功抵达灯塔！", "再试一次，或回到「跟唱练习」。");
      report("闯关成功。");
    } else if (status === "lost") {
      result("掉下浮岛了", "在岛边先起跳，落地前放轻声音。");
      report("本轮结束，可以重新挑战。");
    } else {
      result("麦克风连接失败", message);
      report(message);
    }
    setControls(); updateReadout(); paint();
  }
  function step(dt, moving, jumping) {
    if (jumping && onIsland) {
      onIsland = null;
      velocity = 7.55;
    }
    if (moving || !onIsland) {
      x += speed * dt;
      stride += dt * 21;
    }
    if (onIsland && x > onIsland[1]) onIsland = null;
    if (!onIsland) {
      const before = y;
      velocity -= 14 * dt;
      y += velocity * dt;
      if (velocity < 0) {
        onIsland = islands.find(([from,to,top]) => x >= from && x <= to && before >= top && y <= top) || null;
        if (onIsland) { y = onIsland[2]; velocity = 0; }
      }
    }
    camera += (x-camera) * -Math.expm1(-dt / .095);
    if (y < -2.7) stopRound("lost");
    else if (x >= finishX && onIsland) stopRound("won");
  }
  function micLevel(dt) {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0, energy = 0;
    for (const value of samples) { sum += value; energy += value * value; }
    const mean = sum / samples.length;
    const rms = Math.sqrt(Math.max(0, energy / samples.length - mean * mean));
    const reading = Math.max(-80, 20 * Math.log10(rms));
    level += (reading-level) * -Math.expm1(-dt / (reading > level ? .021 : .09));
    return reading;
  }
  function tick(time) {
    const dt = lastTime ? clamp((time-lastTime)/1000, .001, .035) : 1/60;
    lastTime = time;
    if (inputMode === "voice") {
      const raw = micLevel(dt);
      if (status === "calibrating") {
        calibration.push(raw);
        if (time >= calibrationEnd) {
          calibration.sort((a,b) => a-b);
          noise = calibration[Math.floor(calibration.length*.6)];
          updateThresholds();
          status = "running";
          result("", "");
          report("轻声让小猫前进，在岛边加大音量起跳。");
          setControls();
        }
      } else {
        if (level < jumpThreshold - 5) primed = true;
        const jumping = primed && level >= jumpThreshold;
        if (jumping) primed = false;
        step(dt, level >= walkThreshold, jumping);
      }
    } else {
      const moving = walkPointer !== undefined || keysDown.has("ArrowRight") || keysDown.has("KeyD");
      level = jumpQueued || !onIsland ? -26 : moving ? -44 : -80;
      step(dt, moving, jumpQueued);
      jumpQueued = false;
    }
    if (status !== "running" && status !== "calibrating") return;
    if (time - lastRead >= 33) {
      trace[traceIndex++ % trace.length] = level;
      updateReadout(); lastRead = time;
    }
    paint();
    frame = requestAnimationFrame(tick);
  }
  async function startVoice() {
    closeInput(); resetRound();
    const id = generation;
    inputMode = "voice"; status = "request";
    result("等待麦克风授权", "请在浏览器提示中选择允许。");
    report("等待授权。"); setControls(); updateReadout();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("请在 HTTPS 页面中开启麦克风，或用按键试玩。");
      }
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) throw new Error("此浏览器无法处理声音，可使用按键试玩。");
      const nextContext = new AudioCtor();
      context = nextContext;
      // Resume during the click gesture. Never connect the microphone to audio output.
      const ready = nextContext.resume().then(() => true, () => false);
      const stream = await navigator.mediaDevices.getUserMedia({audio:{
        channelCount:1, echoCancellation:false, autoGainControl:false, noiseSuppression:false
      }});
      if (id !== generation) { stream.getTracks().forEach(track => track.stop()); return; }
      microphone = stream;
      if (!await ready) throw new Error("浏览器没有启动音频，可重试或用按键试玩。");
      if (id !== generation) return;
      micSource = nextContext.createMediaStreamSource(stream);
      analyser = nextContext.createAnalyser();
      analyser.fftSize = 2048;
      micSource.connect(analyser);
      samples = new Float32Array(analyser.fftSize);
      for (const track of stream.getAudioTracks()) track.addEventListener("ended", () => {
        if (id === generation) stopRound("error", "麦克风断开了，重新连接后可以再试。");
      }, {once:true});
      status = "calibrating"; calibrationEnd = performance.now() + 1000;
      result("正在测量环境声…", "先安静一秒，随后用声音控制小猫。");
      report("正在测量环境声。"); setControls();
      frame = requestAnimationFrame(tick);
    } catch (error) {
      if (id !== generation) return;
      const messages = {
        NotAllowedError: "请在地址栏允许使用麦克风，或用按键试玩。",
        NotFoundError: "没有找到麦克风，可以先用按键试玩。",
        NotReadableError: "麦克风暂不可用，关闭占用它的应用后再试。"
      };
      stopRound("error", messages[error.name] || error.message || "可以重试或用按键试玩。");
    }
  }
  function startKeys() {
    closeInput(); resetRound();
    inputMode = "keys"; status = "running";
    result("", "");
    report("按住 → 或 D 前进，按空格或 ↑ 跳跃。手机可用下方按钮。");
    setControls(); updateReadout();
    frame = requestAnimationFrame(tick);
  }
  $("game-mic").addEventListener("click", startVoice);
  $("game-keys").addEventListener("click", startKeys);
  $("game-stop").addEventListener("click", () => stopRound());
  sensitivity.addEventListener("input", () => { updateThresholds(); updateReadout(); });
  const walkButton = $("game-walk");
  walkButton.addEventListener("pointerdown", event => {
    if (inputMode !== "keys" || event.button !== 0) return;
    walkPointer = event.pointerId;
    walkButton.setPointerCapture(walkPointer);
    walkButton.setAttribute("aria-pressed", "true");
  });
  for (const name of ["pointerup","pointercancel","lostpointercapture"]) walkButton.addEventListener(name, event => {
    if (walkPointer !== event.pointerId) return;
    walkPointer = undefined;
    walkButton.setAttribute("aria-pressed", "false");
  });
  $("game-jump").addEventListener("click", () => { if (inputMode === "keys") jumpQueued = true; });
  window.addEventListener("keydown", event => {
    if (!visible || inputMode !== "keys" || !simKeys.has(event.code) || $("guide").open || event.target === $("game-stop")) return;
    event.preventDefault();
    keysDown.add(event.code);
    if (!event.repeat && (event.code === "Space" || event.code === "ArrowUp")) jumpQueued = true;
  });
  window.addEventListener("keyup", event => keysDown.delete(event.code));
  window.addEventListener("blur", () => { keysDown.clear(); });
  document.addEventListener("visibilitychange", () => {
    if (visible && document.hidden && inputMode) stopRound("idle", "切换标签页时，本轮已结束。");
  });
  window.addEventListener("pagehide", () => { if (visible) stopRound(); });
  new ResizeObserver(() => { if (visible) { paint(); drawEnvelope(); } }).observe(canvas);
  return {
    enter() { visible = true; stopRound(); },
    leave() { visible = false; stopRound(); }
  };
})();
