// lib/core.js
// Pure, side-effect-free logic for Mindful Break.
// IMPORTANT: This module must NOT reference any Chrome / browser APIs so it can
// be unit tested in plain Node. All timer math, validation, formatting and
// statistics live here.

import {
  PHASE,
  STATUS,
  PHASE_LABELS,
  DEFAULT_SETTINGS,
  SETTING_BOUNDS,
  THEMES,
  DEFAULT_STATS,
  BREAK_ACTIVITIES,
} from './defaults.js';

const MS_PER_MINUTE = 60 * 1000;

/**
 * Clamp a value to [min, max], coercing to a finite number and falling back to
 * `fallback` when the input cannot be interpreted as a number.
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
export function clampNumber(value, min, max, fallback) {
  let n = typeof value === 'number' ? value : parseFloat(value);
  // Only an unparseable value (NaN) falls back; ±Infinity is clamped to bounds.
  if (Number.isNaN(n)) n = fallback;
  if (n < min) n = min;
  if (n > max) n = max;
  return n;
}

/**
 * Validate and sanitize a (possibly partial / untrusted) settings object,
 * merging it on top of the defaults. Out-of-range values are clamped, invalid
 * types are coerced or replaced with defaults.
 * @param {Record<string, unknown>} [partial]
 * @param {Record<string, unknown>} [base]
 * @returns {typeof DEFAULT_SETTINGS}
 */
export function validateSettings(partial = {}, base = DEFAULT_SETTINGS) {
  const input = partial && typeof partial === 'object' ? partial : {};
  const merged = { ...DEFAULT_SETTINGS, ...base, ...input };
  const result = {};

  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const fallback = DEFAULT_SETTINGS[key];
    const value = merged[key];

    if (SETTING_BOUNDS[key]) {
      const [min, max] = SETTING_BOUNDS[key];
      let n = clampNumber(value, min, max, fallback);
      // Integer settings (everything except soundVolume) are rounded.
      if (key !== 'soundVolume') n = Math.round(n);
      result[key] = n;
    } else if (typeof fallback === 'boolean') {
      result[key] = typeof value === 'boolean' ? value : Boolean(value);
    } else if (key === 'theme') {
      result[key] = THEMES.includes(value) ? value : fallback;
    } else if (key === 'quietStart' || key === 'quietEnd') {
      result[key] = isValidTimeString(value) ? value : fallback;
    } else {
      result[key] = value === undefined ? fallback : value;
    }
  }
  return result;
}

/**
 * True when `value` is a "HH:MM" 24h string.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidTimeString(value) {
  if (typeof value !== 'string') return false;
  const m = /^([0-9]{1,2}):([0-9]{2})$/.exec(value.trim());
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

/**
 * Convert a "HH:MM" string to minutes since midnight.
 * @param {string} value
 * @returns {number} minutes, or NaN when invalid
 */
export function parseTimeToMinutes(value) {
  if (!isValidTimeString(value)) return NaN;
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Format a millisecond duration as "MM:SS". Negative values clamp to "00:00".
 * Minutes are not capped at 59 (e.g. a 90 minute timer renders "90:00").
 * @param {number} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  let total = Math.floor((Number(ms) || 0) / 1000);
  if (total < 0) total = 0;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Friendly label for a phase.
 * @param {string} phase
 * @returns {string}
 */
export function phaseLabel(phase) {
  return PHASE_LABELS[phase] || PHASE_LABELS[PHASE.IDLE];
}

/**
 * Duration in milliseconds for a phase, given the settings.
 * @param {string} phase
 * @param {typeof DEFAULT_SETTINGS} settings
 * @returns {number}
 */
export function getPhaseDurationMs(phase, settings) {
  const s = settings || DEFAULT_SETTINGS;
  switch (phase) {
    case PHASE.FOCUS:
      return s.focusMinutes * MS_PER_MINUTE;
    case PHASE.SHORT_BREAK:
      return s.shortBreakMinutes * MS_PER_MINUTE;
    case PHASE.LONG_BREAK:
      return s.longBreakMinutes * MS_PER_MINUTE;
    default:
      return 0;
  }
}

/**
 * True when a phase is a break (short or long).
 * @param {string} phase
 * @returns {boolean}
 */
export function isBreakPhase(phase) {
  return phase === PHASE.SHORT_BREAK || phase === PHASE.LONG_BREAK;
}

/**
 * Compute remaining milliseconds for a timer state at time `now`.
 * - running: endTime - now, clamped to >= 0
 * - paused:  the stored remainingMs
 * - idle:    the full phase duration
 * @param {object} state
 * @param {number} [now]
 * @returns {number}
 */
export function computeRemainingMs(state, now = Date.now()) {
  if (!state) return 0;
  if (state.status === STATUS.RUNNING && typeof state.endTime === 'number') {
    return Math.max(0, state.endTime - now);
  }
  if (state.status === STATUS.PAUSED && typeof state.remainingMs === 'number') {
    return Math.max(0, state.remainingMs);
  }
  return Math.max(0, Number(state.phaseDurationMs) || 0);
}

/**
 * Progress as a fraction in [0, 1] of how much of the phase has elapsed.
 * @param {number} remainingMs
 * @param {number} totalMs
 * @returns {number}
 */
export function progressFraction(remainingMs, totalMs) {
  const total = Number(totalMs) || 0;
  if (total <= 0) return 0;
  const remaining = Math.min(Math.max(Number(remainingMs) || 0, 0), total);
  return 1 - remaining / total;
}

/**
 * True when a completed focus session count means the next break is a long one.
 * @param {number} completedFocusSessions number of focus sessions completed
 * @param {number} sessionsBeforeLongBreak
 * @returns {boolean}
 */
export function isLongBreakDue(completedFocusSessions, sessionsBeforeLongBreak) {
  const n = Math.max(1, Math.round(Number(sessionsBeforeLongBreak) || 1));
  const c = Math.max(0, Math.round(Number(completedFocusSessions) || 0));
  return c > 0 && c % n === 0;
}

/**
 * Determine the next phase after the current one completes.
 * After a focus session, returns a short or long break (incrementing the
 * completed-focus counter). After any break, returns focus.
 * @param {{phase: string, completedFocusSessions: number, sessionsBeforeLongBreak: number}} args
 * @returns {{phase: string, completedFocusSessions: number}}
 */
export function getNextPhase({ phase, completedFocusSessions, sessionsBeforeLongBreak }) {
  const completed = Math.max(0, Math.round(Number(completedFocusSessions) || 0));
  if (phase === PHASE.FOCUS) {
    const next = completed + 1;
    return {
      phase: isLongBreakDue(next, sessionsBeforeLongBreak) ? PHASE.LONG_BREAK : PHASE.SHORT_BREAK,
      completedFocusSessions: next,
    };
  }
  // After a break (or from idle), the next phase is focus.
  return { phase: PHASE.FOCUS, completedFocusSessions: completed };
}

/**
 * Local-date key "YYYY-MM-DD" for a Date (defaults to now).
 * @param {Date} [date]
 * @returns {string}
 */
export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Immutably record a completed phase into a stats object.
 * Focus completions increment focus counters; break completions increment break
 * counters. Returns a new stats object (the input is not mutated).
 * @param {object} stats
 * @param {string} phase
 * @param {number} durationMs
 * @param {string} [dateKey]
 * @returns {object}
 */
export function recordSessionCompletion(stats, phase, durationMs, dateKey = todayKey()) {
  const base = stats && typeof stats === 'object' ? stats : DEFAULT_STATS;
  const byDate = { ...(base.byDate || {}) };
  const day = { focusSessions: 0, focusMs: 0, breaks: 0, ...(byDate[dateKey] || {}) };

  const next = {
    byDate,
    totalFocusSessions: base.totalFocusSessions || 0,
    totalFocusMs: base.totalFocusMs || 0,
    totalBreaks: base.totalBreaks || 0,
  };

  const ms = Math.max(0, Number(durationMs) || 0);

  if (phase === PHASE.FOCUS) {
    day.focusSessions += 1;
    day.focusMs += ms;
    next.totalFocusSessions += 1;
    next.totalFocusMs += ms;
  } else if (isBreakPhase(phase)) {
    day.breaks += 1;
    next.totalBreaks += 1;
  }

  byDate[dateKey] = day;
  return next;
}

/**
 * Stats for a single day (with zero defaults).
 * @param {object} stats
 * @param {string} [dateKey]
 * @returns {{focusSessions: number, focusMs: number, breaks: number}}
 */
export function getDayStats(stats, dateKey = todayKey()) {
  const day = stats && stats.byDate ? stats.byDate[dateKey] : null;
  return { focusSessions: 0, focusMs: 0, breaks: 0, ...(day || {}) };
}

/**
 * Count consecutive days (ending today or yesterday) that have at least one
 * completed focus session. A gap before today breaks the streak; allowing
 * "yesterday" as a start keeps today's streak alive before the first session.
 * @param {object} stats
 * @param {Date} [today]
 * @returns {number}
 */
export function computeStreak(stats, today = new Date()) {
  if (!stats || !stats.byDate) return 0;
  const byDate = stats.byDate;
  const hasFocus = (key) => (byDate[key] && byDate[key].focusSessions > 0);

  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // If today has no session yet, start counting from yesterday.
  if (!hasFocus(todayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (hasFocus(todayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/**
 * Determine whether `now` falls within a (possibly overnight) quiet-hours
 * window defined by "HH:MM" start/end strings. When start === end the window is
 * treated as empty (never quiet).
 * @param {Date} now
 * @param {string} start
 * @param {string} end
 * @returns {boolean}
 */
export function isWithinQuietHours(now, start, end) {
  const startMin = parseTimeToMinutes(start);
  const endMin = parseTimeToMinutes(end);
  if (Number.isNaN(startMin) || Number.isNaN(endMin)) return false;
  if (startMin === endMin) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  if (startMin < endMin) {
    // Same-day window, e.g. 09:00 - 17:00
    return cur >= startMin && cur < endMin;
  }
  // Overnight window, e.g. 22:00 - 07:00
  return cur >= startMin || cur < endMin;
}

/**
 * Pick a break activity suggestion deterministically from an index, or
 * pseudo-randomly when no index is given.
 * @param {number} [index]
 * @returns {{icon: string, text: string}}
 */
export function pickBreakActivity(index) {
  const list = BREAK_ACTIVITIES;
  if (Number.isInteger(index)) {
    return list[((index % list.length) + list.length) % list.length];
  }
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Format a millisecond duration as a compact human string, e.g. "1h 25m" or
 * "40m" or "0m". Used for statistics summaries.
 * @param {number} ms
 * @returns {string}
 */
export function formatHumanDuration(ms) {
  const totalMinutes = Math.floor((Math.max(0, Number(ms) || 0)) / MS_PER_MINUTE);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}
