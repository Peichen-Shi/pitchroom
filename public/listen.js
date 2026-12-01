"use strict";

(() => {
  const audio = $("track-audio"), play = $("track-play"), seek = $("track-seek");
  const tracks = [...document.querySelectorAll("[data-track]")];
  let track = tracks[0], room, audioContext, playerSource, analysisFeed;
  let animation, bins, lastFrame, request = 0;
  const localCopies = new Map();
  let pendingSeek = null;
  const title = () => "《" + track.querySelector("b").textContent + "》";
  const report = message => { $("track-state").textContent = message + title(); };

  function updateTime() {
    const known = Number.isFinite(audio.duration) && audio.duration > 0;
    seek.disabled = !known;
    seek.max = known ? audio.duration : 0;
    const position = pendingSeek?.time ?? audio.currentTime;
    seek.value = position;
    seek.setAttribute("aria-valuetext", clockLabel(position));
    $("track-time").textContent = clockLabel(position);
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
    cancelSeek();
    const id = track.dataset.track;
    audio.preload = "metadata";
    audio.src = localCopies.get(id) || window.PITCHROOM_TRACKS?.[id] || "audio/tracks/" + id + ".mp3";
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
  function cancelSeek() {
    pendingSeek?.controller.abort();
    pendingSeek = null;
  }
  async function seekTo(time) {
    if (!Number.isFinite(audio.duration)) return;
    if (pendingSeek) {
      pendingSeek.time = time;
      updateTime();
      return;
    }
    if (audio.src.startsWith("blob:") || audio.src.startsWith("data:")) {
      audio.currentTime = time;
      updateTime();
      return;
    }
    // Some CDN edges stream a full 200 response to media range requests.
    // Keep streaming for ordinary playback. On first seek, cache one complete
    // copy so all subsequent seeks work independently of HTTP range support.
    const job = {time, controller: new AbortController()};
    pendingSeek = job;
    updateTime();
    report("正在载入所选位置");
    try {
      const download = new URL(audio.src);
      // Use a separate cache entry from the media request, which can stay open
      // while the browser buffers a long track at playback speed.
      download.searchParams.set("complete", "1");
      const response = await fetch(download, {signal: job.controller.signal});
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      if (pendingSeek !== job) return;
      const resume = !audio.paused;
      stopAnalysis();
      const url = URL.createObjectURL(blob);
      localCopies.set(track.dataset.track, url);
      audio.src = url;
      audio.load();
      audio.currentTime = job.time;
      pendingSeek = null;
      if (resume) startPlayback();
      else report("已定位");
    } catch {
      if (pendingSeek !== job) return;
      pendingSeek = null;
      updateTime();
      report("定位失败，可再次拖动");
    }
  }
  seek.addEventListener("input", () => seekTo(Number(seek.value)));
  function changeRoom(next) {
    if (room === next) return;
    if (room === "listen") { cancelSeek(); pausePlayback(); updateTime(); }
    if (room === "game") voiceGame.leave();
    if (mode !== "idle") finish();
    room = next;
    const listening = room === "listen", gaming = room === "game";
    document.body.dataset.room = room;
    $("listen").hidden = !listening;
    $("game").hidden = !gaming;
    document.querySelector(".mix-note").hidden = !listening;
    for (const [link, selected] of [[$("listen-link"), listening], [$("game-link"), gaming], [$("practice-link"), room === "practice"]]) {
      if (selected) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (listening) {
      lab.clear(); dots.reset(); showNotice("");
      document.title = "听歌 · Pitchroom 音准练习室";
      if (!audio.hasAttribute("src")) loadTrack();
    } else if (gaming) {
      showNotice("");
      document.title = "回声跃岛 · Pitchroom";
      voiceGame.enter();
    } else {
      loadSong(songId);
    }
  }
  function roomFromHash() {
    if (location.hash === "#listen") return "listen";
    if (location.hash === "#game") return "game";
    return "practice";
  }
  window.addEventListener("hashchange", () => {
    if (location.hash !== "#signal-lab") changeRoom(roomFromHash());
  });
  window.addEventListener("pagehide", () => { if (room === "listen") pausePlayback(); });
  changeRoom(roomFromHash());
})();
