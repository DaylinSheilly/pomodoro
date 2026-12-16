(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});

  var SLEEP_GAP_THRESHOLD_MS = 60 * 1000;
  var SLEEP_OVERDUE_GRACE_MS = 60 * 1000;
  var MIN_TICK_DELAY_MS = 50;

  function defaultNowMono() {
    if (global.performance && typeof global.performance.now === "function") {
      return global.performance.now();
    }
    return Date.now();
  }

  function defaultNowWall() {
    return Date.now();
  }

  function createTimer(callbacks, options) {
    var onTick = callbacks && typeof callbacks.onTick === "function" ? callbacks.onTick : function () {};
    var onComplete =
      callbacks && typeof callbacks.onComplete === "function" ? callbacks.onComplete : function () {};
    var onSleepExpired =
      callbacks && typeof callbacks.onSleepExpired === "function"
        ? callbacks.onSleepExpired
        : function () {};

    var nowMono =
      options && typeof options.nowMono === "function" ? options.nowMono : defaultNowMono;
    var nowWall =
      options && typeof options.nowWall === "function" ? options.nowWall : defaultNowWall;
    var attachLifecycle = !(options && options.attachLifecycle === false);

    var running = false;
    var durationMs = 0;
    var accumulatedMs = 0;
    var startMonoMs = 0;
    var startWallMs = 0;
    var lastWallMs = 0;
    var tickTimerId = null;
    var completionTimerId = null;

    function clearTimers() {
      if (tickTimerId !== null) {
        global.clearTimeout(tickTimerId);
        tickTimerId = null;
      }
      if (completionTimerId !== null) {
        global.clearTimeout(completionTimerId);
        completionTimerId = null;
      }
    }

    function computeCurrentElapsed() {
      if (!running) {
        return Math.min(durationMs, Math.max(0, accumulatedMs));
      }
      var monoDelta = Math.max(0, nowMono() - startMonoMs);
      return Math.min(durationMs, Math.max(0, accumulatedMs + monoDelta));
    }

    function scheduleCompletionTimeout() {
      if (completionTimerId !== null) {
        global.clearTimeout(completionTimerId);
        completionTimerId = null;
      }
      if (!running) {
        return;
      }
      var remainingMs = Math.max(0, durationMs - computeCurrentElapsed());
      completionTimerId = global.setTimeout(function () {
        completionTimerId = null;
        evaluate();
      }, remainingMs);
    }

    function scheduleNextTick(currentElapsedMs) {
      if (tickTimerId !== null) {
        global.clearTimeout(tickTimerId);
        tickTimerId = null;
      }
      if (!running) {
        return;
      }
      var remainingMs = Math.max(0, durationMs - currentElapsedMs);
      var remainder = Math.floor(currentElapsedMs) % 1000;
      var toNextSecond = 1000 - remainder;
      var delay = Math.min(remainingMs, Math.max(MIN_TICK_DELAY_MS, toNextSecond));

      tickTimerId = global.setTimeout(function () {
        tickTimerId = null;
        evaluate();
      }, delay);
    }

    function evaluate() {
      if (!running) {
        return;
      }

      var monoNow = nowMono();
      var wallNow = nowWall();
      var wallGapMs = wallNow - lastWallMs;
      lastWallMs = wallNow;

      var elapsedMono = accumulatedMs + Math.max(0, monoNow - startMonoMs);
      var elapsedWall = accumulatedMs + Math.max(0, wallNow - startWallMs);

      // Detect OS sleep/hibernation (Edge case #6)
      if (wallGapMs > SLEEP_GAP_THRESHOLD_MS) {
        var effectiveElapsed = Math.max(elapsedMono, elapsedWall);

        // If the block expired well into the sleep period, conclude safely without cascading cycles
        if (effectiveElapsed > durationMs + SLEEP_OVERDUE_GRACE_MS) {
          stop();
          onSleepExpired();
          return;
        }

        // If performance.now() paused during sleep while Date.now() advanced, reconcile monotonic anchor
        if (elapsedWall > elapsedMono + 5000) {
          accumulatedMs = Math.min(durationMs, Math.max(0, elapsedWall));
          startMonoMs = monoNow;
          startWallMs = wallNow;
          elapsedMono = accumulatedMs;
          scheduleCompletionTimeout();
        }
      }

      if (elapsedMono >= durationMs) {
        var finalDuration = durationMs;
        stop();
        onTick({
          elapsedMs: finalDuration,
          durationMs: finalDuration,
          progress: 1
        });
        onComplete();
        return;
      }

      onTick({
        elapsedMs: elapsedMono,
        durationMs: durationMs,
        progress: durationMs > 0 ? elapsedMono / durationMs : 1
      });

      scheduleNextTick(elapsedMono);
    }

    function start(nextDurationMs, initialElapsedMs) {
      clearTimers();
      durationMs = Math.max(1000, Number(nextDurationMs) || 1000);
      accumulatedMs = Math.max(0, Math.min(durationMs, Number(initialElapsedMs) || 0));
      startMonoMs = nowMono();
      startWallMs = nowWall();
      lastWallMs = startWallMs;
      running = true;

      onTick({
        elapsedMs: accumulatedMs,
        durationMs: durationMs,
        progress: durationMs > 0 ? accumulatedMs / durationMs : 0
      });

      scheduleCompletionTimeout();
      scheduleNextTick(accumulatedMs);
    }

    function pause() {
      if (!running) {
        return accumulatedMs;
      }
      accumulatedMs = computeCurrentElapsed();
      running = false;
      clearTimers();
      return accumulatedMs;
    }

    function resume(overrideElapsedMs, overrideDurationMs) {
      if (typeof overrideDurationMs === "number" && overrideDurationMs > 0) {
        durationMs = overrideDurationMs;
      }
      if (typeof overrideElapsedMs === "number" && !Number.isNaN(overrideElapsedMs)) {
        accumulatedMs = Math.max(0, Math.min(durationMs, overrideElapsedMs));
      }
      start(durationMs, accumulatedMs);
    }

    function stop() {
      running = false;
      clearTimers();
    }

    function sync() {
      if (running) {
        evaluate();
      }
    }

    function getSnapshot() {
      var currentElapsed = computeCurrentElapsed();
      return {
        running: running,
        durationMs: durationMs,
        elapsedMs: currentElapsed,
        progress: durationMs > 0 ? currentElapsed / durationMs : 0
      };
    }

    function handleVisibilityOrFocus() {
      if (running && (!global.document || global.document.visibilityState !== "hidden")) {
        evaluate();
      }
    }

    if (attachLifecycle && global.document && typeof global.document.addEventListener === "function") {
      global.document.addEventListener("visibilitychange", handleVisibilityOrFocus);
      global.addEventListener("focus", handleVisibilityOrFocus);
    }

    function destroy() {
      stop();
      if (attachLifecycle && global.document && typeof global.document.removeEventListener === "function") {
        global.document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
        global.removeEventListener("focus", handleVisibilityOrFocus);
      }
    }

    return Object.freeze({
      start: start,
      pause: pause,
      resume: resume,
      stop: stop,
      sync: sync,
      getSnapshot: getSnapshot,
      destroy: destroy
    });
  }

  App.timer = Object.freeze({
    createTimer: createTimer,
    SLEEP_GAP_THRESHOLD_MS: SLEEP_GAP_THRESHOLD_MS,
    SLEEP_OVERDUE_GRACE_MS: SLEEP_OVERDUE_GRACE_MS
  });
})(window);
