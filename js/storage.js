(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});
  var config = App.config;

  var memoryStore = Object.create(null);
  var storageAvailable = detectLocalStorage();

  function detectLocalStorage() {
    try {
      var probeKey = "__pomodoro_storage_probe__";
      global.localStorage.setItem(probeKey, "1");
      global.localStorage.removeItem(probeKey);
      return true;
    } catch (err) {
      return false;
    }
  }

  function readRaw(key) {
    if (storageAvailable) {
      try {
        return global.localStorage.getItem(key);
      } catch (err) {
        storageAvailable = false;
      }
    }
    return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
  }

  function writeRaw(key, serialized) {
    memoryStore[key] = serialized;
    if (storageAvailable) {
      try {
        global.localStorage.setItem(key, serialized);
        return true;
      } catch (err) {
        storageAvailable = false;
      }
    }
    return false;
  }

  function loadSettings() {
    var raw = readRaw(config.STORAGE_KEYS.SETTINGS);
    if (!raw) {
      return config.cloneDefaults();
    }
    try {
      var parsed = JSON.parse(raw);
      return config.sanitizeSettings(parsed);
    } catch (err) {
      return config.cloneDefaults();
    }
  }

  function saveSettings(settings) {
    var clean = config.sanitizeSettings(settings);
    writeRaw(config.STORAGE_KEYS.SETTINGS, JSON.stringify(clean));
    return clean;
  }

  function resetSettings() {
    var defaults = config.cloneDefaults();
    writeRaw(config.STORAGE_KEYS.SETTINGS, JSON.stringify(defaults));
    return defaults;
  }

  function loadDailyMeta() {
    var raw = readRaw(config.STORAGE_KEYS.DAILY_META);
    if (!raw) {
      return config.sanitizeDailyMeta(null);
    }
    try {
      var parsed = JSON.parse(raw);
      return config.sanitizeDailyMeta(parsed);
    } catch (err) {
      return config.sanitizeDailyMeta(null);
    }
  }

  function saveDailyMeta(meta) {
    var clean = config.sanitizeDailyMeta(meta);
    writeRaw(config.STORAGE_KEYS.DAILY_META, JSON.stringify(clean));
    return clean;
  }

  function markDailyAutoStartHandled(dateKey, triggeredTime) {
    var current = loadDailyMeta();
    return saveDailyMeta({
      lastAutoStartDate: dateKey || config.getLocalDateKey(),
      lastTriggeredTime: triggeredTime !== undefined ? triggeredTime : current.lastTriggeredTime
    });
  }

  function isPersistentAvailable() {
    return storageAvailable;
  }

  App.storage = Object.freeze({
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    resetSettings: resetSettings,
    loadDailyMeta: loadDailyMeta,
    saveDailyMeta: saveDailyMeta,
    markDailyAutoStartHandled: markDailyAutoStartHandled,
    isPersistentAvailable: isPersistentAvailable
  });
})(window);
