import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  enumerateValidRoutes,
  evaluateGuess,
  formatShareText,
  getDailyRoute,
  getPuzzleNumber,
  getRouteForDate,
  isAccessibleDate,
  listAvailableDates,
  validateGuess
} from '../js/game.js';
import { analyzeSchedule, regenerateSingleDay } from '../js/scheduler.js';
import {
  CONSENT_TTL_MS,
  getConsent,
  hasSeenRules,
  isPersistenceAllowed,
  loadStats,
  markRulesSeen,
  recordGameOutcome,
  setConsent
} from '../js/storage.js';
import { isAdsConfigured } from '../js/ads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const networkPath = path.resolve(__dirname, '../network.json');
const schedulePath = path.resolve(__dirname, '../schedule.json');
const network = JSON.parse(await fs.readFile(networkPath, 'utf-8'));
const schedule = JSON.parse(await fs.readFile(schedulePath, 'utf-8'));

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test('network.json (GTFS Open Data) contient 5 tramways, 10 bus/BusTram et 30 pôles valides', () => {
  const trams = network.lines.filter((l) => l.type === 'tram');
  const buses = network.lines.filter((l) => l.type === 'bus');

  assert.equal(trams.length, 5);
  assert.deepEqual(
    trams.map((t) => t.id),
    ['T1', 'T2', 'T3', 'T4', 'T5']
  );
  assert.equal(buses.length, 10);
  assert.equal(network.hubs.length, 30);

  const lineIds = new Set(network.lines.map((l) => l.id));
  const hubIds = new Set();
  const hubsPerLine = new Map([...lineIds].map((id) => [id, 0]));

  for (const line of network.lines) {
    assert.match(line.color, /^#[0-9A-Fa-f]{6}$/);
    assert.match(line.textColor, /^#[0-9A-Fa-f]{6}$/);
  }

  for (const hub of network.hubs) {
    assert.ok(!hubIds.has(hub.id), `Doublon de pôle : ${hub.id}`);
    hubIds.add(hub.id);
    assert.ok(hub.lines.length >= 2, `Le pôle ${hub.name} doit croiser au moins 2 lignes`);
    assert.ok(Array.isArray(hub.gtfsStopIds) && hub.gtfsStopIds.length >= 1);
    for (const lineId of hub.lines) {
      assert.ok(lineIds.has(lineId), `Ligne inconnue ${lineId} sur ${hub.name}`);
      hubsPerLine.set(lineId, hubsPerLine.get(lineId) + 1);
    }
  }

  for (const [lineId, count] of hubsPerLine.entries()) {
    assert.ok(count >= 2, `La ligne ${lineId} doit desservir au moins 2 pôles (actuel: ${count})`);
  }
});

test('schedule.json programme 6 mois (183 jours) sans doublons ni trajets invalides', () => {
  assert.equal(schedule.meta.totalDays, 183);
  assert.equal(Object.keys(schedule.days).length, 183);

  const tramReport = analyzeSchedule(network, schedule, 'tram');
  const mtpReport = analyzeSchedule(network, schedule, 'montpellierain');

  assert.equal(tramReport.uniqueCount, 183);
  assert.equal(tramReport.invalidCount, 0);
  assert.equal(tramReport.backToBackHubRepeats, 0);

  assert.equal(mtpReport.uniqueCount, 183);
  assert.equal(mtpReport.invalidCount, 0);
  assert.equal(mtpReport.backToBackHubRepeats, 0);

  // Verify getRouteForDate resolves scheduled route first
  const day1 = '2026-12-13';
  assert.deepEqual(getRouteForDate(network, 'tram', day1, schedule), schedule.days[day1].tram);
  assert.deepEqual(
    getRouteForDate(network, 'montpellierain', day1, schedule),
    schedule.days[day1].montpellierain
  );

  // Verify single-day regeneration returns a valid distinct route
  const replacement = regenerateSingleDay(network, schedule, day1, 'tram', 42);
  assert.equal(validateGuess(replacement, network, 'tram').valid, true);
  assert.notDeepEqual(replacement, schedule.days[day1].tram);
});

test('getDailyRoute fallback génère des trajets déterministes et valides', () => {
  const tramRoutes = enumerateValidRoutes(network, 'tram');
  const mtpRoutes = enumerateValidRoutes(network, 'montpellierain', { requireBusInMontpellierain: true });
  assert.ok(tramRoutes.length > 100);
  assert.ok(mtpRoutes.length > 500);

  const tramIds = new Set(['T1', 'T2', 'T3', 'T4', 'T5']);
  for (let day = 1; day <= 15; day += 1) {
    const dateKey = `2027-07-${String(day).padStart(2, '0')}`;
    const tramA = getDailyRoute(network, 'tram', dateKey);
    const tramB = getDailyRoute(network, 'tram', dateKey);
    assert.deepEqual(tramA, tramB);
    assert.equal(validateGuess(tramA, network, 'tram').valid, true);
    assert.ok(tramIds.has(tramA[0]) && tramIds.has(tramA[2]) && tramIds.has(tramA[4]));

    const mtp = getDailyRoute(network, 'montpellierain', dateKey);
    assert.equal(validateGuess(mtp, network, 'montpellierain').valid, true);
    assert.equal([mtp[0], mtp[2], mtp[4]].some((id) => !tramIds.has(id)), true);
  }
});

test('validateGuess bloque les correspondances impossibles et accepte les correspondances réelles GTFS', () => {
  // Valid Tram route: T1 -> Corum -> T2 -> Rondelet -> T4
  assert.equal(
    validateGuess(['T1', 'corum', 'T2', 'rondelet', 'T4'], network, 'tram').valid,
    true
  );

  // Valid T5 Tram route: T1 -> Albert 1er -> T5 -> Gambetta -> T3
  assert.equal(
    validateGuess(['T1', 'albert-1er', 'T5', 'gambetta', 'T3'], network, 'tram').valid,
    true
  );

  // Invalid Hub 1: Comédie does not serve T3
  const err1 = validateGuess(['T1', 'comedie', 'T3', 'rives-du-lez', 'T4'], network, 'tram');
  assert.equal(err1.valid, false);
  assert.equal(err1.code, 'INVALID_TRANSFER_1');
  assert.match(err1.reason, /Comédie/);

  // Invalid Hub 2: Sabines only serves T2 in Tram mode
  const err2 = validateGuess(['T1', 'comedie', 'T2', 'sabines', 'T3'], network, 'tram');
  assert.equal(err2.valid, false);
  assert.equal(err2.code, 'INVALID_TRANSFER_2');
  assert.match(err2.reason, /Sabines/);

  // BusTram A valid route in Montpelliérain mode, rejected in Tram mode
  const bustramRoute = ['T2', 'notre-dame-de-sablassou', 'BTA', 'place-de-leurope', 'T4'];
  assert.equal(validateGuess(bustramRoute, network, 'tram').valid, false);
  assert.equal(validateGuess(bustramRoute, network, 'montpellierain').valid, true);

  // La Ronde (B15) + B16 valid route
  const busRoute = ['B15', 'sabines', 'T2', 'charles-de-gaulle', 'B16'];
  assert.equal(validateGuess(busRoute, network, 'montpellierain').valid, true);
});

test('evaluateGuess gère correctement vert, jaune, gris et doublons', () => {
  const target = ['T1', 'corum', 'T2', 'rondelet', 'T4'];
  assert.deepEqual(evaluateGuess(target, target), [
    'correct',
    'correct',
    'correct',
    'correct',
    'correct'
  ]);
  assert.deepEqual(
    evaluateGuess(['T1', 'comedie', 'T2', 'gare-saint-roch', 'T1'], target),
    ['correct', 'absent', 'correct', 'absent', 'absent']
  );
  assert.deepEqual(
    evaluateGuess(['T4', 'rondelet', 'T1', 'corum', 'T2'], target),
    ['present', 'present', 'present', 'present', 'present']
  );
});

test('recordGameOutcome et RGPD respectent le consentement opt-in et expiration 6 mois CNIL', () => {
  const store = createMemoryStorage();
  const t0 = Date.UTC(2026, 11, 14, 12, 0, 0);

  // Strict opt-in: nothing persisted before explicit acceptance
  assert.equal(isPersistenceAllowed(store, t0), false);
  recordGameOutcome('tram', { dateKey: '2026-12-13', won: true, attemptsCount: 3 }, store);
  assert.equal(loadStats('tram', store).played, 0);

  // After explicit acceptance
  setConsent('accepted', store, t0);
  assert.equal(isPersistenceAllowed(store, t0), true);
  assert.equal(getConsent(store, t0 + CONSENT_TTL_MS - 1000), 'accepted');

  recordGameOutcome('tram', { dateKey: '2026-12-13', won: true, attemptsCount: 3 }, store);
  let stats = loadStats('tram', store);
  assert.equal(stats.currentStreak, 1);
  assert.equal(stats.maxStreak, 1);

  recordGameOutcome('tram', { dateKey: '2026-12-14', won: true, attemptsCount: 2 }, store);
  stats = loadStats('tram', store);
  assert.equal(stats.currentStreak, 2);

  // After 6 months (180 days), consent expires per CNIL recommendation
  assert.equal(getConsent(store, t0 + CONSENT_TTL_MS + 1000), null);

  // Switching to essential clears persisted stats
  setConsent('accepted', store, t0);
  recordGameOutcome('tram', { dateKey: '2026-12-15', won: true, attemptsCount: 2 }, store);
  setConsent('essential', store, t0);
  stats = loadStats('tram', store);
  assert.equal(stats.played, 0);
  assert.equal(stats.currentStreak, 0);
});

test('formatShareText génère le résumé en emojis attendu (jour et archive)', () => {
  assert.equal(getPuzzleNumber('2026-12-13'), 1);
  const share = formatShareText({
    puzzleNumber: 1,
    mode: 'tram',
    won: true,
    streak: 1,
    attempts: [
      { evaluation: ['correct', 'present', 'absent', 'correct', 'correct'] },
      { evaluation: ['correct', 'correct', 'correct', 'correct', 'correct'] }
    ]
  });
  assert.equal(share, 'Tamdle #1 - 2/6\n🟩🟨⬜🟩🟩\n🟩🟩🟩🟩🟩');

  const archiveShare = formatShareText({
    puzzleNumber: 1,
    mode: 'montpellierain',
    won: true,
    streak: 5,
    isArchive: true,
    attempts: [{ evaluation: ['correct', 'correct', 'correct', 'correct', 'correct'] }]
  });
  assert.equal(archiveShare, 'Tamdle #1 (Montpelliérain) [Archive] - 1/6\n🟩🟩🟩🟩🟩');
});

test('première visite règles et configuration Google Ads', () => {
  const store = createMemoryStorage();
  assert.equal(hasSeenRules(store), false);
  markRulesSeen(store);
  assert.equal(hasSeenRules(store), true);

  // Placeholders / disabled must not activate ads
  assert.equal(isAdsConfigured({ enabled: false, clientId: 'ca-pub-1234567890123456', slotId: '1234567890' }), false);
  assert.equal(isAdsConfigured({ enabled: true, clientId: 'ca-pub-XXXXXXXXXXXXXXXX', slotId: '1234567890' }), false);
  assert.equal(isAdsConfigured({ enabled: true, clientId: 'ca-pub-1234567890123456', slotId: '0000000000' }), false);
  assert.equal(isAdsConfigured({ enabled: true, clientId: 'ca-pub-1234567890123456', slotId: '9876543210' }), true);
});

test('listAvailableDates et isAccessibleDate gèrent les énigmes précédentes sans futur', () => {
  const days = listAvailableDates('2026-12-16');
  assert.equal(days.length, 4);
  assert.deepEqual(
    days.map((d) => ({ dateKey: d.dateKey, puzzleNumber: d.puzzleNumber, isToday: d.isToday })),
    [
      { dateKey: '2026-12-16', puzzleNumber: 4, isToday: true },
      { dateKey: '2026-12-15', puzzleNumber: 3, isToday: false },
      { dateKey: '2026-12-14', puzzleNumber: 2, isToday: false },
      { dateKey: '2026-12-13', puzzleNumber: 1, isToday: false }
    ]
  );

  assert.equal(isAccessibleDate('2026-12-13', '2026-12-16'), true);
  assert.equal(isAccessibleDate('2026-12-16', '2026-12-16'), true);
  assert.equal(isAccessibleDate('2026-12-17', '2026-12-16'), false); // future blocked
  assert.equal(isAccessibleDate('2026-12-12', '2026-12-16'), false); // pre-launch blocked
  assert.equal(isAccessibleDate('2026-02-30', '2026-12-16'), false); // invalid date blocked
});

test('fichiers SEO et GEO (JSON-LD, robots.txt, sitemap.xml, llms.txt) sont valides', async () => {
  const rootDir = path.resolve(__dirname, '..');
  const html = await fs.readFile(path.join(rootDir, 'index.html'), 'utf-8');
  const robots = await fs.readFile(path.join(rootDir, 'robots.txt'), 'utf-8');
  const sitemap = await fs.readFile(path.join(rootDir, 'sitemap.xml'), 'utf-8');
  const llms = await fs.readFile(path.join(rootDir, 'llms.txt'), 'utf-8');

  assert.match(html, /<link rel="canonical" href="https:\/\/tamdle\.fr\/" \/>/);
  assert.match(html, /property="og:image" content="https:\/\/tamdle\.fr\/og-image\.png"/);
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, 'JSON-LD manquant dans index.html');
  const jsonLd = JSON.parse(ldMatch[1]);
  assert.ok(Array.isArray(jsonLd['@graph']) && jsonLd['@graph'].length >= 4);

  assert.match(robots, /Disallow: \/thorbombino/);
  assert.match(robots, /Sitemap: https:\/\/tamdle\.fr\/sitemap\.xml/);
  assert.match(sitemap, /https:\/\/tamdle\.fr\//);
  assert.match(llms, /Destination Montpellier/);

  // Conformité LCEN & RGPD Art. 13
  assert.match(html, /Akkim Djenadi — EI Destination Montpellier/);
  assert.match(html, /Vercel Inc\./);
  assert.match(html, /https:\/\/www\.cnil\.fr/);
  assert.match(html, /6 mois \(180 jours\)/);
});
