// lib/defaults.js
// Pure constants and default configuration. No Chrome APIs used here so this
// module can be imported by the service worker, UI pages, and the test runner.

/** Timer phases. */
export const PHASE = Object.freeze({
  IDLE: 'idle',
  FOCUS: 'focus',
  SHORT_BREAK: 'shortBreak',
  LONG_BREAK: 'longBreak',
});

/** Timer run status. */
export const STATUS = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
});

/** Human readable labels for each phase. */
export const PHASE_LABELS = Object.freeze({
  [PHASE.IDLE]: 'Ready',
  [PHASE.FOCUS]: 'Focus',
  [PHASE.SHORT_BREAK]: 'Short Break',
  [PHASE.LONG_BREAK]: 'Long Break',
});

/** Storage keys. */
export const STORAGE_KEYS = Object.freeze({
  SETTINGS: 'settings',
  STATE: 'state',
  STATS: 'stats',
});

/** Alarm name used to fire the end of a phase. */
export const ALARM_PHASE_END = 'mindfulbreak:phaseEnd';
/** Alarm name used to refresh the toolbar badge roughly once a minute. */
export const ALARM_TICK = 'mindfulbreak:tick';

/** Notification identifiers. */
export const NOTIFICATION_ID = 'mindfulbreak:phase';

/** Default user settings. */
export const DEFAULT_SETTINGS = Object.freeze({
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoStartBreaks: true,
  autoStartFocus: false,
  notificationsEnabled: true,
  soundEnabled: true,
  soundVolume: 0.6,
  theme: 'auto', // 'light' | 'dark' | 'auto'
  showBadge: true,
  dailyGoalSessions: 8,
  snoozeMinutes: 5,
  strictMode: false, // when true, a running focus session cannot be skipped
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
});

/** Validation bounds for numeric settings (min, max). */
export const SETTING_BOUNDS = Object.freeze({
  focusMinutes: [1, 180],
  shortBreakMinutes: [1, 60],
  longBreakMinutes: [1, 120],
  sessionsBeforeLongBreak: [1, 12],
  soundVolume: [0, 1],
  dailyGoalSessions: [1, 50],
  snoozeMinutes: [1, 60],
});

/** Allowed theme values. */
export const THEMES = Object.freeze(['auto', 'light', 'dark']);

/** Default empty statistics record. */
export const DEFAULT_STATS = Object.freeze({
  byDate: {}, // 'YYYY-MM-DD' -> { focusSessions, focusMs, breaks }
  totalFocusSessions: 0,
  totalFocusMs: 0,
  totalBreaks: 0,
});

/** Default idle timer state. */
export const DEFAULT_STATE = Object.freeze({
  phase: PHASE.IDLE,
  status: STATUS.IDLE,
  endTime: null, // epoch ms when the current running phase ends
  remainingMs: null, // captured remaining time while paused
  phaseDurationMs: 0, // total duration of the current phase
  completedFocusSessions: 0, // focus sessions completed within the current set
});

/**
 * Curated break activity suggestions shown to the user during breaks.
 * Kept here so both the UI and notifications can share them.
 */
export const BREAK_ACTIVITIES = Object.freeze([
  { icon: '👀', text: 'Look at something 20 feet away for 20 seconds.' },
  { icon: '💧', text: 'Drink a glass of water and rehydrate.' },
  { icon: '🧘', text: 'Take five slow, deep breaths.' },
  { icon: '🚶', text: 'Stand up and walk around for a minute.' },
  { icon: '🙆', text: 'Roll your shoulders and stretch your neck.' },
  { icon: '🌿', text: 'Glance out a window and relax your eyes.' },
  { icon: '✋', text: 'Stretch your wrists and fingers.' },
  { icon: '🌬️', text: 'Try box breathing: in 4, hold 4, out 4, hold 4.' },
  { icon: '☀️', text: 'Step into natural light for a moment.' },
  { icon: '🧍', text: 'Check your posture and sit up tall.' },
]);
