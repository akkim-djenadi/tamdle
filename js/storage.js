import { MAX_ATTEMPTS } from './game.js';

const STORAGE_PREFIX = 'tamdle-montpellier:v1';
export const CONSENT_KEY = `${STORAGE_PREFIX}:rgpd-consent`;
export const THEME_KEY = `${STORAGE_PREFIX}:theme`;
export const SEEN_RULES_KEY = `${STORAGE_PREFIX}:seen-rules`;
export const CONSENT_TTL_MS = 180 * 86_400_000; // 6 mois (recommandation CNIL)

function getStorage(customStorage) {
  if (customStorage) return customStorage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function getConsentRecord(customStorage, now = Date.now()) {
  const store = getStorage(customStorage);
  if (!store) return null;
  try {
    const raw = store.getItem(CONSENT_KEY);
    if (!raw) return null;
    if (raw === 'accepted' || raw === 'essential') {
      return { choice: raw, updatedAt: now };
    }
    const parsed = JSON.parse(raw);
    if (!parsed || (parsed.choice !== 'accepted' && parsed.choice !== 'essential')) {
      return null;
    }
    const updatedAt = Number(parsed.updatedAt || 0);
    if (!updatedAt || now - updatedAt > CONSENT_TTL_MS) {
      store.removeItem(CONSENT_KEY);
      return null;
    }
    return { choice: parsed.choice, updatedAt };
  } catch {
    return null;
  }
}

export function getConsent(customStorage, now = Date.now()) {
  return getConsentRecord(customStorage, now)?.choice ?? null;
}

export function setConsent(choice, customStorage, now = Date.now()) {
  const store = getStorage(customStorage);
  if (!store) return;
  try {
    store.setItem(CONSENT_KEY, JSON.stringify({ choice, updatedAt: now }));
    if (choice === 'essential') {
      clearGameplayData(store);
    }
  } catch {
    // ignore
  }
}

export function isPersistenceAllowed(customStorage, now = Date.now()) {
  // Strict opt-in: only persist optional stats/daily history/theme once user explicitly accepts
  return getConsent(customStorage, now) === 'accepted';
}

export function hasSeenRules(customStorage) {
  const store = getStorage(customStorage);
  if (!store) return false;
  try {
    return store.getItem(SEEN_RULES_KEY) === '1';
  } catch {
    return false;
  }
}

export function markRulesSeen(customStorage) {
  const store = getStorage(customStorage);
  if (!store) return;
  try {
    store.setItem(SEEN_RULES_KEY, '1');
  } catch {
    // ignore
  }
}

export function clearGameplayData(customStorage) {
  const store = getStorage(customStorage);
  if (!store || typeof store.length !== 'number') return;
  try {
    const keysToRemove = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(`${STORAGE_PREFIX}:`) && k !== CONSENT_KEY && k !== SEEN_RULES_KEY) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      store.removeItem(k);
    }
  } catch {
    // ignore
  }
}

export function loadTheme(customStorage) {
  const store = getStorage(customStorage);
  if (store) {
    try {
      const saved = store.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function saveTheme(theme, customStorage) {
  if (!isPersistenceAllowed(customStorage)) return;
  const store = getStorage(customStorage);
  if (!store) return;
  try {
    store.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

function previousDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d - 1));
  const py = utc.getUTCFullYear();
  const pm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(utc.getUTCDate()).padStart(2, '0');
  return `${py}-${pm}-${pd}`;
}

export function createDefaultStats() {
  return {
    played: 0,
    won: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastCompletedDate: null,
    lastWonDate: null,
    distribution: Array.from({ length: MAX_ATTEMPTS }, () => 0)
  };
}

export function loadStats(mode, customStorage) {
  if (!isPersistenceAllowed(customStorage)) return createDefaultStats();
  const store = getStorage(customStorage);
  if (!store) return createDefaultStats();
  try {
    const raw = store.getItem(`${STORAGE_PREFIX}:stats:${mode}`);
    if (!raw) return createDefaultStats();
    const parsed = JSON.parse(raw);
    return {
      ...createDefaultStats(),
      ...parsed,
      distribution:
        Array.isArray(parsed.distribution) && parsed.distribution.length === MAX_ATTEMPTS
          ? parsed.distribution
          : Array.from({ length: MAX_ATTEMPTS }, () => 0)
    };
  } catch {
    return createDefaultStats();
  }
}

export function saveStats(mode, stats, customStorage) {
  if (!isPersistenceAllowed(customStorage)) return;
  const store = getStorage(customStorage);
  if (!store) return;
  try {
    store.setItem(`${STORAGE_PREFIX}:stats:${mode}`, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordGameOutcome(mode, { dateKey, won, attemptsCount }, customStorage) {
  const stats = loadStats(mode, customStorage);
  if (stats.lastCompletedDate === dateKey) {
    return stats;
  }

  stats.played += 1;
  stats.lastCompletedDate = dateKey;

  if (won) {
    stats.won += 1;
    const yesterday = previousDateKey(dateKey);
    if (stats.lastWonDate === yesterday) {
      stats.currentStreak += 1;
    } else {
      stats.currentStreak = 1;
    }
    stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
    stats.lastWonDate = dateKey;
    if (attemptsCount >= 1 && attemptsCount <= MAX_ATTEMPTS) {
      stats.distribution[attemptsCount - 1] += 1;
    }
  } else {
    stats.currentStreak = 0;
  }

  saveStats(mode, stats, customStorage);
  return stats;
}

export function loadDailyState(mode, dateKey, customStorage) {
  const empty = {
    dateKey,
    mode,
    attempts: [],
    status: 'playing'
  };
  if (!isPersistenceAllowed(customStorage)) return empty;
  const store = getStorage(customStorage);
  if (!store) return empty;

  try {
    const raw = store.getItem(`${STORAGE_PREFIX}:daily:${mode}:${dateKey}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.attempts)) return empty;
    return {
      dateKey,
      mode,
      attempts: parsed.attempts,
      status: parsed.status || 'playing'
    };
  } catch {
    return empty;
  }
}

export function saveDailyState(mode, dateKey, state, customStorage) {
  if (!isPersistenceAllowed(customStorage)) return;
  const store = getStorage(customStorage);
  if (!store) return;
  try {
    store.setItem(
      `${STORAGE_PREFIX}:daily:${mode}:${dateKey}`,
      JSON.stringify({
        dateKey,
        mode,
        attempts: state.attempts,
        status: state.status
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}
