export const MAX_ATTEMPTS = 6;
export const SLOT_COUNT = 5;
export const LAUNCH_DATE_KEY = '2026-12-13';

export const MODES = {
  tram: {
    id: 'tram',
    label: 'Mode Tram',
    shortLabel: 'Tram',
    description: 'Lignes T1 à T5 uniquement'
  },
  montpellierain: {
    id: 'montpellierain',
    label: 'Mode Montpelliérain',
    shortLabel: 'Montpelliérain',
    description: 'Tramways T1–T5 + Bus majeurs TaM'
  }
};

export function getDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPuzzleNumber(dateKey = getDateKey()) {
  const [y1, m1, d1] = LAUNCH_DATE_KEY.split('-').map(Number);
  const [y2, m2, d2] = dateKey.split('-').map(Number);
  const utcLaunch = Date.UTC(y1, m1 - 1, d1);
  const utcCurrent = Date.UTC(y2, m2 - 1, d2);
  const diffDays = Math.floor((utcCurrent - utcLaunch) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export function isValidDateKey(dateKey) {
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() + 1 === m &&
    dt.getUTCDate() === d
  );
}

export function isAccessibleDate(dateKey, todayKey = getDateKey(), launchDateKey = LAUNCH_DATE_KEY) {
  if (!isValidDateKey(dateKey)) return false;
  return dateKey >= launchDateKey && dateKey <= todayKey;
}

/**
 * Returns all playable dates from todayKey down to launchDateKey (newest first).
 * Never exposes future dates.
 */
export function listAvailableDates(todayKey = getDateKey(), launchDateKey = LAUNCH_DATE_KEY) {
  const effectiveToday = todayKey < launchDateKey ? launchDateKey : todayKey;
  const [y1, m1, d1] = launchDateKey.split('-').map(Number);
  const [y2, m2, d2] = effectiveToday.split('-').map(Number);
  const utcStart = Date.UTC(y1, m1 - 1, d1);
  const utcEnd = Date.UTC(y2, m2 - 1, d2);
  const totalDays = Math.floor((utcEnd - utcStart) / 86_400_000) + 1;

  const list = [];
  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    const dt = new Date(utcStart + offset * 86_400_000);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    const dateKey = `${y}-${m}-${d}`;
    list.push({
      dateKey,
      puzzleNumber: offset + 1,
      isToday: dateKey === effectiveToday
    });
  }
  return list;
}

export function formatFrenchDate(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

export function getAllowedLines(network, mode) {
  if (mode === 'tram') {
    return network.lines.filter((line) => line.type === 'tram');
  }
  return network.lines;
}

export function indexNetwork(network) {
  const linesById = new Map(network.lines.map((line) => [line.id, line]));
  const hubsById = new Map(network.hubs.map((hub) => [hub.id, hub]));
  return { linesById, hubsById };
}

function fnv1aHash(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates all valid 5-element journeys: [L1, H1, L2, H2, L3]
 * Constraints:
 * - L1, L2, L3 are allowed in the selected mode
 * - L1 !== L2 and L2 !== L3 (real transfers)
 * - H1 !== H2 (distinct interchange hubs)
 * - H1 serves both L1 and L2
 * - H2 serves both L2 and L3
 * - In 'montpellierain' mode, daily target prefers journeys with at least one bus line
 */
export function enumerateValidRoutes(network, mode, { requireBusInMontpellierain = false } = {}) {
  const allowedLines = getAllowedLines(network, mode);
  const allowedLineIds = new Set(allowedLines.map((l) => l.id));
  const busLineIds = new Set(network.lines.filter((l) => l.type === 'bus').map((l) => l.id));

  // Precompute allowed lines per hub
  const hubAllowedLines = network.hubs.map((hub) => ({
    id: hub.id,
    lines: hub.lines.filter((id) => allowedLineIds.has(id))
  })).filter((h) => h.lines.length >= 2);

  // Map lineId -> list of hubs serving it (that have >= 2 allowed lines)
  const hubsByLine = new Map();
  for (const hub of hubAllowedLines) {
    for (const lineId of hub.lines) {
      if (!hubsByLine.has(lineId)) hubsByLine.set(lineId, []);
      hubsByLine.get(lineId).push(hub);
    }
  }

  const routes = [];
  for (const h1 of hubAllowedLines) {
    for (const l1 of h1.lines) {
      for (const l2 of h1.lines) {
        if (l1 === l2) continue;
        const h2Candidates = hubsByLine.get(l2) || [];
        for (const h2 of h2Candidates) {
          if (h2.id === h1.id) continue;
          for (const l3 of h2.lines) {
            if (l3 === l2) continue;
            if (
              requireBusInMontpellierain &&
              mode === 'montpellierain' &&
              !busLineIds.has(l1) &&
              !busLineIds.has(l2) &&
              !busLineIds.has(l3)
            ) {
              continue;
            }
            routes.push([l1, h1.id, l2, h2.id, l3]);
          }
        }
      }
    }
  }

  return routes;
}

export function getDailyRoute(network, mode, dateKey = getDateKey()) {
  const routes = enumerateValidRoutes(network, mode, { requireBusInMontpellierain: true });
  if (routes.length === 0) {
    throw new Error(`Aucun trajet valide disponible pour le mode ${mode}`);
  }
  const seed = fnv1aHash(`tamdle-montpellier:v1:${dateKey}:${mode}`);
  const rng = mulberry32(seed);
  const index = Math.floor(rng() * routes.length);
  return routes[index];
}

/**
 * Resolves the route of the day: uses the curated 6-month schedule.json when available
 * and valid, falling back seamlessly to deterministic daily generation.
 */
export function getRouteForDate(network, mode, dateKey = getDateKey(), schedule = null) {
  const scheduledRoute = schedule?.days?.[dateKey]?.[mode];
  if (Array.isArray(scheduledRoute) && validateGuess(scheduledRoute, network, mode).valid) {
    return scheduledRoute;
  }
  return getDailyRoute(network, mode, dateKey);
}

function formatLineLabel(line) {
  if (!line) return '?';
  return line.type === 'tram' ? line.code : line.name;
}

/**
 * Validates a 5-slot player guess before consuming an attempt.
 * Returns { valid: true } or { valid: false, code, reason, invalidSlots }.
 */
export function validateGuess(guess, network, mode) {
  if (!Array.isArray(guess) || guess.length !== SLOT_COUNT) {
    return {
      valid: false,
      code: 'INCOMPLETE',
      reason: 'Complétez les 5 étapes du trajet avant de valider.',
      invalidSlots: [0, 1, 2, 3, 4]
    };
  }

  const missingSlots = [];
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    if (!guess[i]) missingSlots.push(i);
  }
  if (missingSlots.length > 0) {
    return {
      valid: false,
      code: 'INCOMPLETE',
      reason: 'Complétez les 5 étapes du trajet avant de valider.',
      invalidSlots: missingSlots
    };
  }

  const [l1Id, h1Id, l2Id, h2Id, l3Id] = guess;
  const { linesById, hubsById } = indexNetwork(network);
  const allowedIds = new Set(getAllowedLines(network, mode).map((l) => l.id));

  const l1 = linesById.get(l1Id);
  const l2 = linesById.get(l2Id);
  const l3 = linesById.get(l3Id);
  const h1 = hubsById.get(h1Id);
  const h2 = hubsById.get(h2Id);

  if (!l1 || !allowedIds.has(l1Id)) {
    return {
      valid: false,
      code: 'DISALLOWED_LINE',
      reason: `Ligne 1 invalide pour le ${MODES[mode].label}.`,
      invalidSlots: [0]
    };
  }
  if (!l2 || !allowedIds.has(l2Id)) {
    return {
      valid: false,
      code: 'DISALLOWED_LINE',
      reason: `Ligne 2 invalide pour le ${MODES[mode].label}.`,
      invalidSlots: [2]
    };
  }
  if (!l3 || !allowedIds.has(l3Id)) {
    return {
      valid: false,
      code: 'DISALLOWED_LINE',
      reason: `Ligne 3 invalide pour le ${MODES[mode].label}.`,
      invalidSlots: [4]
    };
  }
  if (!h1) {
    return {
      valid: false,
      code: 'UNKNOWN_HUB',
      reason: 'Pôle 1 inconnu sur le réseau TaM.',
      invalidSlots: [1]
    };
  }
  if (!h2) {
    return {
      valid: false,
      code: 'UNKNOWN_HUB',
      reason: 'Pôle 2 inconnu sur le réseau TaM.',
      invalidSlots: [3]
    };
  }

  if (l1Id === l2Id) {
    return {
      valid: false,
      code: 'SAME_CONSECUTIVE_LINE',
      reason: `Correspondance inutile : Ligne 1 et Ligne 2 sont identiques (${formatLineLabel(l1)}).`,
      invalidSlots: [0, 2]
    };
  }

  if (l2Id === l3Id) {
    return {
      valid: false,
      code: 'SAME_CONSECUTIVE_LINE',
      reason: `Correspondance inutile : Ligne 2 et Ligne 3 sont identiques (${formatLineLabel(l2)}).`,
      invalidSlots: [2, 4]
    };
  }

  if (h1Id === h2Id) {
    return {
      valid: false,
      code: 'SAME_HUB',
      reason: `Trajet impossible : les deux pôles d'échange doivent être différents (${h1.name}).`,
      invalidSlots: [1, 3]
    };
  }

  // Verify real transfer at Hub 1 (must connect L1 and L2)
  const h1HasL1 = h1.lines.includes(l1Id);
  const h1HasL2 = h1.lines.includes(l2Id);
  if (!h1HasL1 || !h1HasL2) {
    const missingNames = [];
    if (!h1HasL1) missingNames.push(formatLineLabel(l1));
    if (!h1HasL2) missingNames.push(formatLineLabel(l2));
    const verb = missingNames.length > 1 ? 'ne desservent pas' : 'ne dessert pas';
    return {
      valid: false,
      code: 'INVALID_TRANSFER_1',
      reason: `Correspondance impossible à ${h1.name} : ${missingNames.join(' et ')} ${verb} ce pôle.`,
      invalidSlots: [0, 1, 2]
    };
  }

  // Verify real transfer at Hub 2 (must connect L2 and L3)
  const h2HasL2 = h2.lines.includes(l2Id);
  const h2HasL3 = h2.lines.includes(l3Id);
  if (!h2HasL2 || !h2HasL3) {
    const missingNames = [];
    if (!h2HasL2) missingNames.push(formatLineLabel(l2));
    if (!h2HasL3) missingNames.push(formatLineLabel(l3));
    const verb = missingNames.length > 1 ? 'ne desservent pas' : 'ne dessert pas';
    return {
      valid: false,
      code: 'INVALID_TRANSFER_2',
      reason: `Correspondance impossible à ${h2.name} : ${missingNames.join(' et ')} ${verb} ce pôle.`,
      invalidSlots: [2, 3, 4]
    };
  }

  return { valid: true };
}

/**
 * Exact Wordle two-pass evaluation with duplicate handling.
 * Returns array of 5 statuses: 'correct' | 'present' | 'absent'
 */
export function evaluateGuess(guess, target) {
  const result = new Array(SLOT_COUNT).fill('absent');
  const remaining = new Map();

  // Pass 1: exact matches
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    if (guess[i] === target[i]) {
      result[i] = 'correct';
    } else {
      const targetVal = target[i];
      remaining.set(targetVal, (remaining.get(targetVal) || 0) + 1);
    }
  }

  // Pass 2: present in wrong position
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    if (result[i] === 'correct') continue;
    const guessVal = guess[i];
    const count = remaining.get(guessVal) || 0;
    if (count > 0) {
      result[i] = 'present';
      remaining.set(guessVal, count - 1);
    }
  }

  return result;
}

export function isWinningEvaluation(evaluation) {
  return Array.isArray(evaluation) && evaluation.length === SLOT_COUNT && evaluation.every((s) => s === 'correct');
}

export function computeEntityHints(attempts) {
  // Priority: correct > present > absent
  const rank = { absent: 1, present: 2, correct: 3 };
  const hints = new Map();

  for (const attempt of attempts) {
    for (let i = 0; i < attempt.guess.length; i += 1) {
      const id = attempt.guess[i];
      const status = attempt.evaluation[i];
      const prev = hints.get(id);
      if (!prev || rank[status] > rank[prev]) {
        hints.set(id, status);
      }
    }
  }
  return hints;
}

export function formatShareText({
  puzzleNumber,
  mode,
  attempts,
  won,
  maxAttempts = MAX_ATTEMPTS,
  streak = 0,
  isArchive = false
}) {
  const score = won ? `${attempts.length}/${maxAttempts}` : `X/${maxAttempts}`;
  const modeSuffix = mode === 'tram' ? '' : ' (Montpelliérain)';
  const archiveSuffix = isArchive ? ' [Archive]' : '';
  const streakPart = !isArchive && streak > 1 ? ` 🔥${streak}` : '';
  const emojiMap = {
    correct: '🟩',
    present: '🟨',
    absent: '⬜'
  };

  const rows = attempts.map((attempt) =>
    attempt.evaluation.map((status) => emojiMap[status] || '⬜').join('')
  );

  return [`Tamdle #${puzzleNumber}${modeSuffix}${archiveSuffix} - ${score}${streakPart}`, ...rows].join('\n');
}
