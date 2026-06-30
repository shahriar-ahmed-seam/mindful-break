// tests/core.test.js
// Unit tests for the pure logic in lib/core.js. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  PHASE,
  STATUS,
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
} from '../lib/defaults.js';
import {
  clampNumber,
  validateSettings,
  isValidTimeString,
  parseTimeToMinutes,
  formatDuration,
  phaseLabel,
  getPhaseDurationMs,
  isBreakPhase,
  computeRemainingMs,
  progressFraction,
  isLongBreakDue,
  getNextPhase,
  todayKey,
  recordSessionCompletion,
  getDayStats,
  computeStreak,
  isWithinQuietHours,
  pickBreakActivity,
  formatHumanDuration,
} from '../lib/core.js';

const MIN = 60 * 1000;

/* ----------------------------- clampNumber ----------------------------- */
test('clampNumber clamps within bounds and coerces', () => {
  assert.equal(clampNumber(5, 1, 10, 3), 5);
  assert.equal(clampNumber(-5, 1, 10, 3), 1);
  assert.equal(clampNumber(99, 1, 10, 3), 10);
  assert.equal(clampNumber('7', 1, 10, 3), 7);
  assert.equal(clampNumber('abc', 1, 10, 3), 3);
  assert.equal(clampNumber(NaN, 1, 10, 3), 3);
  assert.equal(clampNumber(Infinity, 1, 10, 3), 10);
  assert.equal(clampNumber(null, 1, 10, 3), 3);
  assert.equal(clampNumber(undefined, 1, 10, 3), 3);
});

/* --------------------------- validateSettings -------------------------- */
test('validateSettings returns defaults for empty input', () => {
  const s = validateSettings();
  assert.deepEqual(s, { ...DEFAULT_SETTINGS });
});

test('validateSettings clamps numeric fields and rounds integers', () => {
  const s = validateSettings({ focusMinutes: 9999, shortBreakMinutes: 0, sessionsBeforeLongBreak: 3.7 });
  assert.equal(s.focusMinutes, 180);
  assert.equal(s.shortBreakMinutes, 1);
  assert.equal(s.sessionsBeforeLongBreak, 4); // rounded
});

test('validateSettings keeps soundVolume fractional within 0..1', () => {
  assert.equal(validateSettings({ soundVolume: 0.33 }).soundVolume, 0.33);
  assert.equal(validateSettings({ soundVolume: 5 }).soundVolume, 1);
  assert.equal(validateSettings({ soundVolume: -1 }).soundVolume, 0);
});

test('validateSettings coerces booleans and validates enums/times', () => {
  assert.equal(validateSettings({ soundEnabled: 'yes' }).soundEnabled, true);
  assert.equal(validateSettings({ soundEnabled: 0 }).soundEnabled, false);
  assert.equal(validateSettings({ theme: 'neon' }).theme, DEFAULT_SETTINGS.theme);
  assert.equal(validateSettings({ theme: 'dark' }).theme, 'dark');
  assert.equal(validateSettings({ quietStart: '25:00' }).quietStart, DEFAULT_SETTINGS.quietStart);
  assert.equal(validateSettings({ quietStart: '06:30' }).quietStart, '06:30');
});

test('validateSettings ignores unknown keys and bad input types', () => {
  const s = validateSettings({ hacker: true, focusMinutes: 25 });
  assert.equal(s.hacker, undefined);
  assert.equal(s.focusMinutes, 25);
  assert.deepEqual(validateSettings(null), { ...DEFAULT_SETTINGS });
  assert.deepEqual(validateSettings('nope'), { ...DEFAULT_SETTINGS });
});

test('validateSettings merges onto a provided base', () => {
  const base = validateSettings({ focusMinutes: 50 });
  const s = validateSettings({ shortBreakMinutes: 10 }, base);
  assert.equal(s.focusMinutes, 50);
  assert.equal(s.shortBreakMinutes, 10);
});

/* ------------------------------ time strings --------------------------- */
test('isValidTimeString validates HH:MM', () => {
  assert.equal(isValidTimeString('00:00'), true);
  assert.equal(isValidTimeString('23:59'), true);
  assert.equal(isValidTimeString('9:05'), true);
  assert.equal(isValidTimeString('24:00'), false);
  assert.equal(isValidTimeString('12:60'), false);
  assert.equal(isValidTimeString('12'), false);
  assert.equal(isValidTimeString(''), false);
  assert.equal(isValidTimeString(null), false);
  assert.equal(isValidTimeString(1230), false);
});

test('parseTimeToMinutes converts and rejects invalid', () => {
  assert.equal(parseTimeToMinutes('00:00'), 0);
  assert.equal(parseTimeToMinutes('01:30'), 90);
  assert.equal(parseTimeToMinutes('23:59'), 1439);
  assert.ok(Number.isNaN(parseTimeToMinutes('99:99')));
});

/* ----------------------------- formatDuration -------------------------- */
test('formatDuration formats and clamps', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(-5000), '00:00');
  assert.equal(formatDuration(1000), '00:01');
  assert.equal(formatDuration(59 * 1000), '00:59');
  assert.equal(formatDuration(60 * 1000), '01:00');
  assert.equal(formatDuration(25 * MIN), '25:00');
  assert.equal(formatDuration(90 * MIN), '90:00'); // minutes not capped at 59
  assert.equal(formatDuration(NaN), '00:00');
  assert.equal(formatDuration('garbage'), '00:00');
  assert.equal(formatDuration(1500), '00:01'); // floors seconds
});

test('formatHumanDuration produces compact strings', () => {
  assert.equal(formatHumanDuration(0), '0m');
  assert.equal(formatHumanDuration(40 * MIN), '40m');
  assert.equal(formatHumanDuration(60 * MIN), '1h 0m');
  assert.equal(formatHumanDuration(85 * MIN), '1h 25m');
  assert.equal(formatHumanDuration(-100), '0m');
});

/* ------------------------------- phases -------------------------------- */
test('phaseLabel returns friendly names with fallback', () => {
  assert.equal(phaseLabel(PHASE.FOCUS), 'Focus');
  assert.equal(phaseLabel(PHASE.SHORT_BREAK), 'Short Break');
  assert.equal(phaseLabel(PHASE.LONG_BREAK), 'Long Break');
  assert.equal(phaseLabel('???'), 'Ready');
});

test('getPhaseDurationMs maps to settings', () => {
  const s = { ...DEFAULT_SETTINGS, focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 };
  assert.equal(getPhaseDurationMs(PHASE.FOCUS, s), 25 * MIN);
  assert.equal(getPhaseDurationMs(PHASE.SHORT_BREAK, s), 5 * MIN);
  assert.equal(getPhaseDurationMs(PHASE.LONG_BREAK, s), 15 * MIN);
  assert.equal(getPhaseDurationMs(PHASE.IDLE, s), 0);
  assert.equal(getPhaseDurationMs(PHASE.FOCUS, undefined), DEFAULT_SETTINGS.focusMinutes * MIN);
});

test('isBreakPhase', () => {
  assert.equal(isBreakPhase(PHASE.SHORT_BREAK), true);
  assert.equal(isBreakPhase(PHASE.LONG_BREAK), true);
  assert.equal(isBreakPhase(PHASE.FOCUS), false);
  assert.equal(isBreakPhase(PHASE.IDLE), false);
});

/* --------------------------- computeRemainingMs ------------------------ */
test('computeRemainingMs handles running/paused/idle', () => {
  const now = 1_000_000;
  assert.equal(
    computeRemainingMs({ status: STATUS.RUNNING, endTime: now + 5000 }, now),
    5000,
  );
  // running but already elapsed -> 0
  assert.equal(
    computeRemainingMs({ status: STATUS.RUNNING, endTime: now - 5000 }, now),
    0,
  );
  // paused -> remainingMs
  assert.equal(
    computeRemainingMs({ status: STATUS.PAUSED, remainingMs: 4200 }, now),
    4200,
  );
  // idle -> phaseDurationMs
  assert.equal(
    computeRemainingMs({ status: STATUS.IDLE, phaseDurationMs: 9000 }, now),
    9000,
  );
  assert.equal(computeRemainingMs(null, now), 0);
  assert.equal(computeRemainingMs({ status: STATUS.PAUSED, remainingMs: -100 }, now), 0);
});

/* --------------------------- progressFraction -------------------------- */
test('progressFraction stays within 0..1', () => {
  assert.equal(progressFraction(60 * MIN, 60 * MIN), 0); // none elapsed
  assert.equal(progressFraction(0, 60 * MIN), 1); // fully elapsed
  assert.equal(progressFraction(30 * MIN, 60 * MIN), 0.5);
  assert.equal(progressFraction(99, 0), 0); // zero total guard
  assert.equal(progressFraction(-5, 100), 1); // negative remaining clamps
  assert.equal(progressFraction(500, 100), 0); // remaining > total clamps
});

/* ----------------------------- long break ------------------------------ */
test('isLongBreakDue every Nth focus session', () => {
  assert.equal(isLongBreakDue(0, 4), false);
  assert.equal(isLongBreakDue(1, 4), false);
  assert.equal(isLongBreakDue(4, 4), true);
  assert.equal(isLongBreakDue(8, 4), true);
  assert.equal(isLongBreakDue(5, 4), false);
  assert.equal(isLongBreakDue(3, 0), true); // guards against 0 -> treated as 1
  assert.equal(isLongBreakDue(2, 1), true); // every session
});

/* ----------------------------- getNextPhase ---------------------------- */
test('getNextPhase cycles focus -> break -> focus', () => {
  const opts = { sessionsBeforeLongBreak: 4 };
  let r = getNextPhase({ phase: PHASE.FOCUS, completedFocusSessions: 0, ...opts });
  assert.equal(r.phase, PHASE.SHORT_BREAK);
  assert.equal(r.completedFocusSessions, 1);

  r = getNextPhase({ phase: PHASE.SHORT_BREAK, completedFocusSessions: 1, ...opts });
  assert.equal(r.phase, PHASE.FOCUS);
  assert.equal(r.completedFocusSessions, 1);

  // 4th focus completion -> long break
  r = getNextPhase({ phase: PHASE.FOCUS, completedFocusSessions: 3, ...opts });
  assert.equal(r.phase, PHASE.LONG_BREAK);
  assert.equal(r.completedFocusSessions, 4);

  // after a long break -> focus
  r = getNextPhase({ phase: PHASE.LONG_BREAK, completedFocusSessions: 4, ...opts });
  assert.equal(r.phase, PHASE.FOCUS);
});

test('getNextPhase tolerates bad counters', () => {
  const r = getNextPhase({ phase: PHASE.FOCUS, completedFocusSessions: NaN, sessionsBeforeLongBreak: 4 });
  assert.equal(r.completedFocusSessions, 1);
  assert.equal(r.phase, PHASE.SHORT_BREAK);
});

/* ------------------------------- todayKey ------------------------------ */
test('todayKey formats YYYY-MM-DD with padding', () => {
  assert.equal(todayKey(new Date(2025, 0, 5)), '2025-01-05');
  assert.equal(todayKey(new Date(2025, 11, 31)), '2025-12-31');
  assert.match(todayKey(), /^\d{4}-\d{2}-\d{2}$/);
});

/* ----------------------- recordSessionCompletion ----------------------- */
test('recordSessionCompletion increments focus and totals immutably', () => {
  const start = { ...DEFAULT_STATS, byDate: {} };
  const after = recordSessionCompletion(start, PHASE.FOCUS, 25 * MIN, '2025-01-01');
  assert.equal(after.totalFocusSessions, 1);
  assert.equal(after.totalFocusMs, 25 * MIN);
  assert.equal(after.byDate['2025-01-01'].focusSessions, 1);
  assert.equal(after.byDate['2025-01-01'].focusMs, 25 * MIN);
  // original not mutated
  assert.equal(start.totalFocusSessions, 0);
  assert.deepEqual(start.byDate, {});
});

test('recordSessionCompletion tracks breaks separately', () => {
  let s = { ...DEFAULT_STATS, byDate: {} };
  s = recordSessionCompletion(s, PHASE.SHORT_BREAK, 5 * MIN, '2025-01-01');
  s = recordSessionCompletion(s, PHASE.LONG_BREAK, 15 * MIN, '2025-01-01');
  assert.equal(s.totalBreaks, 2);
  assert.equal(s.totalFocusSessions, 0);
  assert.equal(s.byDate['2025-01-01'].breaks, 2);
});

test('recordSessionCompletion accumulates across calls and days', () => {
  let s = { ...DEFAULT_STATS, byDate: {} };
  s = recordSessionCompletion(s, PHASE.FOCUS, 25 * MIN, '2025-01-01');
  s = recordSessionCompletion(s, PHASE.FOCUS, 25 * MIN, '2025-01-01');
  s = recordSessionCompletion(s, PHASE.FOCUS, 25 * MIN, '2025-01-02');
  assert.equal(s.totalFocusSessions, 3);
  assert.equal(s.byDate['2025-01-01'].focusSessions, 2);
  assert.equal(s.byDate['2025-01-02'].focusSessions, 1);
});

test('getDayStats returns zeros for missing day', () => {
  assert.deepEqual(getDayStats({ byDate: {} }, '2099-01-01'), {
    focusSessions: 0,
    focusMs: 0,
    breaks: 0,
  });
});

/* ------------------------------ computeStreak -------------------------- */
function statsWithDays(keys) {
  const byDate = {};
  for (const k of keys) byDate[k] = { focusSessions: 1, focusMs: MIN, breaks: 0 };
  return { ...DEFAULT_STATS, byDate };
}

test('computeStreak counts consecutive days ending today', () => {
  const today = new Date(2025, 5, 10);
  const s = statsWithDays(['2025-06-08', '2025-06-09', '2025-06-10']);
  assert.equal(computeStreak(s, today), 3);
});

test('computeStreak allows starting from yesterday when today empty', () => {
  const today = new Date(2025, 5, 10);
  const s = statsWithDays(['2025-06-08', '2025-06-09']);
  assert.equal(computeStreak(s, today), 2);
});

test('computeStreak breaks on a gap', () => {
  const today = new Date(2025, 5, 10);
  const s = statsWithDays(['2025-06-06', '2025-06-09', '2025-06-10']);
  assert.equal(computeStreak(s, today), 2);
});

test('computeStreak is zero when no recent sessions', () => {
  const today = new Date(2025, 5, 10);
  assert.equal(computeStreak(statsWithDays(['2025-06-01']), today), 0);
  assert.equal(computeStreak({ byDate: {} }, today), 0);
  assert.equal(computeStreak(null, today), 0);
});

/* --------------------------- isWithinQuietHours ------------------------ */
test('isWithinQuietHours same-day window', () => {
  const at = (h, m = 0) => new Date(2025, 0, 1, h, m);
  assert.equal(isWithinQuietHours(at(10), '09:00', '17:00'), true);
  assert.equal(isWithinQuietHours(at(8), '09:00', '17:00'), false);
  assert.equal(isWithinQuietHours(at(17), '09:00', '17:00'), false); // end exclusive
  assert.equal(isWithinQuietHours(at(9), '09:00', '17:00'), true); // start inclusive
});

test('isWithinQuietHours overnight window', () => {
  const at = (h, m = 0) => new Date(2025, 0, 1, h, m);
  assert.equal(isWithinQuietHours(at(23), '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours(at(3), '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours(at(12), '22:00', '07:00'), false);
  assert.equal(isWithinQuietHours(at(7), '22:00', '07:00'), false); // end exclusive
});

test('isWithinQuietHours edge and invalid', () => {
  const at = (h) => new Date(2025, 0, 1, h);
  assert.equal(isWithinQuietHours(at(10), '08:00', '08:00'), false); // empty window
  assert.equal(isWithinQuietHours(at(10), 'bad', '08:00'), false);
});

/* ---------------------------- pickBreakActivity ------------------------ */
test('pickBreakActivity is deterministic by index and wraps', () => {
  const a = pickBreakActivity(0);
  const b = pickBreakActivity(0);
  assert.deepEqual(a, b);
  assert.ok(a.icon && a.text);
  // wrapping (negative and large indices stay in range)
  assert.ok(pickBreakActivity(-1).text);
  assert.ok(pickBreakActivity(999).text);
});

test('pickBreakActivity returns a valid item with no index', () => {
  const a = pickBreakActivity();
  assert.ok(typeof a.text === 'string' && a.text.length > 0);
});
