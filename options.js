// options.js — Mindful Break settings & statistics controller.

import { DEFAULT_SETTINGS, STORAGE_KEYS, DEFAULT_STATS } from './lib/defaults.js';
import { getSettings, saveSettings, getStats, setLocal } from './lib/storage.js';
import {
  validateSettings,
  getDayStats,
  computeStreak,
  formatHumanDuration,
  todayKey,
} from './lib/core.js';

/* Field definitions: id -> { type } so we can read/write generically. */
const NUMBER_FIELDS = [
  'focusMinutes',
  'shortBreakMinutes',
  'longBreakMinutes',
  'sessionsBeforeLongBreak',
  'snoozeMinutes',
  'dailyGoalSessions',
];
const BOOL_FIELDS = [
  'autoStartBreaks',
  'autoStartFocus',
  'strictMode',
  'notificationsEnabled',
  'soundEnabled',
  'quietHoursEnabled',
  'showBadge',
];
const STRING_FIELDS = ['theme', 'quietStart', 'quietEnd'];
const RANGE_FIELDS = ['soundVolume'];

const $ = (id) => document.getElementById(id);
const toast = $('savedToast');
let toastTimer = null;
let currentSettings = { ...DEFAULT_SETTINGS };

/* ----------------------------- theme ----------------------------- */

function applyTheme(theme) {
  document.body.dataset.theme = theme || 'auto';
}

/* --------------------------- load/save --------------------------- */

function fillForm(settings) {
  for (const id of NUMBER_FIELDS) if ($(id)) $(id).value = settings[id];
  for (const id of RANGE_FIELDS) if ($(id)) $(id).value = settings[id];
  for (const id of BOOL_FIELDS) if ($(id)) $(id).checked = Boolean(settings[id]);
  for (const id of STRING_FIELDS) if ($(id)) $(id).value = settings[id];
}

function readForm() {
  const patch = {};
  for (const id of NUMBER_FIELDS) if ($(id)) patch[id] = parseFloat($(id).value);
  for (const id of RANGE_FIELDS) if ($(id)) patch[id] = parseFloat($(id).value);
  for (const id of BOOL_FIELDS) if ($(id)) patch[id] = $(id).checked;
  for (const id of STRING_FIELDS) if ($(id)) patch[id] = $(id).value;
  return patch;
}

function showToast(text = 'Saved') {
  toast.textContent = text;
  toast.hidden = false;
  toast.style.opacity = '1';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => {
      toast.hidden = true;
    }, 300);
  }, 1400);
}

async function persist() {
  const validated = validateSettings(readForm(), currentSettings);
  currentSettings = await saveSettings(validated);
  // Re-fill so clamped values are reflected back to the user.
  fillForm(currentSettings);
  applyTheme(currentSettings.theme);
  notifyBackground();
  showToast();
}

function notifyBackground() {
  chrome.runtime.sendMessage({ command: 'settingsChanged' }, () => {
    // Swallow lastError if the worker is asleep; it re-reads on wake.
    void chrome.runtime.lastError;
  });
}

/* --------------------------- statistics -------------------------- */

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function renderStats(stats) {
  const today = getDayStats(stats);
  $('statToday').textContent = String(today.focusSessions);
  $('statTodayFocus').textContent = formatHumanDuration(today.focusMs);
  $('statStreak').textContent = String(computeStreak(stats));
  $('statTotal').textContent = String(stats.totalFocusSessions || 0);
  $('statTotalFocus').textContent = formatHumanDuration(stats.totalFocusMs || 0);
  $('statBreaks').textContent = String(stats.totalBreaks || 0);
  renderChart(stats);
}

function renderChart(stats) {
  const chart = $('chart');
  chart.innerHTML = '';
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = todayKey(d);
    const day = getDayStats(stats, key);
    days.push({ label: DAY_LABELS[d.getDay()], count: day.focusSessions });
  }
  const max = Math.max(1, ...days.map((d) => d.count));
  for (const d of days) {
    const col = document.createElement('div');
    col.className = 'chart__col';
    const pct = Math.round((d.count / max) * 100);

    const count = document.createElement('span');
    count.className = 'chart__count';
    count.textContent = String(d.count);

    const bar = document.createElement('div');
    bar.className = 'chart__bar';
    bar.style.height = `${Math.max(pct, d.count > 0 ? 8 : 2)}%`;
    bar.title = `${d.count} session${d.count === 1 ? '' : 's'}`;

    const label = document.createElement('span');
    label.className = 'chart__day';
    label.textContent = d.label;

    col.append(count, bar, label);
    chart.appendChild(col);
  }
}

async function refreshStats() {
  const stats = await getStats();
  renderStats(stats);
}

/* ----------------------------- tabs ------------------------------ */

function switchTab(name) {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.setAttribute('aria-selected', String(tab.dataset.tab === name));
  }
  for (const panel of document.querySelectorAll('.panel')) {
    panel.hidden = panel.id !== `panel-${name}`;
  }
  if (name === 'stats') refreshStats();
  if (history.replaceState) history.replaceState(null, '', `#${name}`);
}

/* ----------------------------- reset ----------------------------- */

async function resetSettings() {
  if (!confirm('Reset all settings to their defaults?')) return;
  currentSettings = await saveSettings({ ...DEFAULT_SETTINGS });
  fillForm(currentSettings);
  applyTheme(currentSettings.theme);
  notifyBackground();
  showToast('Settings reset');
}

async function resetStats() {
  if (!confirm('Permanently delete all statistics? This cannot be undone.')) return;
  await setLocal({ [STORAGE_KEYS.STATS]: { ...DEFAULT_STATS, byDate: {} } });
  await refreshStats();
  showToast('Statistics cleared');
}

/* ----------------------------- wiring ---------------------------- */

function wire() {
  // Auto-save on any change to a settings input.
  for (const id of [...NUMBER_FIELDS, ...RANGE_FIELDS, ...STRING_FIELDS]) {
    if ($(id)) $(id).addEventListener('change', persist);
  }
  for (const id of BOOL_FIELDS) {
    if ($(id)) $(id).addEventListener('change', persist);
  }

  $('testSound').addEventListener('click', () => {
    const volume = parseFloat($('soundVolume').value);
    chrome.runtime.sendMessage({ command: 'testSound', payload: { volume } }, () => void chrome.runtime.lastError);
  });

  $('resetSettings').addEventListener('click', resetSettings);
  $('resetStats').addEventListener('click', resetStats);

  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  }

  // Live-update stats if another surface changes them.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.stats) refreshStats();
  });
}

/* ----------------------------- init ------------------------------ */

async function init() {
  currentSettings = await getSettings();
  fillForm(currentSettings);
  applyTheme(currentSettings.theme);
  wire();

  const manifest = chrome.runtime.getManifest();
  if ($('version')) $('version').textContent = manifest.version;

  const hash = (location.hash || '').replace('#', '');
  switchTab(['settings', 'stats', 'about'].includes(hash) ? hash : 'settings');
}

init();
