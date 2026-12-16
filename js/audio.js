(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});

  var MAX_MASTER_GAIN = 0.45;
  var audioCtx = null;
  var unlockListenersAttached = false;
  var onUnlockCallbacks = [];
  var currentVolume = 80;
  var currentMuted = false;

  function getAudioContextConstructor() {
    return global.AudioContext || global.webkitAudioContext || null;
  }

  function isSupported() {
    return Boolean(getAudioContextConstructor());
  }

  function ensureContext() {
    if (audioCtx) {
      return audioCtx;
    }
    var Ctor = getAudioContextConstructor();
    if (!Ctor) {
      return null;
    }
    try {
      audioCtx = new Ctor();
      return audioCtx;
    } catch (err) {
      return null;
    }
  }

  function computeGain(volumePercent) {
    var clamped = Math.max(0, Math.min(100, Number(volumePercent) || 0));
    if (clamped === 0) {
      return 0;
    }
    var normalized = clamped / 100;
    return normalized * normalized * MAX_MASTER_GAIN;
  }

  function notifyUnlocked() {
    var callbacks = onUnlockCallbacks.slice();
    for (var i = 0; i < callbacks.length; i++) {
      try {
        callbacks[i]();
      } catch (err) {
        // Ignore listener errors
      }
    }
  }

  function detachUnlockListeners() {
    if (!unlockListenersAttached || !global.document) {
      return;
    }
    global.document.removeEventListener("pointerdown", handleUserGesture, true);
    global.document.removeEventListener("keydown", handleUserGesture, true);
    unlockListenersAttached = false;
  }

  function handleUserGesture() {
    unlock().then(function (unlocked) {
      if (unlocked) {
        detachUnlockListeners();
      }
    });
  }

  function attachAutoUnlock(onUnlock) {
    if (typeof onUnlock === "function") {
      onUnlockCallbacks.push(onUnlock);
    }
    if (unlockListenersAttached || !global.document || !isSupported()) {
      return;
    }
    global.document.addEventListener("pointerdown", handleUserGesture, true);
    global.document.addEventListener("keydown", handleUserGesture, true);
    unlockListenersAttached = true;
  }

  function unlock() {
    if (!isSupported()) {
      return Promise.resolve(false);
    }
    var ctx = ensureContext();
    if (!ctx) {
      return Promise.resolve(false);
    }
    if (ctx.state === "running") {
      detachUnlockListeners();
      notifyUnlocked();
      return Promise.resolve(true);
    }
    try {
      return ctx
        .resume()
        .then(function () {
          var running = ctx.state === "running";
          if (running) {
            detachUnlockListeners();
            notifyUnlocked();
          }
          return running;
        })
        .catch(function () {
          return false;
        });
    } catch (err) {
      return Promise.resolve(false);
    }
  }

  function isBlocked() {
    if (!isSupported()) {
      return false;
    }
    if (!audioCtx) {
      return true;
    }
    return audioCtx.state !== "running";
  }

  function setConfig(options) {
    if (!options || typeof options !== "object") {
      return;
    }
    if (typeof options.volume === "number" && !Number.isNaN(options.volume)) {
      currentVolume = Math.max(0, Math.min(100, options.volume));
    }
    if (typeof options.muted === "boolean") {
      currentMuted = options.muted;
    }
  }

  function scheduleTone(ctx, destination, params) {
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    var startTime = params.startTime;
    var duration = params.duration;
    var attack = params.attack || 0.015;
    var peakGain = Math.max(0.0002, params.gain);

    osc.type = params.type || "sine";
    osc.frequency.setValueAtTime(params.frequency, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(destination);

    osc.onended = function () {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch (err) {
        // Ignore disconnect errors
      }
    };

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  // Sonido A: fin de Enfoque (arpegio ascendente cálido tipo campana suave)
  function synthesizeSoundA(ctx, masterGain) {
    var now = ctx.currentTime + 0.01;
    var notes = [
      { frequency: 523.25, offset: 0.0, duration: 0.52, scale: 0.9 }, // C5
      { frequency: 659.25, offset: 0.14, duration: 0.54, scale: 0.95 }, // E5
      { frequency: 783.99, offset: 0.28, duration: 0.62, scale: 1.0 } // G5
    ];

    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      scheduleTone(ctx, ctx.destination, {
        type: "sine",
        frequency: n.frequency,
        startTime: now + n.offset,
        duration: n.duration,
        attack: 0.015,
        gain: masterGain * n.scale
      });
    }
  }

  // Sonido B: fin de Descanso (doble pulso rítmico más nítido con filtro paso-bajo)
  function synthesizeSoundB(ctx, masterGain) {
    var now = ctx.currentTime + 0.01;
    var filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.connect(ctx.destination);

    var notes = [
      { frequency: 392.0, offset: 0.0, duration: 0.15, scale: 0.9 }, // G4
      { frequency: 587.33, offset: 0.12, duration: 0.22, scale: 1.0 }, // D5
      { frequency: 392.0, offset: 0.36, duration: 0.15, scale: 0.9 }, // G4
      { frequency: 587.33, offset: 0.48, duration: 0.28, scale: 1.0 } // D5
    ];

    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      scheduleTone(ctx, filter, {
        type: "triangle",
        frequency: n.frequency,
        startTime: now + n.offset,
        duration: n.duration,
        attack: 0.012,
        gain: masterGain * n.scale
      });
    }

    global.setTimeout(function () {
      try {
        filter.disconnect();
      } catch (err) {
        // Ignore disconnect errors
      }
    }, 950);
  }

  function playSound(kind, options) {
    var ignoreMute = Boolean(options && options.ignoreMute);
    var effectiveVolume =
      options && typeof options.volume === "number" ? options.volume : currentVolume;

    if (!ignoreMute && currentMuted) {
      return Promise.resolve({ played: false, blocked: false, muted: true });
    }

    var masterGain = computeGain(effectiveVolume);
    if (masterGain <= 0) {
      return Promise.resolve({ played: false, blocked: false, muted: true });
    }

    if (!isSupported()) {
      return Promise.resolve({ played: false, blocked: false, unsupported: true });
    }

    var ctx = ensureContext();
    if (!ctx) {
      return Promise.resolve({ played: false, blocked: true });
    }

    var triggerSynthesis = function () {
      if (ctx.state !== "running") {
        return { played: false, blocked: true };
      }
      try {
        if (kind === "A") {
          synthesizeSoundA(ctx, masterGain);
        } else {
          synthesizeSoundB(ctx, masterGain);
        }
        return { played: true, blocked: false };
      } catch (err) {
        return { played: false, blocked: true };
      }
    };

    if (ctx.state === "running") {
      return Promise.resolve(triggerSynthesis());
    }

    try {
      return ctx
        .resume()
        .then(function () {
          if (ctx.state === "running") {
            detachUnlockListeners();
            notifyUnlocked();
          }
          return triggerSynthesis();
        })
        .catch(function () {
          return { played: false, blocked: true };
        });
    } catch (err) {
      return Promise.resolve({ played: false, blocked: true });
    }
  }

  function playFocusEnd(options) {
    return playSound("A", options);
  }

  function playBreakEnd(options) {
    return playSound("B", options);
  }

  function previewFocusSound() {
    return playSound("A", { ignoreMute: true });
  }

  function previewBreakSound() {
    return playSound("B", { ignoreMute: true });
  }

  App.audio = Object.freeze({
    isSupported: isSupported,
    isBlocked: isBlocked,
    attachAutoUnlock: attachAutoUnlock,
    unlock: unlock,
    setConfig: setConfig,
    playFocusEnd: playFocusEnd,
    playBreakEnd: playBreakEnd,
    previewFocusSound: previewFocusSound,
    previewBreakSound: previewBreakSound
  });
})(window);
