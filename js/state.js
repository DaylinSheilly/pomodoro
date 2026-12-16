(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});
  var config = App.config;
  var STATUS = config.STATUS;
  var BLOCK_TYPE = config.BLOCK_TYPE;

  function createStateMachine(initialSettings) {
    var settings = config.sanitizeSettings(initialSettings);

    var state = {
      status: STATUS.IDLE,
      blockType: BLOCK_TYPE.FOCUS,
      completedFocusCount: 0,
      blockDurationMs: config.getBlockDurationMs(BLOCK_TYPE.FOCUS, settings),
      elapsedMs: 0,
      sleepNotice: false
    };

    function getSnapshot() {
      var safeFocusIndex = Math.min(state.completedFocusCount + 1, settings.longBreakInterval);
      return {
        status: state.status,
        blockType: state.blockType,
        completedFocusCount: state.completedFocusCount,
        currentFocusBlockNumber: safeFocusIndex,
        longBreakInterval: settings.longBreakInterval,
        blockDurationMs: state.blockDurationMs,
        elapsedMs: state.elapsedMs,
        sleepNotice: state.sleepNotice
      };
    }

    function makeResult(changed, effects) {
      return {
        changed: changed,
        state: getSnapshot(),
        effects: Object.assign(
          {
            sound: null,
            timerAction: null,
            markDailyHandled: false
          },
          effects || {}
        )
      };
    }

    function advanceSequence(options) {
      var playSound = Boolean(options && options.playSound);
      var forceWait = Boolean(options && options.forceWait);
      var soundToPlay = null;

      if (state.blockType === BLOCK_TYPE.FOCUS) {
        if (playSound) {
          soundToPlay = "A";
        }
        state.completedFocusCount += 1;
        var isLongBreak = state.completedFocusCount >= settings.longBreakInterval;
        state.blockType = isLongBreak ? BLOCK_TYPE.LONG_BREAK : BLOCK_TYPE.SHORT_BREAK;
        state.blockDurationMs = config.getBlockDurationMs(state.blockType, settings);
        state.elapsedMs = 0;

        if (!forceWait && settings.autoStartBreak) {
          state.status = STATUS.BREAK_RUNNING;
          state.sleepNotice = false;
          return makeResult(true, { sound: soundToPlay, timerAction: "start" });
        }

        state.status = STATUS.WAITING_BREAK;
        state.sleepNotice = forceWait;
        return makeResult(true, { sound: soundToPlay, timerAction: "stop" });
      }

      // Leaving SHORT_BREAK or LONG_BREAK -> FOCUS
      if (playSound) {
        soundToPlay = "B";
      }
      if (state.blockType === BLOCK_TYPE.LONG_BREAK) {
        state.completedFocusCount = 0;
      }
      state.blockType = BLOCK_TYPE.FOCUS;
      state.blockDurationMs = config.getBlockDurationMs(BLOCK_TYPE.FOCUS, settings);
      state.elapsedMs = 0;

      if (!forceWait && settings.autoStartFocus) {
        state.status = STATUS.FOCUS_RUNNING;
        state.sleepNotice = false;
        return makeResult(true, { sound: soundToPlay, timerAction: "start" });
      }

      state.status = STATUS.WAITING_FOCUS;
      state.sleepNotice = forceWait;
      return makeResult(true, { sound: soundToPlay, timerAction: "stop" });
    }

    function start() {
      if (state.status === STATUS.IDLE) {
        state.blockType = BLOCK_TYPE.FOCUS;
        state.blockDurationMs = config.getBlockDurationMs(BLOCK_TYPE.FOCUS, settings);
        state.elapsedMs = 0;
        state.sleepNotice = false;
        state.status = STATUS.FOCUS_RUNNING;
        return makeResult(true, { timerAction: "start", markDailyHandled: true });
      }

      if (state.status === STATUS.WAITING_BREAK) {
        state.blockDurationMs = config.getBlockDurationMs(state.blockType, settings);
        state.elapsedMs = 0;
        state.sleepNotice = false;
        state.status = STATUS.BREAK_RUNNING;
        return makeResult(true, { timerAction: "start" });
      }

      if (state.status === STATUS.WAITING_FOCUS) {
        state.blockType = BLOCK_TYPE.FOCUS;
        state.blockDurationMs = config.getBlockDurationMs(BLOCK_TYPE.FOCUS, settings);
        state.elapsedMs = 0;
        state.sleepNotice = false;
        state.status = STATUS.FOCUS_RUNNING;
        return makeResult(true, { timerAction: "start" });
      }

      return makeResult(false);
    }

    function pause(currentElapsedMs) {
      if (state.status !== STATUS.FOCUS_RUNNING && state.status !== STATUS.BREAK_RUNNING) {
        return makeResult(false);
      }
      if (typeof currentElapsedMs === "number" && !Number.isNaN(currentElapsedMs)) {
        state.elapsedMs = Math.max(0, Math.min(state.blockDurationMs, currentElapsedMs));
      }
      state.status =
        state.status === STATUS.FOCUS_RUNNING ? STATUS.FOCUS_PAUSED : STATUS.BREAK_PAUSED;
      return makeResult(true, { timerAction: "pause" });
    }

    function resume() {
      if (state.status !== STATUS.FOCUS_PAUSED && state.status !== STATUS.BREAK_PAUSED) {
        return makeResult(false);
      }
      state.sleepNotice = false;
      state.status =
        state.status === STATUS.FOCUS_PAUSED ? STATUS.FOCUS_RUNNING : STATUS.BREAK_RUNNING;
      return makeResult(true, { timerAction: "resume" });
    }

    function resetBlock() {
      var isFocus =
        state.status === STATUS.FOCUS_RUNNING || state.status === STATUS.FOCUS_PAUSED;
      var isBreak =
        state.status === STATUS.BREAK_RUNNING || state.status === STATUS.BREAK_PAUSED;

      if (!isFocus && !isBreak) {
        return makeResult(false);
      }

      state.elapsedMs = 0;
      state.blockDurationMs = config.getBlockDurationMs(state.blockType, settings);
      state.status = isFocus ? STATUS.FOCUS_PAUSED : STATUS.BREAK_PAUSED;
      state.sleepNotice = false;
      return makeResult(true, { timerAction: "stop" });
    }

    function skipBlock() {
      if (state.status === STATUS.IDLE) {
        return makeResult(false);
      }
      return advanceSequence({ playSound: false, forceWait: false });
    }

    function completeBlock() {
      if (state.status !== STATUS.FOCUS_RUNNING && state.status !== STATUS.BREAK_RUNNING) {
        return makeResult(false);
      }
      return advanceSequence({ playSound: true, forceWait: false });
    }

    function sleepExpireBlock() {
      if (state.status !== STATUS.FOCUS_RUNNING && state.status !== STATUS.BREAK_RUNNING) {
        return makeResult(false);
      }
      return advanceSequence({ playSound: false, forceWait: true });
    }

    function resetCycle() {
      if (state.status === STATUS.IDLE) {
        state.blockDurationMs = config.getBlockDurationMs(BLOCK_TYPE.FOCUS, settings);
        return makeResult(false);
      }
      state.status = STATUS.IDLE;
      state.blockType = BLOCK_TYPE.FOCUS;
      state.completedFocusCount = 0;
      state.elapsedMs = 0;
      state.blockDurationMs = config.getBlockDurationMs(BLOCK_TYPE.FOCUS, settings);
      state.sleepNotice = false;
      return makeResult(true, { timerAction: "stop" });
    }

    function updateSettings(nextSettings) {
      settings = config.sanitizeSettings(nextSettings);

      // Apply new block duration immediately only when no block is currently running or paused (RF-07)
      if (
        state.status === STATUS.IDLE ||
        state.status === STATUS.WAITING_BREAK ||
        state.status === STATUS.WAITING_FOCUS
      ) {
        state.blockDurationMs = config.getBlockDurationMs(state.blockType, settings);
      }

      return getSnapshot();
    }

    function syncElapsed(elapsedMs) {
      if (typeof elapsedMs === "number" && !Number.isNaN(elapsedMs)) {
        state.elapsedMs = Math.max(0, Math.min(state.blockDurationMs, elapsedMs));
      }
    }

    function dismissSleepNotice() {
      state.sleepNotice = false;
      return getSnapshot();
    }

    function isRunning() {
      return state.status === STATUS.FOCUS_RUNNING || state.status === STATUS.BREAK_RUNNING;
    }

    function isIdle() {
      return state.status === STATUS.IDLE;
    }

    return Object.freeze({
      getSnapshot: getSnapshot,
      start: start,
      pause: pause,
      resume: resume,
      resetBlock: resetBlock,
      skipBlock: skipBlock,
      completeBlock: completeBlock,
      sleepExpireBlock: sleepExpireBlock,
      resetCycle: resetCycle,
      updateSettings: updateSettings,
      syncElapsed: syncElapsed,
      dismissSleepNotice: dismissSleepNotice,
      isRunning: isRunning,
      isIdle: isIdle
    });
  }

  App.state = Object.freeze({
    createStateMachine: createStateMachine
  });
})(window);
