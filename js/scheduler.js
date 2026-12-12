import {
  enumerateValidRoutes,
  getAllowedLines,
  getPuzzleNumber,
  validateGuess
} from './game.js';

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

export function addDays(dateKey, offsetDays) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const ny = utc.getUTCFullYear();
  const nm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(utc.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function routeKey(route) {
  return route.join('>');
}

function scoreCandidate(route, { recentRoutes, lineCounts, hubCounts, busIds, mode, rng }) {
  const [l1, h1, l2, h2, l3] = route;
  let score = 100;

  // Prefer 3 distinct lines rather than A -> H1 -> B -> H2 -> A loops
  if (l1 !== l3) {
    score += 18;
  } else {
    score -= 10;
  }

  // In Montpelliérain mode, favor interesting mixes (1-2 buses, sometimes 3)
  if (mode === 'montpellierain') {
    const busCount = [l1, l2, l3].filter((id) => busIds.has(id)).length;
    if (busCount === 1) score += 10;
    if (busCount === 2) score += 16;
    if (busCount === 3) score += 6;
  }

  // Strong cooldown against repeating lines/hubs from recent days
  const weights = [42, 24, 14, 8, 4];
  for (let age = 0; age < recentRoutes.length && age < weights.length; age += 1) {
    const prev = recentRoutes[recentRoutes.length - 1 - age];
    const w = weights[age];
    const prevLines = new Set([prev[0], prev[2], prev[4]]);
    const prevHubs = new Set([prev[1], prev[3]]);

    if (prev[0] === l1) score -= w * 0.8;
    if (prev[2] === l2) score -= w * 0.8;
    if (prev[4] === l3) score -= w * 0.8;
    if (prevLines.has(l1)) score -= w * 0.35;
    if (prevLines.has(l2)) score -= w * 0.35;
    if (prevLines.has(l3)) score -= w * 0.35;
    if (prevHubs.has(h1)) score -= w * 1.1;
    if (prevHubs.has(h2)) score -= w * 1.1;
  }

  // Global balance: reward under-used lines and hubs so every part of Montpellier shines
  const avgLineUsage = (lineCounts.get(l1) + lineCounts.get(l2) + lineCounts.get(l3)) / 3;
  const avgHubUsage = (hubCounts.get(h1) + hubCounts.get(h2)) / 2;
  score -= avgLineUsage * 3.8;
  score -= avgHubUsage * 4.5;

  // Small deterministic jitter for natural variety among top candidates
  score += rng() * 14;
  return score;
}

export function pickAntiRepetitionRoute({
  candidates,
  usedKeys,
  recentRoutes,
  lineCounts,
  hubCounts,
  busIds,
  mode,
  rng
}) {
  // Sample a diverse subset when candidate pool is large (fast in both Node and browser)
  const poolSize = candidates.length;
  const sampleTarget = Math.min(poolSize, 260);
  let bestRoute = null;
  let bestScore = -Infinity;

  if (poolSize <= sampleTarget) {
    for (let i = 0; i < poolSize; i += 1) {
      const route = candidates[i];
      if (usedKeys.has(routeKey(route))) continue;
      const s = scoreCandidate(route, { recentRoutes, lineCounts, hubCounts, busIds, mode, rng });
      if (s > bestScore) {
        bestScore = s;
        bestRoute = route;
      }
    }
  } else {
    let checked = 0;
    let guard = 0;
    while (checked < sampleTarget && guard < sampleTarget * 4) {
      guard += 1;
      const idx = Math.floor(rng() * poolSize);
      const route = candidates[idx];
      if (usedKeys.has(routeKey(route))) continue;
      checked += 1;
      const s = scoreCandidate(route, { recentRoutes, lineCounts, hubCounts, busIds, mode, rng });
      if (s > bestScore) {
        bestScore = s;
        bestRoute = route;
      }
    }
  }

  if (!bestRoute) {
    // Fallback if all routes were somehow exhausted
    bestRoute = candidates[Math.floor(rng() * candidates.length)];
  }
  return bestRoute;
}

/**
 * Generates a curated multi-month daily schedule (default: 183 days = 6 months)
 * for both Mode Tram and Mode Montpelliérain with zero duplicates & anti-repetition balancing.
 */
export function generateSchedule(
  network,
  { startDate = '2026-12-13', days = 183, seed = 'tamdle-mtp-6mois-2026' } = {}
) {
  const rng = mulberry32(fnv1aHash(String(seed)));
  const busIds = new Set(network.lines.filter((l) => l.type === 'bus').map((l) => l.id));

  const modes = ['tram', 'montpellierain'];
  const stateByMode = {};

  for (const mode of modes) {
    const candidates = enumerateValidRoutes(network, mode, {
      requireBusInMontpellierain: true
    });
    const allowedLines = getAllowedLines(network, mode);
    stateByMode[mode] = {
      candidates,
      usedKeys: new Set(),
      recentRoutes: [],
      lineCounts: new Map(allowedLines.map((l) => [l.id, 0])),
      hubCounts: new Map(network.hubs.map((h) => [h.id, 0]))
    };
  }

  const scheduleDays = {};

  for (let i = 0; i < days; i += 1) {
    const dateKey = addDays(startDate, i);
    const entry = {
      puzzleNumber: getPuzzleNumber(dateKey)
    };

    for (const mode of modes) {
      const mState = stateByMode[mode];
      const chosen = pickAntiRepetitionRoute({
        candidates: mState.candidates,
        usedKeys: mState.usedKeys,
        recentRoutes: mState.recentRoutes,
        lineCounts: mState.lineCounts,
        hubCounts: mState.hubCounts,
        busIds,
        mode,
        rng
      });

      entry[mode] = chosen;
      mState.usedKeys.add(routeKey(chosen));
      mState.recentRoutes.push(chosen);
      if (mState.recentRoutes.length > 6) mState.recentRoutes.shift();

      for (const lId of [chosen[0], chosen[2], chosen[4]]) {
        mState.lineCounts.set(lId, (mState.lineCounts.get(lId) || 0) + 1);
      }
      for (const hId of [chosen[1], chosen[3]]) {
        mState.hubCounts.set(hId, (mState.hubCounts.get(hId) || 0) + 1);
      }
    }

    scheduleDays[dateKey] = entry;
  }

  const endDate = addDays(startDate, days - 1);

  return {
    meta: {
      version: '1.0.0',
      generatedAt: new Date().toISOString(),
      seed: String(seed),
      startDate,
      endDate,
      totalDays: days,
      networkVersion: network.metadata?.version || '2026.2-gtfs'
    },
    days: scheduleDays
  };
}

/**
 * Picks a fresh replacement route for one specific day & mode while avoiding
 * duplicates across the schedule and consecutive-day repetition.
 */
export function regenerateSingleDay(network, schedule, dateKey, mode, salt = Date.now()) {
  const candidates = enumerateValidRoutes(network, mode, {
    requireBusInMontpellierain: true
  });
  const allowedLines = getAllowedLines(network, mode);
  const busIds = new Set(network.lines.filter((l) => l.type === 'bus').map((l) => l.id));

  const usedKeys = new Set();
  const lineCounts = new Map(allowedLines.map((l) => [l.id, 0]));
  const hubCounts = new Map(network.hubs.map((h) => [h.id, 0]));

  const sortedDates = Object.keys(schedule.days).sort();
  for (const d of sortedDates) {
    const r = schedule.days[d]?.[mode];
    if (!r) continue;
    usedKeys.add(routeKey(r));
    if (d !== dateKey) {
      for (const lId of [r[0], r[2], r[4]]) {
        lineCounts.set(lId, (lineCounts.get(lId) || 0) + 1);
      }
      for (const hId of [r[1], r[3]]) {
        hubCounts.set(hId, (hubCounts.get(hId) || 0) + 1);
      }
    }
  }

  const idx = sortedDates.indexOf(dateKey);
  const recentRoutes = [];
  for (let offset = -2; offset <= 2; offset += 1) {
    if (offset === 0) continue;
    const neighborDate = sortedDates[idx + offset];
    const r = neighborDate ? schedule.days[neighborDate]?.[mode] : null;
    if (r) recentRoutes.push(r);
  }

  const rng = mulberry32(fnv1aHash(`${dateKey}:${mode}:${salt}`));
  return pickAntiRepetitionRoute({
    candidates,
    usedKeys,
    recentRoutes,
    lineCounts,
    hubCounts,
    busIds,
    mode,
    rng
  });
}

export function analyzeSchedule(network, schedule, mode) {
  const dates = Object.keys(schedule.days || {}).sort();
  const uniqueRoutes = new Set();
  const lineCounts = new Map(getAllowedLines(network, mode).map((l) => [l.id, 0]));
  const hubCounts = new Map(network.hubs.map((h) => [h.id, 0]));
  let invalidCount = 0;
  let backToBackHubRepeats = 0;
  let prevHubs = new Set();

  for (const d of dates) {
    const route = schedule.days[d]?.[mode];
    if (!route) continue;
    if (!validateGuess(route, network, mode).valid) {
      invalidCount += 1;
    }
    uniqueRoutes.add(routeKey(route));
    for (const lId of [route[0], route[2], route[4]]) {
      lineCounts.set(lId, (lineCounts.get(lId) || 0) + 1);
    }
    for (const hId of [route[1], route[3]]) {
      hubCounts.set(hId, (hubCounts.get(hId) || 0) + 1);
      if (prevHubs.has(hId)) backToBackHubRepeats += 1;
    }
    prevHubs = new Set([route[1], route[3]]);
  }

  return {
    totalDays: dates.length,
    uniqueCount: uniqueRoutes.size,
    duplicateCount: dates.length - uniqueRoutes.size,
    invalidCount,
    backToBackHubRepeats,
    lineCounts,
    hubCounts
  };
}
