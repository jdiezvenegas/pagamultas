import { createSeedState } from '../data/seedData';
import type { AppState } from '../types/finance';

const STORAGE_KEY = 'cuotaclara_state_v1';

/**
 * Local persistence repository.
 * Designed as an isolated adapter so remote server persistence can be plugged in seamlessly.
 */
export function loadAppState(): AppState {
  if (typeof window === 'undefined') {
    return createSeedState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || !Array.isArray(parsed.groups) || parsed.groups.length === 0) {
      return createSeedState();
    }
    return parsed;
  } catch {
    return createSeedState();
  }
}

export function saveAppState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function resetAppState(): AppState {
  const seed = createSeedState();
  saveAppState(seed);
  return seed;
}
