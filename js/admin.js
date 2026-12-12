import {
  MODES,
  getAllowedLines,
  getDateKey,
  indexNetwork,
  validateGuess
} from './game.js';
import {
  analyzeSchedule,
  generateSchedule,
  regenerateSingleDay
} from './scheduler.js';

const THEME_KEY = 'tramle-montpellier:v1:theme';

const state = {
  network: null,
  schedule: null,
  linesById: new Map(),
  hubsById: new Map(),
  sortedHubs: [],
  balanceMode: 'tram',
  filterMonth: '',
  filterSearch: '',
  editing: null, // { dateKey, mode }
  toastTimer: null
};

const dom = {};

function cacheDom() {
  dom.btnTheme = document.getElementById('btn-theme-admin');
  dom.btnCopyJson = document.getElementById('btn-copy-json');
  dom.btnDownloadJson = document.getElementById('btn-download-json');
  dom.rangePill = document.getElementById('schedule-range-pill');
  dom.genStart = document.getElementById('gen-start-date');
  dom.genDays = document.getElementById('gen-days');
  dom.genSeed = document.getElementById('gen-seed');
  dom.btnRandomSeed = document.getElementById('btn-random-seed');
  dom.btnGenerateAll = document.getElementById('btn-generate-all');

  dom.kpiDays = document.getElementById('kpi-days');
  dom.kpiPeriod = document.getElementById('kpi-period');
  dom.kpiTramUnique = document.getElementById('kpi-tram-unique');
  dom.kpiTramRepeats = document.getElementById('kpi-tram-repeats');
  dom.kpiMtpUnique = document.getElementById('kpi-mtp-unique');
  dom.kpiMtpRepeats = document.getElementById('kpi-mtp-repeats');
  dom.kpiValid = document.getElementById('kpi-valid');

  dom.balanceBars = document.getElementById('balance-bars');
  dom.filterMonth = document.getElementById('filter-month');
  dom.filterSearch = document.getElementById('filter-search');
  dom.tbody = document.getElementById('schedule-tbody');

  dom.modalEdit = document.getElementById('modal-edit');
  dom.editTitle = document.getElementById('edit-title');
  dom.editSubtitle = document.getElementById('edit-subtitle');
  dom.editError = document.getElementById('edit-error');
  dom.editL1 = document.getElementById('edit-l1');
  dom.editH1 = document.getElementById('edit-h1');
  dom.editL2 = document.getElementById('edit-l2');
  dom.editH2 = document.getElementById('edit-h2');
  dom.editL3 = document.getElementById('edit-l3');
  dom.editPreview = document.getElementById('edit-preview');
  dom.btnCloseEdit = document.getElementById('btn-close-edit');
  dom.btnEditRandom = document.getElementById('btn-edit-random');
  dom.btnEditSave = document.getElementById('btn-edit-save');
  dom.toast = document.getElementById('admin-toast');
}

function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.hidden = false;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    dom.toast.hidden = true;
  }, 2600);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  dom.btnTheme.textContent = theme === 'dark' ? '☀️ Mode clair' : '🌙 Mode sombre';
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

function initTheme() {
  let theme = 'light';
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') {
      theme = saved;
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  } catch {
    // ignore
  }
  applyTheme(theme);
}

function createLinePill(line) {
  const span = document.createElement('span');
  span.className = 'tam-pill';
  span.style.backgroundColor = line.color;
  span.style.color = line.textColor;
  span.textContent = line.code;
  span.title = line.name;
  return span;
}

function renderRouteChain(route) {
  const wrap = document.createElement('div');
  wrap.className = 'route-chain';
  route.forEach((id, idx) => {
    if (idx > 0) {
      const a = document.createElement('span');
      a.className = 'arrow';
      a.textContent = '→';
      wrap.appendChild(a);
    }
    if (idx % 2 === 0) {
      const line = state.linesById.get(id);
      if (line) wrap.appendChild(createLinePill(line));
    } else {
      const hub = state.hubsById.get(id);
      const chip = document.createElement('span');
      chip.className = 'hub-chip';
      chip.textContent = hub ? hub.shortName || hub.name : id;
      chip.title = hub ? hub.name : id;
      wrap.appendChild(chip);
    }
  });
  return wrap;
}

function formatMonthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function renderAnalytics() {
  const tram = analyzeSchedule(state.network, state.schedule, 'tram');
  const mtp = analyzeSchedule(state.network, state.schedule, 'montpellierain');
  const dates = Object.keys(state.schedule.days).sort();

  dom.rangePill.textContent = `${dates.length} jours programmés`;
  dom.kpiDays.textContent = String(dates.length);
  dom.kpiPeriod.textContent = dates.length ? `${dates[0]} → ${dates[dates.length - 1]}` : '—';

  dom.kpiTramUnique.textContent = `${tram.uniqueCount}/${tram.totalDays}`;
  dom.kpiTramRepeats.textContent = `${tram.backToBackHubRepeats} répétition(s) de pôle J/J+1`;

  dom.kpiMtpUnique.textContent = `${mtp.uniqueCount}/${mtp.totalDays}`;
  dom.kpiMtpRepeats.textContent = `${mtp.backToBackHubRepeats} répétition(s) de pôle J/J+1`;

  const totalInvalid = tram.invalidCount + mtp.invalidCount;
  dom.kpiValid.textContent = totalInvalid === 0 ? '100% valide ✓' : `${totalInvalid} erreur(s)`;

  const activeStats = state.balanceMode === 'tram' ? tram : mtp;
  const maxVal = Math.max(1, ...activeStats.lineCounts.values());

  dom.balanceBars.innerHTML = '';
  for (const [lineId, count] of activeStats.lineCounts.entries()) {
    const line = state.linesById.get(lineId);
    if (!line) continue;

    const item = document.createElement('div');
    item.className = 'balance-item';

    const top = document.createElement('div');
    top.className = 'balance-top';
    top.appendChild(createLinePill(line));
    const num = document.createElement('span');
    num.textContent = `${count}×`;
    top.appendChild(num);

    const track = document.createElement('div');
    track.className = 'balance-track';
    const fill = document.createElement('div');
    fill.className = 'balance-fill';
    fill.style.backgroundColor = line.color;
    fill.style.width = `${Math.max(8, Math.round((count / maxVal) * 100))}%`;
    track.appendChild(fill);

    item.append(top, track);
    dom.balanceBars.appendChild(item);
  }
}

function populateMonthFilter() {
  const dates = Object.keys(state.schedule.days).sort();
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))];
  const prev = dom.filterMonth.value;

  dom.filterMonth.innerHTML = '<option value="">Tous les mois</option>';
  for (const ym of months) {
    const opt = document.createElement('option');
    opt.value = ym;
    opt.textContent = formatMonthLabel(ym);
    dom.filterMonth.appendChild(opt);
  }
  if (months.includes(prev)) {
    dom.filterMonth.value = prev;
  }
}

function renderTable() {
  const todayKey = getDateKey();
  const q = state.filterSearch.trim().toLowerCase();
  const dates = Object.keys(state.schedule.days).sort();

  const filtered = dates.filter((dateKey) => {
    if (state.filterMonth && !dateKey.startsWith(state.filterMonth)) return false;
    if (!q) return true;
    const entry = state.schedule.days[dateKey];
    const haystack = [
      dateKey,
      `#${entry.puzzleNumber}`,
      ...(entry.tram || []).map((id) => state.linesById.get(id)?.code || state.hubsById.get(id)?.name || id),
      ...(entry.montpellierain || []).map((id) => state.linesById.get(id)?.code || state.hubsById.get(id)?.name || id)
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  dom.tbody.innerHTML = '';
  for (const dateKey of filtered) {
    const entry = state.schedule.days[dateKey];
    const tr = document.createElement('tr');
    if (dateKey === todayKey) tr.classList.add('is-today-row');

    const tdDate = document.createElement('td');
    tdDate.className = 'date-cell';
    const dMain = document.createElement('span');
    dMain.className = 'date-main';
    dMain.textContent = dateKey;
    const dSub = document.createElement('span');
    dSub.className = 'date-sub';
    dSub.textContent = `#${entry.puzzleNumber}${dateKey === todayKey ? ' · Aujourd\'hui' : ''}`;
    tdDate.append(dMain, dSub);

    const tdTram = document.createElement('td');
    tdTram.appendChild(renderRouteChain(entry.tram));

    const tdMtp = document.createElement('td');
    tdMtp.appendChild(renderRouteChain(entry.montpellierain));

    const tdActions = document.createElement('td');
    const actWrap = document.createElement('div');
    actWrap.className = 'row-actions';

    const btnRegenTram = document.createElement('button');
    btnRegenTram.type = 'button';
    btnRegenTram.className = 'btn-mini';
    btnRegenTram.textContent = '🎲 Tram';
    btnRegenTram.title = 'Régénérer le trajet Mode Tram';
    btnRegenTram.addEventListener('click', () => {
      entry.tram = regenerateSingleDay(state.network, state.schedule, dateKey, 'tram', Math.random());
      renderAll();
      showToast(`Mode Tram régénéré pour le ${dateKey}`);
    });

    const btnEditTram = document.createElement('button');
    btnEditTram.type = 'button';
    btnEditTram.className = 'btn-mini';
    btnEditTram.textContent = '✏️ Tram';
    btnEditTram.addEventListener('click', () => openEditModal(dateKey, 'tram'));

    const btnRegenMtp = document.createElement('button');
    btnRegenMtp.type = 'button';
    btnRegenMtp.className = 'btn-mini';
    btnRegenMtp.textContent = '🎲 Bus+Tram';
    btnRegenMtp.title = 'Régénérer le trajet Mode Montpelliérain';
    btnRegenMtp.addEventListener('click', () => {
      entry.montpellierain = regenerateSingleDay(state.network, state.schedule, dateKey, 'montpellierain', Math.random());
      renderAll();
      showToast(`Mode Montpelliérain régénéré pour le ${dateKey}`);
    });

    const btnEditMtp = document.createElement('button');
    btnEditMtp.type = 'button';
    btnEditMtp.className = 'btn-mini';
    btnEditMtp.textContent = '✏️ Bus+Tram';
    btnEditMtp.addEventListener('click', () => openEditModal(dateKey, 'montpellierain'));

    actWrap.append(btnRegenTram, btnEditTram, btnRegenMtp, btnEditMtp);
    tdActions.appendChild(actWrap);

    tr.append(tdDate, tdTram, tdMtp, tdActions);
    dom.tbody.appendChild(tr);
  }
}

function renderAll() {
  populateMonthFilter();
  renderAnalytics();
  renderTable();
}

function fillSelectOptions(selectEl, items, selectedVal) {
  selectEl.innerHTML = '';
  for (const item of items) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    if (item.value === selectedVal) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

function readEditFormRoute() {
  return [dom.editL1.value, dom.editH1.value, dom.editL2.value, dom.editH2.value, dom.editL3.value];
}

function updateEditPreview() {
  if (!state.editing) return;
  const route = readEditFormRoute();
  dom.editPreview.innerHTML = '';
  dom.editPreview.appendChild(renderRouteChain(route));

  const check = validateGuess(route, state.network, state.editing.mode);
  if (check.valid) {
    dom.editError.hidden = true;
    dom.btnEditSave.disabled = false;
  } else {
    dom.editError.textContent = `⚠️ ${check.reason}`;
    dom.editError.hidden = false;
    dom.btnEditSave.disabled = true;
  }
}

function openEditModal(dateKey, mode) {
  state.editing = { dateKey, mode };
  const route = state.schedule.days[dateKey][mode];
  dom.editTitle.textContent = `Modifier · ${MODES[mode].label}`;
  dom.editSubtitle.textContent = `Date : ${dateKey} (Puzzle #${state.schedule.days[dateKey].puzzleNumber})`;

  const lineOptions = getAllowedLines(state.network, mode).map((l) => ({
    value: l.id,
    label: `${l.code} — ${l.name}`
  }));
  const hubOptions = state.sortedHubs.map((h) => ({
    value: h.id,
    label: `${h.name} (${h.lines.map((id) => state.linesById.get(id)?.code || id).join(', ')})`
  }));

  fillSelectOptions(dom.editL1, lineOptions, route[0]);
  fillSelectOptions(dom.editH1, hubOptions, route[1]);
  fillSelectOptions(dom.editL2, lineOptions, route[2]);
  fillSelectOptions(dom.editH2, hubOptions, route[3]);
  fillSelectOptions(dom.editL3, lineOptions, route[4]);

  updateEditPreview();
  dom.modalEdit.hidden = false;
}

function closeEditModal() {
  state.editing = null;
  dom.modalEdit.hidden = true;
}

function exportScheduleJson() {
  state.schedule.meta.generatedAt = new Date().toISOString();
  return `${JSON.stringify(state.schedule, null, 2)}\n`;
}

function bindEvents() {
  dom.btnTheme.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  dom.btnRandomSeed.addEventListener('click', () => {
    dom.genSeed.value = `tramle-mtp-${Math.random().toString(36).slice(2, 8)}`;
  });

  dom.btnGenerateAll.addEventListener('click', () => {
    const startDate = dom.genStart.value || '2026-12-13';
    const days = Number(dom.genDays.value || 183);
    const seed = dom.genSeed.value.trim() || 'tramle-mtp-6mois-2026';
    state.schedule = generateSchedule(state.network, { startDate, days, seed });
    renderAll();
    showToast(`Calendrier de ${days} jours régénéré (0 répétition) !`);
  });

  dom.btnDownloadJson.addEventListener('click', () => {
    const blob = new Blob([exportScheduleJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'schedule.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('schedule.json téléchargé — prêt à pousser sur GitHub !');
  });

  dom.btnCopyJson.addEventListener('click', async () => {
    const text = exportScheduleJson();
    try {
      await navigator.clipboard.writeText(text);
      showToast('JSON de schedule.json copié !');
    } catch {
      showToast('Utilisez le bouton Télécharger schedule.json.');
    }
  });

  document.querySelectorAll('[data-balance-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.balanceMode = btn.dataset.balanceMode;
      document.querySelectorAll('[data-balance-mode]').forEach((b) =>
        b.classList.toggle('is-active', b === btn)
      );
      renderAnalytics();
    });
  });

  dom.filterMonth.addEventListener('change', (e) => {
    state.filterMonth = e.target.value;
    renderTable();
  });

  dom.filterSearch.addEventListener('input', (e) => {
    state.filterSearch = e.target.value;
    renderTable();
  });

  [dom.editL1, dom.editH1, dom.editL2, dom.editH2, dom.editL3].forEach((sel) => {
    sel.addEventListener('change', updateEditPreview);
  });

  dom.btnEditRandom.addEventListener('click', () => {
    if (!state.editing) return;
    const fresh = regenerateSingleDay(
      state.network,
      state.schedule,
      state.editing.dateKey,
      state.editing.mode,
      Math.random()
    );
    dom.editL1.value = fresh[0];
    dom.editH1.value = fresh[1];
    dom.editL2.value = fresh[2];
    dom.editH2.value = fresh[3];
    dom.editL3.value = fresh[4];
    updateEditPreview();
  });

  dom.btnEditSave.addEventListener('click', () => {
    if (!state.editing) return;
    const route = readEditFormRoute();
    const check = validateGuess(route, state.network, state.editing.mode);
    if (!check.valid) {
      updateEditPreview();
      return;
    }
    state.schedule.days[state.editing.dateKey][state.editing.mode] = route;
    const savedDate = state.editing.dateKey;
    closeEditModal();
    renderAll();
    showToast(`Trajet du ${savedDate} mis à jour !`);
  });

  dom.btnCloseEdit.addEventListener('click', closeEditModal);
  dom.modalEdit.addEventListener('click', (e) => {
    if (e.target === dom.modalEdit) closeEditModal();
  });
}

async function init() {
  cacheDom();
  initTheme();
  bindEvents();

  const [netRes, schedRes] = await Promise.all([
    fetch('./network.json'),
    fetch('./schedule.json')
  ]);
  state.network = await netRes.json();
  const { linesById, hubsById } = indexNetwork(state.network);
  state.linesById = linesById;
  state.hubsById = hubsById;
  state.sortedHubs = [...state.network.hubs].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  if (schedRes.ok) {
    state.schedule = await schedRes.json();
    dom.genStart.value = state.schedule.meta?.startDate || '2026-12-13';
    dom.genSeed.value = state.schedule.meta?.seed || 'tramle-mtp-6mois-2026';
  } else {
    state.schedule = generateSchedule(state.network);
  }

  renderAll();
}

init();
