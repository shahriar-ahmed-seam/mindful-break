// lib/storage.js
// Thin promise-based wrappers around chrome.storage.local plus typed helpers
// for the three persisted records: settings, state and stats.

import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
  DEFAULT_STATE,
  DEFAULT_STATS,
} from './defaults.js';
import { validateSettings } from './core.js';

/**
 * Read keys from chrome.storage.local.
 * @param {string|string[]|object} keys
 * @returns {Promise<object>}
 */
export function getLocal(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(keys, (items) => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message));
      else resolve(items);
    });
  });
}

/**
 * Write an object into chrome.storage.local.
 * @param {object} items
 * @returns {Promise<void>}
 */
export function setLocal(items) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(items, () => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message));
      else resolve();
    });
  });
}

/** @returns {Promise<typeof DEFAULT_SETTINGS>} */
export async function getSettings() {
  const { [STORAGE_KEYS.SETTINGS]: stored } = await getLocal(STORAGE_KEYS.SETTINGS);
  return validateSettings(stored || {});
}

/**
 * Merge and persist settings, returning the validated result.
 * @param {object} patch
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function saveSettings(patch) {
  const current = await getSettings();
  const next = validateSettings(patch || {}, current);
  await setLocal({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

/** @returns {Promise<typeof DEFAULT_STATE>} */
export async function getState() {
  const { [STORAGE_KEYS.STATE]: stored } = await getLocal(STORAGE_KEYS.STATE);
  return { ...DEFAULT_STATE, ...(stored || {}) };
}

/**
 * @param {object} state
 * @returns {Promise<object>}
 */
export async function saveState(state) {
  const next = { ...DEFAULT_STATE, ...(state || {}) };
  await setLocal({ [STORAGE_KEYS.STATE]: next });
  return next;
}

/** @returns {Promise<typeof DEFAULT_STATS>} */
export async function getStats() {
  const { [STORAGE_KEYS.STATS]: stored } = await getLocal(STORAGE_KEYS.STATS);
  return { ...DEFAULT_STATS, byDate: {}, ...(stored || {}) };
}

/**
 * @param {object} stats
 * @returns {Promise<object>}
 */
export async function saveStats(stats) {
  await setLocal({ [STORAGE_KEYS.STATS]: stats });
  return stats;
}
