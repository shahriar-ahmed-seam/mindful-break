// popup.js — Mindful Break popup UI controller.

import { PHASE, STATUS } from './lib/defaults.js';
import {
  formatDuration,
  progressFraction,
  phaseLabel,
  computeRemainingMs,
  getDayStats,
  computeStreak,
  formatHumanDuration,
  isBreakPhase,
  pickBreakActivity,
  getPhaseDurationMs,
} from './lib/core.js';

const RING_CIRCUMFERENCE = 2 * Math.PI * 88; // r = 88

// DOM references
const el = {
  body: document.body,
  phaseTabs: [...document.querySelectorAll('.phase-tab')],
  ringProgress: document.querySelector('.ring__progress'),
  phaseLabel: document.getElementById('phaseLabel'),
  timeDisplay: document.getElementById('timeDisplay'),
  statusHint: document.getElementById('statusHint'),
  sessionDots: document.getElementById('sessionDots'),
  primaryBtn: document.getElementById('primaryBtn'),
  skipBtn: document.getElementById('skipBtn'),
  resetBtn: document.getElementById('resetBtn'),
  tip: document.getElementById('tip'),
  tipIcon: document.getElementById('tipIcon'),
  tipText: document.getElementById('tipText'),
  todaySessions: document.getElementById('todaySessions'),
  todayFocus: document.getElementById('todayFocus'),
  streak: document.getElementById('streak'),
  goalText: document.getElementById('goalText'),
  goalFill: document.getElementById('goalFill'),
  openOptions: document.getElementById('openOptions'),
  footerOptions: document.getElementById('footerOptions'),
  footerStats: document.getElementById('footerStats'),
};

let snapshot = null; // latest status snapshot from the service worker
let selectedPhase = PHASE.FOCUS; // phase the user has selected via tabs
let tickHandle = null;

el.ringProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);

/* --------------------------- messaging --------------------------- */

function send(command, payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ command, payload }, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(response || { ok: false });
      }
    });
  });
}

/* --------------------------- rendering --------------------------- */

function applyTheme(theme) {
  el.body.dataset.theme = theme || 'auto';
}

function activePhaseForDisplay() {
  if (!snapshot) return selectedPhase;
  if (snapshot.status !== STATUS.IDLE) return snapshot.phase;
  return selectedPhase;
}

function renderTabs() {
  const phase = activePhaseForDisplay();
  for (const tab of el.phaseTabs) {
    const selected = tab.dataset.phase === phase;
    tab.setAttribute('aria-selected', String(selected));
  }
  // Tabs are disabled while a timer is actively running/paused.
  const locked = snapshot && snapshot.status !== STATUS.IDLE;
  for (const tab of el.phaseTabs) tab.disabled = Boolean(locked);
}

function renderSessionDots() {
  if (!snapshot) return;
  const total = snapshot.settings.sessionsBeforeLongBreak;
  const done = snapshot.completedFocusSessions % total;
  // When exactly a multiple (long break just earned) show all filled.
  const filled = snapshot.completedFocusSessions > 0 && done === 0 ? total : done;
  el.sessionDots.innerHTML = '';
  for (let i = 0; i < total; i += 1) {
    const dot = document.createElement('span');
    dot.className = 'dot' + (i < filled ? ' filled' : '');
    el.sessionDots.appendChild(dot);
  }
}

function renderRing(remainingMs, totalMs) {
  const progress = progressFraction(remainingMs, totalMs);
  const offset = RING_CIRCUMFERENCE * (1 - progress);
  el.ringProgress.style.strokeDashoffset = String(offset);
}

function renderTip() {
  const phase = activePhaseForDisplay();
  const running = snapshot && snapshot.status === STATUS.RUNNING;
  if (isBreakPhase(phase) && running) {
    const activity = pickBreakActivity(snapshot.completedFocusSessions);
    el.tipIcon.textContent = activity.icon;
    el.tipText.textContent = activity.text;
    el.tip.hidden = false;
  } else {
    el.tip.hidden = true;
  }
}

function renderControls() {
  if (!snapshot) return;
  const { status } = snapshot;
  if (status === STATUS.RUNNING) {
    el.primaryBtn.textContent = 'Pause';
    el.statusHint.textContent = 'In progress';
  } else if (status === STATUS.PAUSED) {
    el.primaryBtn.textContent = 'Resume';
    el.statusHint.textContent = 'Paused';
  } else {
    el.primaryBtn.textContent = 'Start';
    el.statusHint.textContent = phaseHintForIdle();
  }
}

function phaseHintForIdle() {
  const phase = activePhaseForDisplay();
  if (phase === PHASE.FOCUS) return 'Ready to focus';
  if (phase === PHASE.SHORT_BREAK) return 'Take a short break';
  if (phase === PHASE.LONG_BREAK) return 'Enjoy a long break';
  return 'Ready to start';
}

function currentTotalMs() {
  const phase = activePhaseForDisplay();
  if (snapshot && snapshot.status !== STATUS.IDLE) {
    return snapshot.state.phaseDurationMs || getPhaseDurationMs(phase, snapshot.settings);
  }
  return getPhaseDurationMs(phase, snapshot ? snapshot.settings : undefined);
}

function currentRemainingMs() {
  if (!snapshot) return 0;
  if (snapshot.status === STATUS.RUNNING) {
    return computeRemainingMs(snapshot.state, Date.now());
  }
  if (snapshot.status === STATUS.PAUSED) {
    return Math.max(0, snapshot.state.remainingMs || 0);
  }
  // Idle: show the full duration of the selected/queued phase.
  return currentTotalMs();
}

function renderTimer() {
  const phase = activePhaseForDisplay();
  el.body.dataset.phase = phase;
  el.phaseLabel.textContent = phaseLabel(phase);

  const remaining = currentRemainingMs();
  const total = currentTotalMs();
  el.timeDisplay.textContent = formatDuration(remaining);
  renderRing(remaining, total);
}

function renderStats(stats) {
  const today = getDayStats(stats);
  el.todaySessions.textContent = String(today.focusSessions);
  el.todayFocus.textContent = formatHumanDuration(today.focusMs);
  el.streak.textContent = String(computeStreak(stats));

  const goal = snapshot ? snapshot.settings.dailyGoalSessions : 8;
  el.goalText.textContent = `${today.focusSessions} / ${goal}`;
  const pct = Math.min(100, Math.round((today.focusSessions / goal) * 100));
  el.goalFill.style.width = `${pct}%`;
}

function renderAll() {
  if (!snapshot) return;
  applyTheme(snapshot.settings.theme);
  renderTabs();
  renderControls();
  renderTimer();
  renderSessionDots();
  renderTip();
}

/* --------------------------- ticking ----------------------------- */

function startTicking() {
  stopTicking();
  tickHandle = setInterval(() => {
    if (!snapshot || snapshot.status !== STATUS.RUNNING) return;
    const remaining = computeRemainingMs(snapshot.state, Date.now());
    el.timeDisplay.textContent = formatDuration(remaining);
    renderRing(remaining, currentTotalMs());
    if (remaining <= 0) {
      // Phase likely ended; re-sync with the service worker.
      refresh();
    }
  }, 250);
}

function stopTicking() {
  if (tickHandle) clearInterval(tickHandle);
  tickHandle = null;
}

/* --------------------------- actions ----------------------------- */

async function refresh() {
  const res = await send('getStatus');
  if (res && res.ok) {
    snapshot = res;
    if (snapshot.status === STATUS.IDLE) {
      // Reflect the suggested next phase in the tab selection.
      selectedPhase = snapshot.suggestedPhase || PHASE.FOCUS;
    }
    renderAll();
  }
  const statsRes = await send('getStats');
  if (statsRes && statsRes.ok) renderStats(statsRes.stats);
}

async function onPrimary() {
  if (!snapshot) return;
  if (snapshot.status === STATUS.RUNNING) {
    snapshot = await send('pause');
  } else if (snapshot.status === STATUS.PAUSED) {
    snapshot = await send('resume');
  } else {
    snapshot = await send('start', { phase: selectedPhase });
  }
  renderAll();
  await refresh();
}

async function onSkip() {
  const res = await send('skip');
  if (res && res.blocked) {
    el.statusHint.textContent = 'Strict mode: finish your focus first';
    return;
  }
  await refresh();
}

async function onReset() {
  await send('reset');
  await refresh();
}

function selectPhase(phase) {
  if (snapshot && snapshot.status !== STATUS.IDLE) return; // locked while running
  selectedPhase = phase;
  renderAll();
}

function openOptions() {
  if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
  else window.open(chrome.runtime.getURL('options.html'));
}

function openStats() {
  window.open(chrome.runtime.getURL('options.html#stats'));
}

/* --------------------------- wiring ------------------------------ */

el.primaryBtn.addEventListener('click', onPrimary);
el.skipBtn.addEventListener('click', onSkip);
el.resetBtn.addEventListener('click', onReset);
el.openOptions.addEventListener('click', openOptions);
el.footerOptions.addEventListener('click', openOptions);
el.footerStats.addEventListener('click', openStats);

for (const tab of el.phaseTabs) {
  tab.addEventListener('click', () => selectPhase(tab.dataset.phase));
}

// Keyboard: space toggles the timer.
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    onPrimary();
  }
});

// React to background state changes (e.g. phase ended while popup open).
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.state || changes.settings || changes.stats)) {
    refresh();
  }
});

startTicking();
refresh();
