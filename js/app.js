(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});
  var config = App.config;
  var storage = App.storage;
  var stateMod = App.state;
  var timerMod = App.timer;
  var audio = App.audio;
  var schedulerMod = App.scheduler;
  var ui = App.ui;
  var STATUS = config.STATUS;
  var BLOCK_TYPE = config.BLOCK_TYPE;

  function bootstrap() {
    var settings = storage.loadSettings();
    audio.setConfig({ volume: settings.volume, muted: settings.muted });

    var stateMachine = stateMod.createStateMachine(settings);
    var scheduleInfo = null;

    function renderCurrent() {
      ui.render(stateMachine.getSnapshot(), settings, scheduleInfo);
    }

    function clearBlockedAudioIndicators() {
      ui.setAutoplayBannerVisible(false);
      ui.setTitleBellActive(false);
      renderCurrent();
    }

    function handleAudioPlaybackResult(result) {
      if (result && result.blocked && !settings.muted && settings.volume > 0) {
        ui.setAutoplayBannerVisible(true);
        ui.setTitleBellActive(true);
        ui.flashTimerCard();
        renderCurrent();
      }
    }

    function announceTransition(nextState, triggeredBySleep) {
      if (triggeredBySleep) {
        ui.announce("El bloque anterior finalizó mientras el equipo estuvo inactivo.");
        return;
      }
      if (nextState.status === STATUS.FOCUS_RUNNING) {
        ui.announce("Iniciando bloque de enfoque.");
      } else if (nextState.status === STATUS.BREAK_RUNNING) {
        ui.announce(
          nextState.blockType === BLOCK_TYPE.LONG_BREAK
            ? "Iniciando descanso largo."
            : "Iniciando descanso corto."
        );
      } else if (nextState.status === STATUS.WAITING_BREAK) {
        ui.announce(
          nextState.blockType === BLOCK_TYPE.LONG_BREAK
            ? "Enfoque finalizado. Descanso largo listo para iniciar."
            : "Enfoque finalizado. Descanso corto listo para iniciar."
        );
      } else if (nextState.status === STATUS.WAITING_FOCUS) {
        ui.announce("Descanso finalizado. Siguiente bloque de enfoque listo para iniciar.");
      }
    }

    var timer = timerMod.createTimer({
      onTick: function (tickData) {
        stateMachine.syncElapsed(tickData.elapsedMs);
        renderCurrent();
      },
      onComplete: function () {
        var result = stateMachine.completeBlock();
        applyTransitionResult(result, { fromScheduler: false, fromSleep: false });
      },
      onSleepExpired: function () {
        var result = stateMachine.sleepExpireBlock();
        applyTransitionResult(result, { fromScheduler: false, fromSleep: true });
      }
    });

    var scheduler = schedulerMod.createScheduler({
      getSettings: function () {
        return settings;
      },
      canTriggerNow: function () {
        return stateMachine.isIdle();
      },
      onTrigger: function () {
        var result = stateMachine.start();
        applyTransitionResult(result, { fromScheduler: true, fromSleep: false });
        if (!settings.muted && settings.volume > 0 && audio.isBlocked()) {
          ui.setAutoplayBannerVisible(true);
        }
      },
      onScheduleChange: function (nextInfo) {
        scheduleInfo = nextInfo;
        renderCurrent();
      }
    });

    function applyTransitionResult(result, meta) {
      if (!result || !result.changed) {
        renderCurrent();
        return;
      }

      var effects = result.effects;
      var nextState = result.state;
      var fromScheduler = Boolean(meta && meta.fromScheduler);
      var fromSleep = Boolean(meta && meta.fromSleep);

      if (effects.markDailyHandled && !fromScheduler) {
        scheduler.markManualStartToday();
      }

      if (effects.timerAction === "start") {
        timer.start(nextState.blockDurationMs, 0);
      } else if (effects.timerAction === "pause") {
        timer.pause();
      } else if (effects.timerAction === "resume") {
        timer.resume(nextState.elapsedMs, nextState.blockDurationMs);
      } else if (effects.timerAction === "stop") {
        timer.stop();
      }

      if (effects.sound === "A") {
        audio.playFocusEnd().then(handleAudioPlaybackResult);
      } else if (effects.sound === "B") {
        audio.playBreakEnd().then(handleAudioPlaybackResult);
      }

      announceTransition(nextState, fromSleep);
      renderCurrent();
    }

    function handlePrimaryAction() {
      ui.setTitleBellActive(false);
      audio.unlock();

      var current = stateMachine.getSnapshot();
      var result;

      if (
        current.status === STATUS.IDLE ||
        current.status === STATUS.WAITING_BREAK ||
        current.status === STATUS.WAITING_FOCUS
      ) {
        result = stateMachine.start();
      } else if (current.status === STATUS.FOCUS_RUNNING || current.status === STATUS.BREAK_RUNNING) {
        var exactElapsed = timer.pause();
        result = stateMachine.pause(exactElapsed);
      } else if (current.status === STATUS.FOCUS_PAUSED || current.status === STATUS.BREAK_PAUSED) {
        result = stateMachine.resume();
      }

      applyTransitionResult(result, { fromScheduler: false, fromSleep: false });
    }

    function handleResetBlock() {
      ui.setTitleBellActive(false);
      var result = stateMachine.resetBlock();
      applyTransitionResult(result, { fromScheduler: false, fromSleep: false });
    }

    function handleSkipBlock() {
      ui.setTitleBellActive(false);
      var result = stateMachine.skipBlock();
      applyTransitionResult(result, { fromScheduler: false, fromSleep: false });
    }

    function handleResetCycle() {
      ui.setTitleBellActive(false);
      var result = stateMachine.resetCycle();
      applyTransitionResult(result, { fromScheduler: false, fromSleep: false });
    }

    function handleToggleMute() {
      ui.setTitleBellActive(false);
      settings = storage.saveSettings(
        Object.assign({}, settings, { muted: !settings.muted })
      );
      audio.setConfig({ volume: settings.volume, muted: settings.muted });
      if (settings.muted) {
        ui.setAutoplayBannerVisible(false);
      }
      renderCurrent();
    }

    function handleSettingChange(key, value) {
      var prevAutoStartTime = settings.autoStartTime;
      var updated = Object.assign({}, settings);
      updated[key] = value;
      settings = storage.saveSettings(updated);

      stateMachine.updateSettings(settings);
      audio.setConfig({ volume: settings.volume, muted: settings.muted });

      if (key === "autoStartTime" && settings.autoStartTime !== prevAutoStartTime) {
        scheduler.handleAutoStartTimeChanged(settings.autoStartTime);
      }

      renderCurrent();
    }

    function handleRestoreDefaults() {
      var prevAutoStartTime = settings.autoStartTime;
      settings = storage.resetSettings();
      stateMachine.updateSettings(settings);
      audio.setConfig({ volume: settings.volume, muted: settings.muted });
      ui.syncSettingsForm(settings);

      if (settings.autoStartTime !== prevAutoStartTime) {
        scheduler.handleAutoStartTimeChanged(settings.autoStartTime);
      }

      renderCurrent();
    }

    audio.attachAutoUnlock(clearBlockedAudioIndicators);

    ui.init({
      onPrimaryAction: handlePrimaryAction,
      onResetBlock: handleResetBlock,
      onSkipBlock: handleSkipBlock,
      onResetCycle: handleResetCycle,
      onToggleMute: handleToggleMute,
      onOpenSettings: function () {
        ui.openSettings(settings);
      },
      onEnableAudio: function () {
        audio.unlock().then(function (unlocked) {
          if (unlocked) {
            clearBlockedAudioIndicators();
          }
        });
      },
      onDismissSleep: function () {
        stateMachine.dismissSleepNotice();
        renderCurrent();
      },
      onSettingChange: handleSettingChange,
      onTestSoundA: function () {
        audio.previewFocusSound();
      },
      onTestSoundB: function () {
        audio.previewBreakSound();
      },
      onRestoreDefaults: handleRestoreDefaults
    });

    ui.syncSettingsForm(settings);
    scheduleInfo = scheduler.getScheduleInfo();
    renderCurrent();

    // Start daily scheduler (may auto-start Focus Block 1 immediately if opening after autoStartTime)
    scheduler.start();

    App.main = Object.freeze({
      getSettings: function () {
        return Object.assign({}, settings);
      },
      getState: function () {
        return stateMachine.getSnapshot();
      },
      getScheduleInfo: function () {
        return scheduler.getScheduleInfo();
      }
    });
  }

  if (global.document && global.document.readyState === "loading") {
    global.document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})(window);
