(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});
  var config = App.config;
  var STATUS = config.STATUS;
  var BLOCK_TYPE = config.BLOCK_TYPE;
  var DISPLAY_MODE = config.DISPLAY_MODE;

  var RING_RADIUS = 118;
  var RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

  var els = null;
  var handlers = {};
  var drawerOpen = false;
  var saveStatusTimerId = null;
  var flashTimerId = null;
  var titleBellActive = false;

  // Differential render cache to avoid redundant DOM writes
  var cache = {
    theme: null,
    paused: null,
    clockText: null,
    ringOffset: null,
    phaseLabel: null,
    subtitle: null,
    primaryLabel: null,
    dotsKey: null,
    title: null,
    secondaryVisible: null,
    resetBlockVisible: null,
    muted: null
  };

  function queryElements() {
    var doc = global.document;
    return {
      body: doc.body,
      timerCard: doc.getElementById("timer-card"),
      btnMute: doc.getElementById("btn-mute"),
      iconSoundOn: doc.getElementById("icon-sound-on"),
      iconSoundOff: doc.getElementById("icon-sound-off"),
      muteLabel: doc.getElementById("mute-label"),
      btnSettings: doc.getElementById("btn-settings"),

      bannerAutoplay: doc.getElementById("banner-autoplay"),
      btnEnableAudio: doc.getElementById("btn-enable-audio"),
      btnDismissAutoplay: doc.getElementById("btn-dismiss-autoplay"),
      bannerSleep: doc.getElementById("banner-sleep"),
      sleepBannerText: doc.getElementById("sleep-banner-text"),
      btnDismissSleep: doc.getElementById("btn-dismiss-sleep"),

      phaseLabel: doc.getElementById("phase-label"),
      cycleDots: doc.getElementById("cycle-dots"),
      progressRing: doc.getElementById("progress-ring"),
      timerDisplay: doc.getElementById("timer-display"),
      statusSubtitle: doc.getElementById("status-subtitle"),
      srAnnouncer: doc.getElementById("sr-announcer"),

      btnPrimary: doc.getElementById("btn-primary"),
      controlsSecondary: doc.getElementById("controls-secondary"),
      btnResetBlock: doc.getElementById("btn-reset-block"),
      btnSkip: doc.getElementById("btn-skip"),
      btnResetCycle: doc.getElementById("btn-reset-cycle"),

      settingsBackdrop: doc.getElementById("settings-backdrop"),
      settingsDrawer: doc.getElementById("settings-drawer"),
      btnCloseSettings: doc.getElementById("btn-close-settings"),
      settingsForm: doc.getElementById("settings-form"),

      inputFocusMinutes: doc.getElementById("input-focus-minutes"),
      errorFocusMinutes: doc.getElementById("error-focus-minutes"),
      inputShortBreak: doc.getElementById("input-short-break"),
      errorShortBreak: doc.getElementById("error-short-break"),
      inputLongBreak: doc.getElementById("input-long-break"),
      errorLongBreak: doc.getElementById("error-long-break"),
      inputLongBreakInterval: doc.getElementById("input-long-break-interval"),
      errorLongBreakInterval: doc.getElementById("error-long-break-interval"),

      modeCountdown: doc.getElementById("mode-countdown"),
      modeCountup: doc.getElementById("mode-countup"),
      inputAutoStartTime: doc.getElementById("input-auto-start-time"),
      errorAutoStartTime: doc.getElementById("error-auto-start-time"),

      toggleAutoBreak: doc.getElementById("toggle-auto-break"),
      toggleAutoFocus: doc.getElementById("toggle-auto-focus"),

      inputVolume: doc.getElementById("input-volume"),
      volumeValue: doc.getElementById("volume-value"),
      btnTestSoundA: doc.getElementById("btn-test-sound-a"),
      btnTestSoundB: doc.getElementById("btn-test-sound-b"),

      saveStatus: doc.getElementById("save-status"),
      btnRestoreDefaults: doc.getElementById("btn-restore-defaults")
    };
  }

  function getFieldBinding(key) {
    if (!els) {
      return null;
    }
    var map = {
      focusMinutes: { input: els.inputFocusMinutes, error: els.errorFocusMinutes },
      shortBreakMinutes: { input: els.inputShortBreak, error: els.errorShortBreak },
      longBreakMinutes: { input: els.inputLongBreak, error: els.errorLongBreak },
      longBreakInterval: { input: els.inputLongBreakInterval, error: els.errorLongBreakInterval },
      autoStartTime: { input: els.inputAutoStartTime, error: els.errorAutoStartTime }
    };
    return map[key] || null;
  }

  function setFieldError(key, message) {
    var binding = getFieldBinding(key);
    if (!binding) {
      return;
    }
    if (message) {
      binding.input.classList.add("is-invalid");
      binding.input.setAttribute("aria-invalid", "true");
      binding.error.textContent = message;
    } else {
      binding.input.classList.remove("is-invalid");
      binding.input.removeAttribute("aria-invalid");
      binding.error.textContent = "";
    }
  }

  function clearAllFieldErrors() {
    var keys = [
      "focusMinutes",
      "shortBreakMinutes",
      "longBreakMinutes",
      "longBreakInterval",
      "autoStartTime"
    ];
    for (var i = 0; i < keys.length; i++) {
      setFieldError(keys[i], "");
    }
  }

  function showSaveFeedback(text) {
    if (!els || !els.saveStatus) {
      return;
    }
    els.saveStatus.textContent = text || "Guardado";
    if (saveStatusTimerId !== null) {
      global.clearTimeout(saveStatusTimerId);
    }
    saveStatusTimerId = global.setTimeout(function () {
      saveStatusTimerId = null;
      if (els && els.saveStatus) {
        els.saveStatus.textContent = "Cambios guardados automáticamente";
      }
    }, 1800);
  }

  function computeDisplayTime(stateSnapshot, displayMode) {
    var durationMs = Math.max(0, Number(stateSnapshot.blockDurationMs) || 0);
    var elapsedMs = Math.max(0, Math.min(durationMs, Number(stateSnapshot.elapsedMs) || 0));
    var seconds;

    if (displayMode === DISPLAY_MODE.COUNTUP) {
      seconds = Math.floor(elapsedMs / 1000);
    } else {
      seconds = Math.ceil(Math.max(0, durationMs - elapsedMs) / 1000);
    }

    return {
      seconds: seconds,
      formatted: config.formatSeconds(seconds),
      progress: durationMs > 0 ? elapsedMs / durationMs : 0
    };
  }

  function getBreakLabel(blockType) {
    return blockType === BLOCK_TYPE.LONG_BREAK ? "Descanso largo" : "Descanso corto";
  }

  function formatDocumentTitle(stateSnapshot, formattedTime) {
    var prefix = titleBellActive ? "🔔 " : "";
    var status = stateSnapshot.status;

    if (status === STATUS.IDLE) {
      return "Pomodoro";
    }
    if (status === STATUS.FOCUS_RUNNING) {
      return prefix + formattedTime + " · Enfoque";
    }
    if (status === STATUS.BREAK_RUNNING) {
      return prefix + formattedTime + " · " + getBreakLabel(stateSnapshot.blockType);
    }
    if (status === STATUS.FOCUS_PAUSED) {
      return prefix + "⏸ " + formattedTime + " · Enfoque";
    }
    if (status === STATUS.BREAK_PAUSED) {
      return prefix + "⏸ " + formattedTime + " · " + getBreakLabel(stateSnapshot.blockType);
    }
    if (status === STATUS.WAITING_BREAK) {
      return prefix + "Listo · " + getBreakLabel(stateSnapshot.blockType);
    }
    if (status === STATUS.WAITING_FOCUS) {
      return prefix + "Listo · Enfoque";
    }
    return "Pomodoro";
  }

  function resolveVisualTheme(stateSnapshot) {
    if (stateSnapshot.status === STATUS.IDLE) {
      return "idle";
    }
    if (stateSnapshot.blockType === BLOCK_TYPE.LONG_BREAK) {
      return "long-break";
    }
    if (stateSnapshot.blockType === BLOCK_TYPE.SHORT_BREAK) {
      return "short-break";
    }
    return "focus";
  }

  function isPausedOrWaiting(status) {
    return (
      status === STATUS.FOCUS_PAUSED ||
      status === STATUS.BREAK_PAUSED ||
      status === STATUS.WAITING_BREAK ||
      status === STATUS.WAITING_FOCUS
    );
  }

  function resolvePhaseLabel(stateSnapshot) {
    if (stateSnapshot.blockType === BLOCK_TYPE.FOCUS) {
      return (
        "Enfoque · Bloque " +
        stateSnapshot.currentFocusBlockNumber +
        " de " +
        stateSnapshot.longBreakInterval
      );
    }
    return getBreakLabel(stateSnapshot.blockType);
  }

  function resolveSubtitle(stateSnapshot, scheduleInfo) {
    var status = stateSnapshot.status;
    if (status === STATUS.IDLE) {
      var timeStr = scheduleInfo ? scheduleInfo.autoStartTime : "07:30";
      if (scheduleInfo && scheduleInfo.pendingToday) {
        return "Inicio automático a las " + timeStr;
      }
      return "Próximo inicio automático mañana a las " + timeStr;
    }
    if (status === STATUS.FOCUS_PAUSED || status === STATUS.BREAK_PAUSED) {
      return "En pausa";
    }
    if (status === STATUS.WAITING_BREAK) {
      return getBreakLabel(stateSnapshot.blockType) + " listo para iniciar";
    }
    if (status === STATUS.WAITING_FOCUS) {
      return "Siguiente bloque de enfoque listo";
    }
    return "";
  }

  function resolvePrimaryButtonLabel(status) {
    if (status === STATUS.IDLE) {
      return "Iniciar";
    }
    if (status === STATUS.FOCUS_RUNNING || status === STATUS.BREAK_RUNNING) {
      return "Pausar";
    }
    if (status === STATUS.FOCUS_PAUSED || status === STATUS.BREAK_PAUSED) {
      return "Reanudar";
    }
    if (status === STATUS.WAITING_BREAK) {
      return "Iniciar descanso";
    }
    if (status === STATUS.WAITING_FOCUS) {
      return "Iniciar enfoque";
    }
    return "Iniciar";
  }

  function renderCycleDots(stateSnapshot) {
    var total = Math.max(1, stateSnapshot.longBreakInterval || 1);
    var completed = Math.max(0, stateSnapshot.completedFocusCount || 0);
    var inFocus = stateSnapshot.blockType === BLOCK_TYPE.FOCUS && stateSnapshot.status !== STATUS.IDLE;
    var dotsKey = total + ":" + completed + ":" + (inFocus ? "1" : "0");

    if (cache.dotsKey === dotsKey) {
      return;
    }
    cache.dotsKey = dotsKey;

    var doc = global.document;
    var frag = doc.createDocumentFragment();
    for (var i = 0; i < total; i++) {
      var dot = doc.createElement("span");
      dot.className = "cycle-dot";
      if (i < completed) {
        dot.classList.add("is-done");
      } else if (inFocus && i === completed) {
        dot.classList.add("is-current");
      }
      frag.appendChild(dot);
    }
    els.cycleDots.textContent = "";
    els.cycleDots.appendChild(frag);
  }

  function render(stateSnapshot, settings, scheduleInfo) {
    if (!els) {
      return;
    }

    var safeSettings = settings || config.cloneDefaults();
    var display = computeDisplayTime(stateSnapshot, safeSettings.displayMode);

    var theme = resolveVisualTheme(stateSnapshot);
    if (cache.theme !== theme) {
      cache.theme = theme;
      els.body.setAttribute("data-theme", theme);
    }

    var pausedStr = isPausedOrWaiting(stateSnapshot.status) ? "true" : "false";
    if (cache.paused !== pausedStr) {
      cache.paused = pausedStr;
      els.body.setAttribute("data-paused", pausedStr);
    }

    if (cache.clockText !== display.formatted) {
      cache.clockText = display.formatted;
      els.timerDisplay.textContent = display.formatted;
    }

    var offsetNum =
      safeSettings.displayMode === DISPLAY_MODE.COUNTUP
        ? RING_CIRCUMFERENCE * (1 - display.progress)
        : RING_CIRCUMFERENCE * display.progress;
    var offsetStr = offsetNum.toFixed(2);
    if (cache.ringOffset !== offsetStr) {
      cache.ringOffset = offsetStr;
      els.progressRing.style.strokeDashoffset = offsetStr;
    }

    var phaseLabel = resolvePhaseLabel(stateSnapshot);
    if (cache.phaseLabel !== phaseLabel) {
      cache.phaseLabel = phaseLabel;
      els.phaseLabel.textContent = phaseLabel;
    }

    renderCycleDots(stateSnapshot);

    var subtitle = resolveSubtitle(stateSnapshot, scheduleInfo);
    if (cache.subtitle !== subtitle) {
      cache.subtitle = subtitle;
      els.statusSubtitle.textContent = subtitle;
    }

    var primaryLabel = resolvePrimaryButtonLabel(stateSnapshot.status);
    if (cache.primaryLabel !== primaryLabel) {
      cache.primaryLabel = primaryLabel;
      els.btnPrimary.textContent = primaryLabel;
    }

    var secondaryVisible = stateSnapshot.status !== STATUS.IDLE;
    if (cache.secondaryVisible !== secondaryVisible) {
      cache.secondaryVisible = secondaryVisible;
      els.controlsSecondary.hidden = !secondaryVisible;
    }

    var resetBlockVisible =
      stateSnapshot.status === STATUS.FOCUS_RUNNING ||
      stateSnapshot.status === STATUS.FOCUS_PAUSED ||
      stateSnapshot.status === STATUS.BREAK_RUNNING ||
      stateSnapshot.status === STATUS.BREAK_PAUSED;
    if (cache.resetBlockVisible !== resetBlockVisible) {
      cache.resetBlockVisible = resetBlockVisible;
      els.btnResetBlock.hidden = !resetBlockVisible;
    }

    if (cache.muted !== safeSettings.muted) {
      cache.muted = safeSettings.muted;
      els.btnMute.setAttribute("aria-pressed", safeSettings.muted ? "true" : "false");
      els.btnMute.setAttribute(
        "aria-label",
        safeSettings.muted ? "Activar alertas sonoras" : "Silenciar alertas sonoras"
      );
      els.iconSoundOn.hidden = safeSettings.muted;
      els.iconSoundOff.hidden = !safeSettings.muted;
      els.muteLabel.textContent = safeSettings.muted ? "Silenciado" : "Sonido";
    }

    setSleepBannerVisible(Boolean(stateSnapshot.sleepNotice));

    var nextTitle = formatDocumentTitle(stateSnapshot, display.formatted);
    if (cache.title !== nextTitle) {
      cache.title = nextTitle;
      global.document.title = nextTitle;
    }
  }

  function syncSettingsForm(settings) {
    if (!els) {
      return;
    }
    var safe = settings || config.cloneDefaults();
    clearAllFieldErrors();

    els.inputFocusMinutes.value = String(safe.focusMinutes);
    els.inputShortBreak.value = String(safe.shortBreakMinutes);
    els.inputLongBreak.value = String(safe.longBreakMinutes);
    els.inputLongBreakInterval.value = String(safe.longBreakInterval);
    els.inputAutoStartTime.value = safe.autoStartTime;

    els.modeCountdown.checked = safe.displayMode === DISPLAY_MODE.COUNTDOWN;
    els.modeCountup.checked = safe.displayMode === DISPLAY_MODE.COUNTUP;

    els.toggleAutoBreak.checked = Boolean(safe.autoStartBreak);
    els.toggleAutoFocus.checked = Boolean(safe.autoStartFocus);

    els.inputVolume.value = String(safe.volume);
    els.volumeValue.textContent = safe.volume + "%";
  }

  function setAutoplayBannerVisible(visible) {
    if (!els) {
      return;
    }
    els.bannerAutoplay.hidden = !visible;
  }

  function setSleepBannerVisible(visible) {
    if (!els) {
      return;
    }
    els.bannerSleep.hidden = !visible;
  }

  function setTitleBellActive(active) {
    titleBellActive = Boolean(active);
    cache.title = null;
  }

  function flashTimerCard() {
    if (!els || !els.timerCard) {
      return;
    }
    els.timerCard.classList.add("is-flashing");
    if (flashTimerId !== null) {
      global.clearTimeout(flashTimerId);
    }
    flashTimerId = global.setTimeout(function () {
      flashTimerId = null;
      if (els && els.timerCard) {
        els.timerCard.classList.remove("is-flashing");
      }
    }, 1200);
  }

  function announce(message) {
    if (!els || !els.srAnnouncer) {
      return;
    }
    els.srAnnouncer.textContent = "";
    global.setTimeout(function () {
      if (els && els.srAnnouncer) {
        els.srAnnouncer.textContent = message;
      }
    }, 30);
  }

  function openSettings(currentSettings) {
    if (!els || drawerOpen) {
      return;
    }
    if (currentSettings) {
      syncSettingsForm(currentSettings);
    }
    drawerOpen = true;
    els.settingsBackdrop.hidden = false;
    els.settingsDrawer.hidden = false;
    els.btnSettings.setAttribute("aria-expanded", "true");
    els.btnCloseSettings.focus();
  }

  function closeSettings() {
    if (!els || !drawerOpen) {
      return;
    }
    drawerOpen = false;
    els.settingsBackdrop.hidden = true;
    els.settingsDrawer.hidden = true;
    els.btnSettings.setAttribute("aria-expanded", "false");
    els.btnSettings.focus();
  }

  function handleNumericOrTimeField(key, inputEl) {
    var check = config.validateSettingField(key, inputEl.value);
    if (!check.valid) {
      setFieldError(key, check.error);
      return;
    }
    setFieldError(key, "");
    if (typeof handlers.onSettingChange === "function") {
      handlers.onSettingChange(key, check.value);
    }
    showSaveFeedback("Guardado automáticamente");
  }

  function bindEvents() {
    els.btnPrimary.addEventListener("click", function () {
      if (typeof handlers.onPrimaryAction === "function") {
        handlers.onPrimaryAction();
      }
    });

    els.btnResetBlock.addEventListener("click", function () {
      if (typeof handlers.onResetBlock === "function") {
        handlers.onResetBlock();
      }
    });

    els.btnSkip.addEventListener("click", function () {
      if (typeof handlers.onSkipBlock === "function") {
        handlers.onSkipBlock();
      }
    });

    els.btnResetCycle.addEventListener("click", function () {
      if (typeof handlers.onResetCycle === "function") {
        handlers.onResetCycle();
      }
    });

    els.btnMute.addEventListener("click", function () {
      if (typeof handlers.onToggleMute === "function") {
        handlers.onToggleMute();
      }
    });

    els.btnSettings.addEventListener("click", function () {
      if (drawerOpen) {
        closeSettings();
      } else if (typeof handlers.onOpenSettings === "function") {
        handlers.onOpenSettings();
      } else {
        openSettings();
      }
    });

    els.btnCloseSettings.addEventListener("click", closeSettings);
    els.settingsBackdrop.addEventListener("click", closeSettings);

    global.document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && drawerOpen) {
        event.preventDefault();
        closeSettings();
      }
    });

    els.btnEnableAudio.addEventListener("click", function () {
      if (typeof handlers.onEnableAudio === "function") {
        handlers.onEnableAudio();
      }
    });

    els.btnDismissAutoplay.addEventListener("click", function () {
      setAutoplayBannerVisible(false);
    });

    els.btnDismissSleep.addEventListener("click", function () {
      setSleepBannerVisible(false);
      if (typeof handlers.onDismissSleep === "function") {
        handlers.onDismissSleep();
      }
    });

    els.settingsForm.addEventListener("submit", function (event) {
      event.preventDefault();
    });

    var validatedFields = [
      { key: "focusMinutes", el: els.inputFocusMinutes },
      { key: "shortBreakMinutes", el: els.inputShortBreak },
      { key: "longBreakMinutes", el: els.inputLongBreak },
      { key: "longBreakInterval", el: els.inputLongBreakInterval },
      { key: "autoStartTime", el: els.inputAutoStartTime }
    ];

    validatedFields.forEach(function (item) {
      item.el.addEventListener("input", function () {
        handleNumericOrTimeField(item.key, item.el);
      });
      item.el.addEventListener("change", function () {
        handleNumericOrTimeField(item.key, item.el);
      });
    });

    function handleDisplayModeChange(event) {
      if (!event.target.checked) {
        return;
      }
      var check = config.validateSettingField("displayMode", event.target.value);
      if (check.valid && typeof handlers.onSettingChange === "function") {
        handlers.onSettingChange("displayMode", check.value);
        showSaveFeedback("Guardado automáticamente");
      }
    }

    els.modeCountdown.addEventListener("change", handleDisplayModeChange);
    els.modeCountup.addEventListener("change", handleDisplayModeChange);

    els.toggleAutoBreak.addEventListener("change", function () {
      if (typeof handlers.onSettingChange === "function") {
        handlers.onSettingChange("autoStartBreak", Boolean(els.toggleAutoBreak.checked));
        showSaveFeedback("Guardado automáticamente");
      }
    });

    els.toggleAutoFocus.addEventListener("change", function () {
      if (typeof handlers.onSettingChange === "function") {
        handlers.onSettingChange("autoStartFocus", Boolean(els.toggleAutoFocus.checked));
        showSaveFeedback("Guardado automáticamente");
      }
    });

    els.inputVolume.addEventListener("input", function () {
      var check = config.validateSettingField("volume", els.inputVolume.value);
      if (check.valid) {
        els.volumeValue.textContent = check.value + "%";
        if (typeof handlers.onSettingChange === "function") {
          handlers.onSettingChange("volume", check.value);
        }
      }
    });

    els.inputVolume.addEventListener("change", function () {
      showSaveFeedback("Guardado automáticamente");
    });

    els.btnTestSoundA.addEventListener("click", function () {
      if (typeof handlers.onTestSoundA === "function") {
        handlers.onTestSoundA();
      }
    });

    els.btnTestSoundB.addEventListener("click", function () {
      if (typeof handlers.onTestSoundB === "function") {
        handlers.onTestSoundB();
      }
    });

    els.btnRestoreDefaults.addEventListener("click", function () {
      if (typeof handlers.onRestoreDefaults === "function") {
        handlers.onRestoreDefaults();
        showSaveFeedback("Valores predeterminados restaurados");
      }
    });
  }

  function init(eventHandlers) {
    handlers = eventHandlers || {};
    els = queryElements();
    if (els.progressRing) {
      els.progressRing.style.strokeDasharray = RING_CIRCUMFERENCE.toFixed(2);
    }
    bindEvents();
  }

  App.ui = Object.freeze({
    init: init,
    render: render,
    syncSettingsForm: syncSettingsForm,
    openSettings: openSettings,
    closeSettings: closeSettings,
    setAutoplayBannerVisible: setAutoplayBannerVisible,
    setSleepBannerVisible: setSleepBannerVisible,
    setTitleBellActive: setTitleBellActive,
    flashTimerCard: flashTimerCard,
    announce: announce,
    formatDocumentTitle: formatDocumentTitle,
    computeDisplayTime: computeDisplayTime
  });
})(window);
