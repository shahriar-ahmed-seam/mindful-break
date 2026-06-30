// background.js
// Mindful Break service worker (MV3, ES module).
// Owns the authoritative timer state, alarms, notifications, badge and audio.

import {
  PHASE,
  STATUS,
  ALARM_PHASE_END,
  ALARM_TICK,
  NOTIFICATION_ID,
  DEFAULT_STATE,
} from './lib/defaults.js';
import {
  getPhaseDurationMs,
  computeRemainingMs,
  getNextPhase,
  isBreakPhase,
  phaseLabel,
  recordSessionCompletion,
  pickBreakActivity,
  isWithinQuietHours,
  formatDuration,
} from './lib/core.js';
import {
  getSettings,
  getState,
  saveState,
  getStats,
  saveStats,
} from './lib/storage.js';

const MS_PER_MINUTE = 60 * 1000;
const VALID_PHASES = [PHASE.FOCUS, PHASE.SHORT_BREAK, PHASE.LONG_BREAK];

/* ------------------------------------------------------------------ */
/* Lifecycle                                                          */
/* ------------------------------------------------------------------ */

chrome.runtime.onInstalled.addListener(async () => {
  await getSettings(); // materialize defaults
  await refreshBadge();
});

chrome.runtime.onStartup.addListener(async () => {
  await reconcileOnResume();
  await refreshBadge();
});

/* ------------------------------------------------------------------ */
/* Messaging                                                          */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  // Ignore messages destined for the offscreen document.
  if (request && request.target === 'offscreen') return false;

  handleMessage(request)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => {
      console.error('[MindfulBreak] message error:', error);
      sendResponse({ ok: false, error: stringifyError(error) });
    });
  return true; // async response
});

async function handleMessage(request) {
  const command = request && request.command;
  const payload = (request && request.payload) || {};
  switch (command) {
    case 'getStatus':
      return getStatusSnapshot();
    case 'start':
      return startPhase(payload.phase, payload);
    case 'pause':
      return pauseTimer();
    case 'resume':
      return resumeTimer();
    case 'reset':
      return resetTimer();
    case 'skip':
      return skipPhase();
    case 'snooze':
      return snooze();
    case 'testSound':
      await playChime(typeof payload.volume === 'number' ? payload.volume : (await getSettings()).soundVolume).catch(() => {});
      return {};
    case 'getStats':
      return { stats: await getStats() };
    case 'settingsChanged':
      await refreshBadge();
      return {};
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

/* ------------------------------------------------------------------ */
/* Timer operations                                                   */
/* ------------------------------------------------------------------ */

/**
 * Start a phase. When `phase` is omitted, the suggested next phase is used.
 * @param {string} [phase]
 * @param {{completedFocusSessions?: number}} [payload]
 */
async function startPhase(phase, payload = {}) {
  const settings = await getSettings();
  const prev = await getState();

  const target = VALID_PHASES.includes(phase)
    ? phase
    : suggestedPhase(prev);

  const durationMs = getPhaseDurationMs(target, settings);
  const now = Date.now();

  const state = {
    ...DEFAULT_STATE,
    phase: target,
    status: STATUS.RUNNING,
    endTime: now + durationMs,
    remainingMs: null,
    phaseDurationMs: durationMs,
    completedFocusSessions:
      typeof payload.completedFocusSessions === 'number'
        ? payload.completedFocusSessions
        : prev.completedFocusSessions || 0,
  };

  await saveState(state);
  await scheduleAlarms(state);
  await clearNotification();
  await refreshBadge();
  return getStatusSnapshot();
}

async function pauseTimer() {
  const state = await getState();
  if (state.status !== STATUS.RUNNING) return getStatusSnapshot();

  const remaining = computeRemainingMs(state, Date.now());
  await saveState({ ...state, status: STATUS.PAUSED, remainingMs: remaining, endTime: null });
  await clearAlarms();
  await refreshBadge();
  return getStatusSnapshot();
}

async function resumeTimer() {
  const state = await getState();
  if (state.status !== STATUS.PAUSED) return getStatusSnapshot();

  const remaining = Math.max(0, Number(state.remainingMs) || 0);
  const next = { ...state, status: STATUS.RUNNING, endTime: Date.now() + remaining, remainingMs: null };
  await saveState(next);
  await scheduleAlarms(next);
  await refreshBadge();
  return getStatusSnapshot();
}

async function resetTimer() {
  await saveState({ ...DEFAULT_STATE });
  await clearAlarms();
  await clearNotification();
  await refreshBadge();
  return getStatusSnapshot();
}

/**
 * Skip the current phase and advance to the next, without recording it.
 * Blocked for a running focus phase when strict mode is enabled.
 */
async function skipPhase() {
  const settings = await getSettings();
  const state = await getState();

  if (settings.strictMode && state.phase === PHASE.FOCUS && state.status === STATUS.RUNNING) {
    return { ...(await getStatusSnapshot()), blocked: true };
  }

  if (state.phase === PHASE.IDLE) {
    return startPhase(PHASE.FOCUS);
  }

  const { phase: nextPhase, completedFocusSessions } = getNextPhase({
    phase: state.phase,
    completedFocusSessions: state.completedFocusSessions || 0,
    sessionsBeforeLongBreak: settings.sessionsBeforeLongBreak,
  });
  return startPhase(nextPhase, { completedFocusSessions });
}

/** Add the configured snooze time to the current (running or just-ended) timer. */
async function snooze() {
  const settings = await getSettings();
  const state = await getState();
  const addMs = settings.snoozeMinutes * MS_PER_MINUTE;

  const base = state.phase === PHASE.IDLE ? { ...state, phase: PHASE.SHORT_BREAK } : state;
  const remaining = computeRemainingMs(base, Date.now());
  const newRemaining = remaining + addMs;

  const next = {
    ...base,
    status: STATUS.RUNNING,
    endTime: Date.now() + newRemaining,
    remainingMs: null,
    phaseDurationMs: Math.max(Number(base.phaseDurationMs) || 0, newRemaining),
  };
  await saveState(next);
  await scheduleAlarms(next);
  await clearNotification();
  await refreshBadge();
  return getStatusSnapshot();
}

/* ------------------------------------------------------------------ */
/* Phase completion                                                   */
/* ------------------------------------------------------------------ */

// Keyboard shortcuts declared in manifest "commands".
if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener((command) => {
    (async () => {
      const state = await getState();
      if (command === 'toggle-timer') {
        if (state.status === STATUS.RUNNING) await pauseTimer();
        else if (state.status === STATUS.PAUSED) await resumeTimer();
        else await startPhase();
      } else if (command === 'reset-timer') {
        await resetTimer();
      } else if (command === 'skip-phase') {
        await skipPhase();
      }
    })().catch((e) => console.error('[MindfulBreak] command error:', e));
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_PHASE_END) {
    onPhaseEnd().catch((e) => console.error('[MindfulBreak] phase end error:', e));
  } else if (alarm.name === ALARM_TICK) {
    refreshBadge().catch(() => {});
  }
});

async function onPhaseEnd() {
  const settings = await getSettings();
  const state = await getState();
  if (state.status === STATUS.IDLE) return;

  const finishedPhase = state.phase;

  // Record the completed phase.
  const stats = await getStats();
  await saveStats(recordSessionCompletion(stats, finishedPhase, state.phaseDurationMs));

  // Determine what comes next.
  const { phase: nextPhase, completedFocusSessions } = getNextPhase({
    phase: finishedPhase,
    completedFocusSessions: state.completedFocusSessions || 0,
    sessionsBeforeLongBreak: settings.sessionsBeforeLongBreak,
  });

  await notifyPhaseEnd(finishedPhase, settings);

  const autoStart = isBreakPhase(nextPhase) ? settings.autoStartBreaks : settings.autoStartFocus;

  if (autoStart) {
    await startPhase(nextPhase, { completedFocusSessions });
  } else {
    // Park the queued phase in an idle state so the popup can offer it.
    await saveState({
      ...DEFAULT_STATE,
      phase: nextPhase,
      status: STATUS.IDLE,
      phaseDurationMs: getPhaseDurationMs(nextPhase, settings),
      completedFocusSessions,
    });
    await clearAlarms();
    await refreshBadge();
  }
}

/* ------------------------------------------------------------------ */
/* Notifications + sound                                              */
/* ------------------------------------------------------------------ */

async function notifyPhaseEnd(finishedPhase, settings) {
  const quiet =
    settings.quietHoursEnabled &&
    isWithinQuietHours(new Date(), settings.quietStart, settings.quietEnd);

  if (settings.soundEnabled && !quiet) {
    await playChime(settings.soundVolume).catch(() => {});
  }
  if (!settings.notificationsEnabled || quiet) return;

  let title;
  let message;
  const buttons = [];

  if (finishedPhase === PHASE.FOCUS) {
    const activity = pickBreakActivity();
    title = '🌿 Time for a break!';
    message = `${activity.icon} ${activity.text}`;
    buttons.push({ title: 'Start break' }, { title: `Snooze ${settings.snoozeMinutes}m` });
  } else {
    title = '⏰ Break over';
    message = 'Ready to focus again? Let’s get back to it.';
    buttons.push({ title: 'Start focus' }, { title: 'Dismiss' });
  }

  await createNotification({
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title,
    message,
    priority: 2,
    requireInteraction: true,
    buttons,
  });
}

function createNotification(options) {
  return new Promise((resolve) => {
    try {
      chrome.notifications.create(NOTIFICATION_ID, options, (id) => {
        if (chrome.runtime.lastError) {
          console.warn('[MindfulBreak] notification:', chrome.runtime.lastError.message);
        }
        resolve(id);
      });
    } catch (e) {
      console.warn('[MindfulBreak] notification threw:', e);
      resolve(null);
    }
  });
}

function clearNotification() {
  return new Promise((resolve) => {
    try {
      chrome.notifications.clear(NOTIFICATION_ID, () => resolve());
    } catch {
      resolve();
    }
  });
}

// Button 0 starts the queued phase; button 1 snoozes (after focus) or dismisses.
chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (notificationId !== NOTIFICATION_ID) return;
  (async () => {
    await clearNotification();
    const state = await getState();
    if (buttonIndex === 0) {
      await startPhase(); // start the suggested/queued phase
    } else if (buttonIndex === 1) {
      // Snooze only makes sense when a break is queued (i.e. focus just ended).
      if (isBreakPhase(state.phase)) {
        await snooze();
      }
    }
  })().catch((e) => console.error('[MindfulBreak] button click:', e));
});

chrome.notifications.onClicked.addListener((notificationId) => {
  if (notificationId === NOTIFICATION_ID) clearNotification();
});

/* ------------------------------------------------------------------ */
/* Offscreen audio                                                    */
/* ------------------------------------------------------------------ */

let creatingOffscreen = null;

async function ensureOffscreenDocument() {
  if (!chrome.offscreen) return false;
  try {
    if (await chrome.offscreen.hasDocument()) return true;
  } catch {
    /* hasDocument unsupported on older builds — fall through to create */
  }
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['AUDIO_PLAYBACK'],
      justification: 'Play a short chime when a focus or break session ends.',
    });
  }
  try {
    await creatingOffscreen;
  } catch (e) {
    if (!String(e).includes('single offscreen')) console.warn('[MindfulBreak] offscreen:', e);
  } finally {
    creatingOffscreen = null;
  }
  return true;
}

async function playChime(volume) {
  if (!(await ensureOffscreenDocument())) return;
  chrome.runtime.sendMessage({ target: 'offscreen', command: 'playChime', volume });
}

/* ------------------------------------------------------------------ */
/* Badge                                                              */
/* ------------------------------------------------------------------ */

async function refreshBadge() {
  const settings = await getSettings();
  const state = await getState();

  if (!settings.showBadge || state.status === STATUS.IDLE) {
    await setBadge('', '#0d9488');
    return;
  }
  if (state.status === STATUS.PAUSED) {
    await setBadge('||', '#64748b');
    return;
  }
  const remaining = computeRemainingMs(state, Date.now());
  const minutes = Math.ceil(remaining / MS_PER_MINUTE);
  const text = minutes >= 1 ? String(minutes) : '<1';
  const color = isBreakPhase(state.phase) ? '#0ea5e9' : '#0d9488';
  await setBadge(text, color);
}

function setBadge(text, color) {
  return new Promise((resolve) => {
    try {
      chrome.action.setBadgeBackgroundColor({ color }, () => {
        chrome.action.setBadgeText({ text: String(text) }, () => resolve());
      });
    } catch {
      resolve();
    }
  });
}

/* ------------------------------------------------------------------ */
/* Alarms                                                             */
/* ------------------------------------------------------------------ */

async function scheduleAlarms(state) {
  await clearAlarms();
  if (state.status !== STATUS.RUNNING || typeof state.endTime !== 'number') return;
  chrome.alarms.create(ALARM_PHASE_END, { when: state.endTime });
  chrome.alarms.create(ALARM_TICK, { periodInMinutes: 1 });
}

function clearAlarms() {
  return Promise.all([
    new Promise((r) => chrome.alarms.clear(ALARM_PHASE_END, () => r())),
    new Promise((r) => chrome.alarms.clear(ALARM_TICK, () => r())),
  ]);
}

async function reconcileOnResume() {
  const state = await getState();
  if (state.status === STATUS.RUNNING && typeof state.endTime === 'number') {
    if (state.endTime <= Date.now()) await onPhaseEnd();
    else await scheduleAlarms(state);
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

/** The phase a fresh "start" should run, given the current state. */
function suggestedPhase(state) {
  return state.phase === PHASE.IDLE ? PHASE.FOCUS : state.phase;
}

async function getStatusSnapshot() {
  const settings = await getSettings();
  const state = await getState();
  const now = Date.now();
  const remainingMs = computeRemainingMs(state, now);
  const suggested = suggestedPhase(state);

  return {
    settings,
    state,
    now,
    remainingMs,
    phase: state.phase,
    status: state.status,
    label: phaseLabel(state.status === STATUS.IDLE ? suggested : state.phase),
    suggestedPhase: suggested,
    display: formatDuration(remainingMs),
    completedFocusSessions: state.completedFocusSessions || 0,
  };
}

function stringifyError(error) {
  if (!error) return 'Unknown error';
  return error.message ? error.message : String(error);
}
