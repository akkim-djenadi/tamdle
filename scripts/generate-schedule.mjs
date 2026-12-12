import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeSchedule, generateSchedule } from '../js/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const network = JSON.parse(await fs.readFile(path.join(rootDir, 'network.json'), 'utf-8'));

const startDate = process.argv[2] || '2026-12-13';
const days = Number(process.argv[3] || 183); // 6 mois complets
const seed = process.argv[4] || 'tramle-mtp-6mois-2026';

const schedule = generateSchedule(network, { startDate, days, seed });
await fs.writeFile(
  path.join(rootDir, 'schedule.json'),
  `${JSON.stringify(schedule, null, 2)}\n`,
  'utf-8'
);

const tramStats = analyzeSchedule(network, schedule, 'tram');
const mtpStats = analyzeSchedule(network, schedule, 'montpellierain');

console.log(`Generated schedule.json: ${schedule.meta.startDate} -> ${schedule.meta.endDate} (${schedule.meta.totalDays} days)`);
console.log(
  `Mode Tram: ${tramStats.uniqueCount}/${tramStats.totalDays} uniques, ${tramStats.invalidCount} invalides, ${tramStats.backToBackHubRepeats} répétitions de pôle J/J+1`
);
console.log('  Lines:', Object.fromEntries(tramStats.lineCounts));
console.log(
  `Mode Montpelliérain: ${mtpStats.uniqueCount}/${mtpStats.totalDays} uniques, ${mtpStats.invalidCount} invalides, ${mtpStats.backToBackHubRepeats} répétitions de pôle J/J+1`
);
console.log('  Lines:', Object.fromEntries(mtpStats.lineCounts));
