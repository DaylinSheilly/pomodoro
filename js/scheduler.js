(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});
  var config = App.config;
  var storage = App.storage;

  var CHECK_INTERVAL_MS = 15 * 1000;

  function defaultGetNow() {
    return new Date();
  }

  function createScheduler(options) {
    var getSettings =
      options && typeof options.getSettings === "function"
        ? options.getSettings
        : function () {
            return config.cloneDefaults();
          };
    var canTriggerNow =
      options && typeof options.canTriggerNow === "function"
        ? options.canTriggerNow
        : function () {
            return true;
          };
    var onTrigger =
      options && typeof options.onTrigger === "function" ? options.onTrigger : function () {};
    var onScheduleChange =
      options && typeof options.onScheduleChange === "function"
        ? options.onScheduleChange
        : function () {};
    var getNow =
      options && typeof options.getNow === "function" ? options.getNow : defaultGetNow;
    var store = options && options.storage ? options.storage : storage;
    var attachLifecycle = !(options && options.attachLifecycle === false);

    var checkTimerId = null;
    var running = false;

    function isHandledForDate(meta, dateKey) {
      return Boolean(meta && meta.lastAutoStartDate === dateKey);
    }

    function markHandled(dateKey, triggeredTime) {
      store.markDailyAutoStartHandled(dateKey, triggeredTime);
      onScheduleChange(getScheduleInfo());
    }

    function evaluate(contextReason) {
      var now = getNow();
      var todayKey = config.getLocalDateKey(now);
      var settings = getSettings();
      var targetTime = settings.autoStartTime;
      var targetMinutes = config.parseTimeToMinutes(targetTime);
      var currentMinutes = config.getCurrentLocalMinutes(now);
      var meta = store.loadDailyMeta();

      if (isHandledForDate(meta, todayKey)) {
        return { triggered: false, reason: "already_handled" };
      }

      if (currentMinutes < targetMinutes) {
        return { triggered: false, reason: "before_time" };
      }

      // Reached or passed target time today for the first time
      if (!canTriggerNow()) {
        // An active/paused cycle is already underway: do not interrupt it (Edge case #2)
        markHandled(todayKey, targetTime);
        return { triggered: false, reason: "session_active" };
      }

      markHandled(todayKey, targetTime);
      var triggerReason =
        contextReason === "init" && currentMinutes > targetMinutes ? "late_open" : "scheduled";
      onTrigger({
        reason: triggerReason,
        dateKey: todayKey,
        autoStartTime: targetTime
      });

      return { triggered: true, reason: triggerReason };
    }

    function scheduleNextCheck() {
      if (checkTimerId !== null) {
        global.clearTimeout(checkTimerId);
        checkTimerId = null;
      }
      if (!running) {
        return;
      }
      var now = getNow();
      var msUntilNextMinute = (60 - now.getSeconds()) * 1000 - now.getMilliseconds();
      var delay = Math.max(1000, Math.min(CHECK_INTERVAL_MS, msUntilNextMinute + 250));

      checkTimerId = global.setTimeout(function () {
        checkTimerId = null;
        evaluate("poll");
        onScheduleChange(getScheduleInfo());
        scheduleNextCheck();
      }, delay);
    }

    function start() {
      running = true;
      var initResult = evaluate("init");
      onScheduleChange(getScheduleInfo());
      scheduleNextCheck();
      return initResult;
    }

    function stop() {
      running = false;
      if (checkTimerId !== null) {
        global.clearTimeout(checkTimerId);
        checkTimerId = null;
      }
    }

    function markManualStartToday() {
      var now = getNow();
      var todayKey = config.getLocalDateKey(now);
      var settings = getSettings();
      markHandled(todayKey, settings.autoStartTime);
    }

    function handleAutoStartTimeChanged(newTimeStr) {
      if (!config.isValidTimeString(newTimeStr)) {
        return;
      }
      var now = getNow();
      var todayKey = config.getLocalDateKey(now);
      var currentMinutes = config.getCurrentLocalMinutes(now);
      var newTargetMinutes = config.parseTimeToMinutes(newTimeStr);

      if (newTargetMinutes > currentMinutes) {
        // Future time today: re-arm trigger for today (Edge case #3)
        store.saveDailyMeta({
          lastAutoStartDate: null,
          lastTriggeredTime: null
        });
      } else {
        // Past or current time edited mid-day: do not fire retroactively; apply tomorrow (Edge case #3)
        store.markDailyAutoStartHandled(todayKey, newTimeStr);
      }

      onScheduleChange(getScheduleInfo());
      if (running) {
        scheduleNextCheck();
      }
    }

    function getScheduleInfo() {
      var now = getNow();
      var todayKey = config.getLocalDateKey(now);
      var settings = getSettings();
      var targetTime = settings.autoStartTime;
      var targetMinutes = config.parseTimeToMinutes(targetTime);
      var currentMinutes = config.getCurrentLocalMinutes(now);
      var meta = store.loadDailyMeta();
      var handledToday = isHandledForDate(meta, todayKey);

      return {
        autoStartTime: targetTime,
        pendingToday: !handledToday && currentMinutes < targetMinutes,
        handledToday: handledToday,
        todayKey: todayKey
      };
    }

    function handleVisibilityOrFocus() {
      if (!running) {
        return;
      }
      if (!global.document || global.document.visibilityState !== "hidden") {
        evaluate("visibility");
        onScheduleChange(getScheduleInfo());
        scheduleNextCheck();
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
      stop: stop,
      evaluate: evaluate,
      markManualStartToday: markManualStartToday,
      handleAutoStartTimeChanged: handleAutoStartTimeChanged,
      getScheduleInfo: getScheduleInfo,
      destroy: destroy
    });
  }

  App.scheduler = Object.freeze({
    createScheduler: createScheduler
  });
})(window);
