(() => {
  const micButton = document.getElementById("micButton");
  const micIcon = document.getElementById("micIcon");
  const micLabel = document.getElementById("micLabel");
  const meterRing = document.getElementById("meterRing");
  const statusText = document.getElementById("statusText");
  const errorText = document.getElementById("errorText");

  const delaySlider = document.getElementById("delaySlider");
  const feedbackSlider = document.getElementById("feedbackSlider");
  const wetSlider = document.getElementById("wetSlider");
  const volumeSlider = document.getElementById("volumeSlider");
  const aecToggle = document.getElementById("aecToggle");

  const delayValue = document.getElementById("delayValue");
  const feedbackValue = document.getElementById("feedbackValue");
  const wetValue = document.getElementById("wetValue");
  const volumeValue = document.getElementById("volumeValue");

  const presetButtons = document.querySelectorAll(".preset-btn");

  const PRESETS = {
    karaoke: { delay: 0.22, feedback: 0.40, wet: 0.50 },
    bath: { delay: 0.08, feedback: 0.55, wet: 0.65 },
    mountain: { delay: 0.45, feedback: 0.50, wet: 0.60 },
  };

  let audioCtx = null;
  let mediaStream = null;
  let sourceNode = null;
  let delayNode = null;
  let feedbackGain = null;
  let wetGain = null;
  let dryGain = null;
  let masterGain = null;
  let analyser = null;
  let rafId = null;
  let isRunning = false;

  function showError(msg) {
    errorText.textContent = msg;
    errorText.hidden = false;
  }

  function clearError() {
    errorText.textContent = "";
    errorText.hidden = true;
  }

  function updateValueLabels() {
    delayValue.textContent = `${Number(delaySlider.value).toFixed(2)} 秒`;
    feedbackValue.textContent = `${Math.round(Number(feedbackSlider.value) * 100)}%`;
    wetValue.textContent = `${Math.round(Number(wetSlider.value) * 100)}%`;
    volumeValue.textContent = `${Math.round(Number(volumeSlider.value) * 100)}%`;
  }

  function applyAudioParams() {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const delay = Number(delaySlider.value);
    const feedback = Number(feedbackSlider.value);
    const wet = Number(wetSlider.value);
    const volume = Number(volumeSlider.value);

    if (delayNode) delayNode.delayTime.setTargetAtTime(delay, now, 0.02);
    if (feedbackGain) feedbackGain.gain.setTargetAtTime(feedback, now, 0.02);
    if (wetGain) wetGain.gain.setTargetAtTime(wet, now, 0.02);
    if (dryGain) dryGain.gain.setTargetAtTime(1.0, now, 0.02);
    if (masterGain) masterGain.gain.setTargetAtTime(volume, now, 0.02);
  }

  function updateMeter() {
    if (!isRunning || !analyser) return;
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);

    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / data.length);
    const level = Math.min(1, rms * 4.2);
    meterRing.style.setProperty("--level", level.toFixed(3));

    rafId = requestAnimationFrame(updateMeter);
  }

  async function startMic() {
    clearError();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError("このブラウザはマイク入力に対応していません（HTTPS環境でお試しください）。");
      return;
    }

    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!audioCtx) {
        audioCtx = new AudioContextClass({ latencyHint: "interactive" });
      }
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: aecToggle.checked,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      sourceNode = audioCtx.createMediaStreamSource(mediaStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;

      delayNode = audioCtx.createDelay(1.0);
      feedbackGain = audioCtx.createGain();
      wetGain = audioCtx.createGain();
      dryGain = audioCtx.createGain();
      masterGain = audioCtx.createGain();

      const filterNode = audioCtx.createBiquadFilter();
      filterNode.type = "lowpass";
      filterNode.frequency.value = 3400;

      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;

      sourceNode.connect(analyser);
      sourceNode.connect(dryGain);
      dryGain.connect(compressor);

      sourceNode.connect(delayNode);
      delayNode.connect(filterNode);
      filterNode.connect(feedbackGain);
      feedbackGain.connect(delayNode);
      filterNode.connect(wetGain);
      wetGain.connect(compressor);

      compressor.connect(masterGain);
      masterGain.connect(audioCtx.destination);

      applyAudioParams();

      isRunning = true;
      micButton.classList.add("active");
      micButton.setAttribute("aria-pressed", "true");
      micButton.setAttribute("aria-label", "マイクをオフにする");
      meterRing.classList.add("active");
      micIcon.textContent = "🔊";
      micLabel.textContent = "タップして停止";
      statusText.textContent = "エコー再生中… 話しかけてみてください";

      updateMeter();
    } catch (err) {
      stopMic();
      if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
        showError("マイクの使用が許可されませんでした。ブラウザの設定からマイクを許可してください。");
      } else {
        showError(`マイクの起動に失敗しました: ${err.message || err}`);
      }
    }
  }

  function stopMic() {
    isRunning = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());
      mediaStream = null;
    }
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch (_) {}
      sourceNode = null;
    }
    if (delayNode) {
      try { delayNode.disconnect(); } catch (_) {}
      delayNode = null;
    }
    if (feedbackGain) {
      try { feedbackGain.disconnect(); } catch (_) {}
      feedbackGain = null;
    }
    if (wetGain) {
      try { wetGain.disconnect(); } catch (_) {}
      wetGain = null;
    }
    if (dryGain) {
      try { dryGain.disconnect(); } catch (_) {}
      dryGain = null;
    }
    if (masterGain) {
      try { masterGain.disconnect(); } catch (_) {}
      masterGain = null;
    }
    analyser = null;

    meterRing.style.setProperty("--level", "0");
    meterRing.classList.remove("active");
    micButton.classList.remove("active");
    micButton.setAttribute("aria-pressed", "false");
    micButton.setAttribute("aria-label", "マイクをオンにする");
    micIcon.textContent = "🎙️";
    micLabel.textContent = "タップして開始";
    statusText.textContent = "待機中（イヤホン使用推奨）";
  }

  micButton.addEventListener("click", () => {
    if (isRunning) {
      stopMic();
    } else {
      startMic();
    }
  });

  [delaySlider, feedbackSlider, wetSlider, volumeSlider].forEach((slider) => {
    slider.addEventListener("input", () => {
      if (slider !== volumeSlider) {
        presetButtons.forEach((btn) => btn.classList.remove("active"));
      }
      updateValueLabels();
      applyAudioParams();
    });
  });

  presetButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = PRESETS[btn.dataset.preset];
      if (!preset) return;
      presetButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      delaySlider.value = preset.delay;
      feedbackSlider.value = preset.feedback;
      wetSlider.value = preset.wet;
      updateValueLabels();
      applyAudioParams();
    });
  });

  aecToggle.addEventListener("change", async () => {
    if (isRunning) {
      stopMic();
      await startMic();
    }
  });

  updateValueLabels();
})();
