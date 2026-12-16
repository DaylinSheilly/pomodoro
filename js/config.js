(function (global) {
  "use strict";

  var App = (global.PomodoroApp = global.PomodoroApp || {});

  var SCHEMA_VERSION = 1;

  var STORAGE_KEYS = Object.freeze({
    SETTINGS: "pomodoro_local_v1_settings",
    DAILY_META: "pomodoro_local_v1_daily_meta"
  });

  var STATUS = Object.freeze({
    IDLE: "IDLE",
    FOCUS_RUNNING: "FOCUS_RUNNING",
    FOCUS_PAUSED: "FOCUS_PAUSED",
    WAITING_BREAK: "WAITING_BREAK",
    BREAK_RUNNING: "BREAK_RUNNING",
    BREAK_PAUSED: "BREAK_PAUSED",
    WAITING_FOCUS: "WAITING_FOCUS"
  });

  var BLOCK_TYPE = Object.freeze({
    FOCUS: "FOCUS",
    SHORT_BREAK: "SHORT_BREAK",
    LONG_BREAK: "LONG_BREAK"
  });

  var DISPLAY_MODE = Object.freeze({
    COUNTDOWN: "countdown",
    COUNTUP: "countup"
  });

  var LIMITS = Object.freeze({
    focusMinutes: Object.freeze({ min: 1, max: 180, label: "Enfoque" }),
    shortBreakMinutes: Object.freeze({ min: 1, max: 60, label: "Descanso corto" }),
    longBreakMinutes: Object.freeze({ min: 1, max: 90, label: "Descanso largo" }),
    longBreakInterval: Object.freeze({ min: 1, max: 10, label: "Intervalo de descanso largo" }),
    volume: Object.freeze({ min: 0, max: 100, label: "Volumen" })
  });

  var DEFAULT_SETTINGS = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    focusMinutes: 60,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    longBreakInterval: 2,
    displayMode: DISPLAY_MODE.COUNTDOWN,
    autoStartTime: "07:30",
    autoStartBreak: true,
    autoStartFocus: true,
    volume: 80,
    muted: false
  });

  var DEFAULT_DAILY_META = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    lastAutoStartDate: null,
    lastTriggeredTime: null
  });

  var TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
  var DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

  function cloneDefaults() {
    return Object.assign({}, DEFAULT_SETTINGS);
  }

  function isValidTimeString(value) {
    return typeof value === "string" && TIME_PATTERN.test(value.trim());
  }

  function isValidDateKey(value) {
    return typeof value === "string" && DATE_KEY_PATTERN.test(value);
  }

  function parseStrictInteger(raw) {
    if (typeof raw === "number") {
      return Number.isInteger(raw) ? raw : null;
    }
    if (typeof raw === "string") {
      var trimmed = raw.trim();
      if (!/^-?\d+$/.test(trimmed)) {
        return null;
      }
      var parsed = Number(trimmed);
      return Number.isSafeInteger(parsed) ? parsed : null;
    }
    return null;
  }

  function validateSettingField(key, rawValue) {
    if (Object.prototype.hasOwnProperty.call(LIMITS, key)) {
      var rule = LIMITS[key];
      var parsed = parseStrictInteger(rawValue);
      if (parsed === null) {
        return {
          valid: false,
          error: "Ingresa un número entero entre " + rule.min + " y " + rule.max + "."
        };
      }
      if (parsed < rule.min || parsed > rule.max) {
        return {
          valid: false,
          error: "Debe estar entre " + rule.min + " y " + rule.max + "."
        };
      }
      return { valid: true, value: parsed };
    }

    if (key === "displayMode") {
      if (rawValue === DISPLAY_MODE.COUNTDOWN || rawValue === DISPLAY_MODE.COUNTUP) {
        return { valid: true, value: rawValue };
      }
      return { valid: false, error: "Modo de visualización inválido." };
    }

    if (key === "autoStartTime") {
      if (isValidTimeString(rawValue)) {
        return { valid: true, value: rawValue.trim() };
      }
      return { valid: false, error: "Ingresa una hora válida en formato HH:MM (00:00 a 23:59)." };
    }

    if (key === "autoStartBreak" || key === "autoStartFocus" || key === "muted") {
      if (typeof rawValue === "boolean") {
        return { valid: true, value: rawValue };
      }
      return { valid: false, error: "Valor booleano inválido." };
    }

    return { valid: false, error: "Parámetro desconocido." };
  }

  function sanitizeSettings(raw) {
    var result = cloneDefaults();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return result;
    }

    var keys = [
      "focusMinutes",
      "shortBreakMinutes",
      "longBreakMinutes",
      "longBreakInterval",
      "displayMode",
      "autoStartTime",
      "autoStartBreak",
      "autoStartFocus",
      "volume",
      "muted"
    ];

    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var check = validateSettingField(key, raw[key]);
      if (check.valid) {
        result[key] = check.value;
      }
    }

    result.schemaVersion = SCHEMA_VERSION;
    return result;
  }

  function sanitizeDailyMeta(raw) {
    var result = Object.assign({}, DEFAULT_DAILY_META);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return result;
    }
    if (isValidDateKey(raw.lastAutoStartDate)) {
      result.lastAutoStartDate = raw.lastAutoStartDate;
    }
    if (isValidTimeString(raw.lastTriggeredTime)) {
      result.lastTriggeredTime = raw.lastTriggeredTime.trim();
    }
    result.schemaVersion = SCHEMA_VERSION;
    return result;
  }

  function getBlockDurationMs(blockType, settings) {
    var safeSettings = settings || DEFAULT_SETTINGS;
    if (blockType === BLOCK_TYPE.SHORT_BREAK) {
      return safeSettings.shortBreakMinutes * 60 * 1000;
    }
    if (blockType === BLOCK_TYPE.LONG_BREAK) {
      return safeSettings.longBreakMinutes * 60 * 1000;
    }
    return safeSettings.focusMinutes * 60 * 1000;
  }

  function formatSeconds(totalSeconds) {
    var safeSeconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    var minutes = Math.floor(safeSeconds / 60);
    var seconds = safeSeconds % 60;
    var mm = minutes < 10 ? "0" + minutes : String(minutes);
    var ss = seconds < 10 ? "0" + seconds : String(seconds);
    return mm + ":" + ss;
  }

  function getLocalDateKey(date) {
    var d = date instanceof Date ? date : new Date();
    var year = d.getFullYear();
    var month = d.getMonth() + 1;
    var day = d.getDate();
    return (
      year +
      "-" +
      (month < 10 ? "0" + month : String(month)) +
      "-" +
      (day < 10 ? "0" + day : String(day))
    );
  }

  function parseTimeToMinutes(timeStr) {
    if (!isValidTimeString(timeStr)) {
      return 7 * 60 + 30;
    }
    var parts = timeStr.split(":");
    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  function getCurrentLocalMinutes(date) {
    var d = date instanceof Date ? date : new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  App.config = Object.freeze({
    SCHEMA_VERSION: SCHEMA_VERSION,
    STORAGE_KEYS: STORAGE_KEYS,
    STATUS: STATUS,
    BLOCK_TYPE: BLOCK_TYPE,
    DISPLAY_MODE: DISPLAY_MODE,
    LIMITS: LIMITS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    DEFAULT_DAILY_META: DEFAULT_DAILY_META,
    cloneDefaults: cloneDefaults,
    isValidTimeString: isValidTimeString,
    isValidDateKey: isValidDateKey,
    parseStrictInteger: parseStrictInteger,
    validateSettingField: validateSettingField,
    sanitizeSettings: sanitizeSettings,
    sanitizeDailyMeta: sanitizeDailyMeta,
    getBlockDurationMs: getBlockDurationMs,
    formatSeconds: formatSeconds,
    getLocalDateKey: getLocalDateKey,
    parseTimeToMinutes: parseTimeToMinutes,
    getCurrentLocalMinutes: getCurrentLocalMinutes
  });
})(window);
