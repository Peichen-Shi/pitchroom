"use strict";

(() => {
  const audio = $("track-audio"), play = $("track-play"), seek = $("track-seek");
  const tracks = [...document.querySelectorAll("[data-track]")];
  let track = tracks[0], room, audioContext, playerSource, analysisFeed;
  let animation, bins, lastFrame, request = 0;
  const title = () => "《" + track.querySelector("b").textContent + "》";
  const report = message => { $("track-state").textContent = message + title(); };

  function updateTime() {
    const known = Number.isFinite(audio.duration) && audio.duration > 0;
    seek.disabled = !known;
    seek.max = known ? audio.duration : 0;
    seek.value = audio.currentTime;
    seek.setAttribute("aria-valuetext", clockLabel(audio.currentTime));
    $("track-time").textContent = clockLabel(audio.currentTime);
    $("track-total").textContent = known ? clockLabel(audio.duration) : "--:--";
  }
  function stopAnalysis() {
    if (!analysisFeed) return;
    cancelAnimationFrame(animation);
    playerSource.disconnect(analysisFeed);
    analysisFeed.disconnect();
    analysisFeed = null;
    lab.stop();
    dots.reset();
  }
  function drawFrame() {
    const now = audioContext.currentTime;
    if (now - lastFrame >= .03) {
      const spectrum = lab.readStereoSpectrum();
      if (bins !== spectrum.length) {
        bins = spectrum.length;
        dots.start(audioContext.sampleRate, bins * 2, "原曲 · 双声道");
      }
      dots.capture(spectrum, now);
      lab.capture(null, spectrum);
      lastFrame = now;
    }
    animation = requestAnimationFrame(drawFrame);
  }
  function startAnalysis() {
    if (room !== "listen" || audio.paused || audio.seeking || !playerSource) return;
    play.textContent = "暂停";
    report("正在播放");
    if (analysisFeed) return;
    analysisFeed = audioContext.createGain();
    playerSource.connect(analysisFeed);
    lab.start(audioContext, analysisFeed, "原曲 · " + title(), true);
    bins = 0; lastFrame = -Infinity;
    drawFrame();
  }
  function loadTrack() {
    const id = track.dataset.track;
    audio.preload = "metadata";
    audio.src = window.PITCHROOM_TRACKS?.[id] || "audio/tracks/" + id + ".mp3";
    audio.load();
    updateTime();
    play.textContent = "播放";
    report("已选");
  }
  async function startPlayback() {
    const id = ++request;
    try {
      if (!playerSource) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        playerSource = audioContext.createMediaElementSource(audio);
        playerSource.connect(audioContext.destination);
      }
      if (audio.error) loadTrack();
      if (audio.ended) audio.currentTime = 0;
      report("正在加载");
      play.textContent = "暂停";
      await Promise.all([audioContext.resume(), audio.play()]);
      if (id === request) startAnalysis();
    } catch (error) {
      if (id !== request || error.name === "AbortError") return;
      audio.pause();
      report("播放失败，请重试");
      play.textContent = "重试";
    }
  }
  function pausePlayback() {
    request++;
    audio.pause();
    stopAnalysis();
    play.textContent = "播放";
    if (!audio.ended) report("已暂停");
  }
  play.addEventListener("click", () => audio.paused ? startPlayback() : pausePlayback());
  for (const button of tracks) button.addEventListener("click", () => {
    if (button === track) return;
    const playing = !audio.paused;
    pausePlayback();
    lab.clear();
    track = button;
    for (const item of tracks) item.setAttribute("aria-pressed", String(item === track));
    loadTrack();
    if (playing) startPlayback();
  });
  for (const name of ["timeupdate", "loadedmetadata", "durationchange"]) audio.addEventListener(name, updateTime);
  audio.addEventListener("playing", startAnalysis);
  audio.addEventListener("seeked", () => {
    if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) startAnalysis();
  });
  for (const name of ["seeking", "waiting"]) audio.addEventListener(name, () => {
    if (room !== "listen" || audio.paused) return;
    stopAnalysis();
    report("正在缓冲");
  });
  audio.addEventListener("pause", () => {
    if (!audio.paused) return;
    if (audioContext?.state === "running") audioContext.suspend().catch(() => {});
    if (room !== "listen") return;
    stopAnalysis();
    if (!audio.error) play.textContent = audio.ended ? "重播" : "播放";
  });
  audio.addEventListener("ended", () => {
    if (!audio.ended) return;
    stopAnalysis();
    play.textContent = "重播"; report("播放完毕");
  });
  audio.addEventListener("error", () => {
    if (!audio.error) return;
    stopAnalysis();
    play.textContent = "重试"; report("无法读取录音，请重试");
  });
  seek.addEventListener("input", () => {
    if (Number.isFinite(audio.duration)) audio.currentTime = Number(seek.value);
    updateTime();
  });
  function changeRoom(next) {
    if (room === next) return;
    if (room === "listen") pausePlayback();
    if (mode !== "idle") finish();
    room = next;
    const listening = room === "listen";
    document.body.dataset.room = room;
    $("listen").hidden = !listening;
    document.querySelector(".mix-note").hidden = !listening;
    for (const [link, selected] of [[$("listen-link"), listening], [$("practice-link"), !listening]]) {
      if (selected) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (listening) {
      lab.clear(); dots.reset(); showNotice("");
      document.title = "听歌 · Pitchroom 音准练习室";
      if (!audio.hasAttribute("src")) loadTrack();
    } else {
      loadSong(songId);
    }
  }
  window.addEventListener("hashchange", () => {
    if (location.hash !== "#signal-lab") changeRoom(location.hash === "#listen" ? "listen" : "practice");
  });
  window.addEventListener("pagehide", () => { if (room === "listen") pausePlayback(); });
  changeRoom(location.hash === "#listen" ? "listen" : "practice");
})();
