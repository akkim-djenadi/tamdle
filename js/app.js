import {
  MAX_ATTEMPTS,
  MODES,
  SLOT_COUNT,
  computeEntityHints,
  evaluateGuess,
  formatFrenchDate,
  formatShareText,
  getAllowedLines,
  getDateKey,
  getPuzzleNumber,
  getRouteForDate,
  indexNetwork,
  isAccessibleDate,
  isWinningEvaluation,
  listAvailableDates,
  validateGuess
} from './game.js';
import {
  CONSENT_TTL_MS,
  clearGameplayData,
  getConsent,
  getConsentRecord,
  hasSeenRules,
  loadDailyState,
  loadStats,
  loadTheme,
  markRulesSeen,
  recordGameOutcome,
  saveDailyState,
  saveTheme,
  setConsent
} from './storage.js';
import { syncGoogleAds } from './ads.js';

const SLOT_META = [
  { type: 'line', title: 'Choisissez la Ligne 1', short: 'L1' },
  { type: 'hub', title: "Choisissez le Pôle d'échange 1", short: 'Pôle 1' },
  { type: 'line', title: 'Choisissez la Ligne 2', short: 'L2' },
  { type: 'hub', title: "Choisissez le Pôle d'échange 2", short: 'Pôle 2' },
  { type: 'line', title: 'Choisissez la Ligne 3', short: 'L3' }
];

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const state = {
  network: null,
  schedule: null,
  linesById: new Map(),
  hubsById: new Map(),
  sortedHubs: [],
  todayKey: getDateKey(),
  dateKey: getDateKey(),
  puzzleNumber: 1,
  mode: 'tram',
  archiveFilter: 'all',
  daily: null,
  stats: null,
  targetRoute: null,
  currentGuess: [null, null, null, null, null],
  activeSlot: 0,
  hubSearchQuery: '',
  networkSearchQuery: '',
  invalidSlots: [],
  lastRevealedRow: -1,
  toastTimer: null
};

const dom = {};

function cacheDom() {
  dom.puzzleBadge = document.getElementById('puzzle-badge');
  dom.headerStreak = document.getElementById('header-streak');
  dom.btnArchives = document.getElementById('btn-archives');
  dom.btnTheme = document.getElementById('btn-theme');
  dom.themeIcon = document.getElementById('theme-icon');
  dom.tabTram = document.getElementById('tab-tram');
  dom.tabMontpellierain = document.getElementById('tab-montpellierain');
  dom.archiveBanner = document.getElementById('archive-banner');
  dom.archiveBannerLabel = document.getElementById('archive-banner-label');
  dom.btnArchivePick = document.getElementById('btn-archive-pick');
  dom.btnArchiveToday = document.getElementById('btn-archive-today');
  dom.feedbackBanner = document.getElementById('feedback-banner');
  dom.gameBoard = document.getElementById('game-board');
  dom.resultCard = document.getElementById('result-card');
  dom.resultBadge = document.getElementById('result-badge');
  dom.resultAttempts = document.getElementById('result-attempts');
  dom.resultSubtitle = document.getElementById('result-subtitle');
  dom.resultRoute = document.getElementById('result-route');
  dom.btnShare = document.getElementById('btn-share');
  dom.btnSwitchOtherMode = document.getElementById('btn-switch-other-mode');
  dom.btnResultArchives = document.getElementById('btn-result-archives');
  dom.sharePreview = document.getElementById('share-preview');

  dom.selectorDock = document.getElementById('selector-dock');
  dom.stepIndicator = document.getElementById('step-indicator');
  dom.selectorTitle = document.getElementById('selector-title');
  dom.btnClearRow = document.getElementById('btn-clear-row');
  dom.linePicker = document.getElementById('line-picker');
  dom.tramLinesGrid = document.getElementById('tram-lines-grid');
  dom.busLinesGroup = document.getElementById('bus-lines-group');
  dom.busLinesGrid = document.getElementById('bus-lines-grid');
  dom.hubPicker = document.getElementById('hub-picker');
  dom.hubSearch = document.getElementById('hub-search');
  dom.hubsGrid = document.getElementById('hubs-grid');
  dom.btnBackspace = document.getElementById('btn-backspace');
  dom.btnSubmit = document.getElementById('btn-submit');

  dom.toast = document.getElementById('toast');

  dom.btnRules = document.getElementById('btn-rules');
  dom.btnGuideArchives = document.getElementById('btn-guide-archives');
  dom.btnGuideRules = document.getElementById('btn-guide-rules');
  dom.btnGuideFaq = document.getElementById('btn-guide-faq');
  dom.btnFooterArchives = document.getElementById('btn-footer-archives');
  dom.btnFooterRules = document.getElementById('btn-footer-rules');
  dom.btnFooterFaq = document.getElementById('btn-footer-faq');
  dom.btnFooterRgpd = document.getElementById('btn-footer-rgpd');
  dom.btnFooterLegal = document.getElementById('btn-footer-legal');
  dom.btnRulesToFaq = document.getElementById('btn-rules-to-faq');
  dom.btnStats = document.getElementById('btn-stats');
  dom.btnNetwork = document.getElementById('btn-network');

  dom.modalArchives = document.getElementById('modal-archives');
  dom.archivesSummary = document.getElementById('archives-summary');
  dom.archivesList = document.getElementById('archives-list');
  dom.modalRules = document.getElementById('modal-rules');
  dom.modalFaq = document.getElementById('modal-faq');
  dom.modalRgpd = document.getElementById('modal-rgpd');
  dom.modalLegal = document.getElementById('modal-legal');
  dom.modalStats = document.getElementById('modal-stats');
  dom.modalNetwork = document.getElementById('modal-network');

  dom.rgpdBanner = document.getElementById('rgpd-banner');
  dom.adSlotWrapper = document.getElementById('ad-slot-wrapper');
  dom.adSlotHost = document.getElementById('ad-slot-host');
  dom.btnRgpdAccept = document.getElementById('btn-rgpd-accept');
  dom.btnRgpdDecline = document.getElementById('btn-rgpd-decline');
  dom.btnRgpdDetails = document.getElementById('btn-rgpd-details');
  dom.rgpdCurrentStatus = document.getElementById('rgpd-current-status');
  dom.btnRgpdModalAccept = document.getElementById('btn-rgpd-modal-accept');
  dom.btnRgpdModalEssential = document.getElementById('btn-rgpd-modal-essential');
  dom.btnRgpdClearData = document.getElementById('btn-rgpd-clear-data');

  dom.statsModeLabel = document.getElementById('stats-mode-label');
  dom.statPlayed = document.getElementById('stat-played');
  dom.statWinrate = document.getElementById('stat-winrate');
  dom.statStreak = document.getElementById('stat-streak');
  dom.statMaxStreak = document.getElementById('stat-max-streak');
  dom.statsDistribution = document.getElementById('stats-distribution');
  dom.btnStatsShare = document.getElementById('btn-stats-share');

  dom.networkSearch = document.getElementById('network-search');
  dom.networkLinesLegend = document.getElementById('network-lines-legend');
  dom.networkHubsList = document.getElementById('network-hubs-list');
}

function applyTheme(theme, persist = false) {
  document.documentElement.dataset.theme = theme;
  dom.themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
  dom.btnTheme.title = theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre';
  if (persist) {
    saveTheme(theme);
  }
}

function updateRgpdUi() {
  const record = getConsentRecord();
  const consent = record?.choice ?? null;
  dom.rgpdBanner.hidden = consent !== null;
  const expiryText = record
    ? ` (valable jusqu'au ${new Date(record.updatedAt + CONSENT_TTL_MS).toLocaleDateString('fr-FR')})`
    : '';
  if (consent === 'accepted') {
    dom.rgpdCurrentStatus.textContent = `Accepté${expiryText}`;
  } else if (consent === 'essential') {
    dom.rgpdCurrentStatus.textContent = `Essentiel uniquement${expiryText}`;
  } else {
    dom.rgpdCurrentStatus.textContent = 'En attente de votre choix';
  }
  syncGoogleAds(consent, dom.adSlotWrapper, dom.adSlotHost);
}

function createLinePill(line) {
  const pill = document.createElement('span');
  pill.className = 'tam-pill';
  pill.style.backgroundColor = line.color;
  pill.style.color = line.textColor;
  pill.textContent = line.code;
  pill.title = `${line.name} (${line.terminus})`;
  return pill;
}

function showFeedbackError(message, invalidSlots = []) {
  state.invalidSlots = invalidSlots;
  dom.feedbackBanner.textContent = `⚠️ ${message}`;
  dom.feedbackBanner.hidden = false;

  renderBoard();

  const activeRowIndex = state.daily.attempts.length;
  const activeRowEl = dom.gameBoard.children[activeRowIndex];
  if (activeRowEl) {
    activeRowEl.classList.remove('is-shaking');
    void activeRowEl.offsetWidth;
    activeRowEl.classList.add('is-shaking');
  }
}

function clearFeedbackError() {
  state.invalidSlots = [];
  dom.feedbackBanner.hidden = true;
  dom.feedbackBanner.textContent = '';
}

function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.hidden = false;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    dom.toast.hidden = true;
  }, 2600);
}

function isArchiveMode() {
  return state.dateKey !== state.todayKey;
}

function syncUrlDateParam() {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  const url = new URL(window.location.href);
  if (isArchiveMode()) {
    url.searchParams.set('date', state.dateKey);
  } else {
    url.searchParams.delete('date');
  }
  window.history.replaceState({}, '', url.toString());
}

function loadPuzzle(mode, dateKey = state.dateKey) {
  const safeDate = isAccessibleDate(dateKey, state.todayKey) ? dateKey : state.todayKey;
  state.mode = mode;
  state.dateKey = safeDate;
  state.puzzleNumber = getPuzzleNumber(safeDate);
  state.targetRoute = getRouteForDate(state.network, mode, safeDate, state.schedule);
  state.daily = loadDailyState(mode, safeDate);
  state.stats = loadStats(mode);
  state.currentGuess = [null, null, null, null, null];
  state.activeSlot = 0;
  state.hubSearchQuery = '';
  state.invalidSlots = [];
  state.lastRevealedRow = -1;
  dom.hubSearch.value = '';
  dom.sharePreview.hidden = true;
  clearFeedbackError();
  syncUrlDateParam();

  renderAll();
}

function loadMode(mode) {
  loadPuzzle(mode, state.dateKey);
}

function renderHeaderAndTabs() {
  const archive = isArchiveMode();
  dom.puzzleBadge.textContent = `#${state.puzzleNumber}`;
  dom.puzzleBadge.classList.toggle('is-archive', archive);
  dom.headerStreak.textContent = String(state.stats.currentStreak);

  dom.archiveBanner.hidden = !archive;
  if (archive) {
    dom.archiveBannerLabel.textContent = `Énigme #${state.puzzleNumber} · ${formatFrenchDate(state.dateKey)}`;
  }

  const isTram = state.mode === 'tram';
  dom.tabTram.classList.toggle('is-active', isTram);
  dom.tabTram.setAttribute('aria-selected', String(isTram));
  dom.tabMontpellierain.classList.toggle('is-active', !isTram);
  dom.tabMontpellierain.setAttribute('aria-selected', String(!isTram));
}

function renderBoard() {
  dom.gameBoard.innerHTML = '';
  const attempts = state.daily.attempts;
  const isPlaying = state.daily.status === 'playing';
  const activeRowIndex = attempts.length;

  for (let rowIdx = 0; rowIdx < MAX_ATTEMPTS; rowIdx += 1) {
    const rowEl = document.createElement('div');
    rowEl.className = 'board-row';
    rowEl.dataset.row = String(rowIdx);

    const submitted = attempts[rowIdx];
    const isCurrentRow = isPlaying && rowIdx === activeRowIndex;

    for (let colIdx = 0; colIdx < SLOT_COUNT; colIdx += 1) {
      const cellEl = document.createElement(isCurrentRow ? 'button' : 'div');
      if (isCurrentRow) {
        cellEl.type = 'button';
      }
      cellEl.className = 'board-cell';
      cellEl.dataset.slot = String(colIdx);

      const valueId = submitted ? submitted.guess[colIdx] : isCurrentRow ? state.currentGuess[colIdx] : null;
      const slotType = SLOT_META[colIdx].type;

      if (submitted) {
        const status = submitted.evaluation[colIdx];
        cellEl.classList.add('is-evaluated', `status-${status}`);
        if (rowIdx === state.lastRevealedRow) {
          cellEl.classList.add('just-revealed');
          cellEl.style.animationDelay = `${colIdx * 75}ms`;
        }
      } else if (isCurrentRow) {
        cellEl.classList.add('is-interactive');
        if (colIdx === state.activeSlot) {
          cellEl.classList.add('is-active-slot');
        }
        if (valueId) {
          cellEl.classList.add('is-filled');
        }
        if (state.invalidSlots.includes(colIdx)) {
          cellEl.classList.add('is-invalid-slot');
        }
        cellEl.setAttribute('aria-label', `${SLOT_META[colIdx].short}${valueId ? ' rempli' : ' vide'}`);
        cellEl.addEventListener('click', () => {
          state.activeSlot = colIdx;
          clearFeedbackError();
          renderBoard();
          renderSelector();
        });
      }

      if (valueId) {
        if (slotType === 'line') {
          const line = state.linesById.get(valueId);
          if (line) {
            cellEl.appendChild(createLinePill(line));
          }
        } else {
          const hub = state.hubsById.get(valueId);
          if (hub) {
            const label = document.createElement('span');
            label.className = 'cell-hub-label';
            label.textContent = hub.shortName || hub.name;
            label.title = hub.name;
            cellEl.appendChild(label);
          }
        }
      } else {
        const ph = document.createElement('span');
        ph.className = 'cell-placeholder';
        ph.textContent = SLOT_META[colIdx].short;
        cellEl.appendChild(ph);
      }

      rowEl.appendChild(cellEl);
    }

    dom.gameBoard.appendChild(rowEl);
  }
}

function renderHintBadge(status) {
  if (!status) return null;
  const dot = document.createElement('span');
  dot.className = `hint-dot hint-${status}`;
  dot.textContent = status === 'correct' ? '✓' : status === 'present' ? '~' : '×';
  return dot;
}

function renderSelector() {
  const isPlaying = state.daily.status === 'playing';
  dom.selectorDock.hidden = !isPlaying;
  if (!isPlaying) return;

  const slotMeta = SLOT_META[state.activeSlot];
  dom.stepIndicator.textContent = `Étape ${state.activeSlot + 1}/${SLOT_COUNT}`;
  dom.selectorTitle.textContent = slotMeta.title;

  const hints = computeEntityHints(state.daily.attempts);
  const isLineSlot = slotMeta.type === 'line';

  dom.linePicker.hidden = !isLineSlot;
  dom.hubPicker.hidden = isLineSlot;

  if (isLineSlot) {
    renderLinePicker(hints);
  } else {
    renderHubPicker(hints);
  }
}

function renderLinePicker(hints) {
  const allowedLines = getAllowedLines(state.network, state.mode);
  const trams = allowedLines.filter((l) => l.type === 'tram');
  const buses = allowedLines.filter((l) => l.type === 'bus');

  dom.tramLinesGrid.innerHTML = '';
  for (const line of trams) {
    dom.tramLinesGrid.appendChild(buildLineButton(line, hints.get(line.id)));
  }

  dom.busLinesGroup.hidden = buses.length === 0;
  dom.busLinesGrid.innerHTML = '';
  for (const line of buses) {
    dom.busLinesGrid.appendChild(buildLineButton(line, hints.get(line.id)));
  }
}

function buildLineButton(line, hintStatus) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'line-btn';
  btn.dataset.lineId = line.id;
  btn.style.backgroundColor = line.color;
  btn.style.color = line.textColor;
  btn.title = `${line.name} · ${line.terminus}`;

  if (hintStatus === 'absent') {
    btn.classList.add('is-hint-absent');
  }

  const codeEl = document.createElement('span');
  codeEl.className = 'line-btn-code';
  codeEl.textContent = line.code;
  btn.appendChild(codeEl);

  const subText =
    line.id === 'B15'
      ? 'La Ronde'
      : line.id === 'B13'
      ? 'Navette'
      : line.id === 'BTA'
      ? 'BusTram'
      : line.type === 'tram'
      ? 'Tram'
      : 'Bus';

  const subEl = document.createElement('span');
  subEl.className = 'line-btn-sub';
  subEl.textContent = subText;
  btn.appendChild(subEl);

  const badge = renderHintBadge(hintStatus);
  if (badge) btn.appendChild(badge);

  btn.addEventListener('click', () => handleSelectValue(line.id));
  return btn;
}

function renderHubPicker(hints) {
  const query = normalizeText(state.hubSearchQuery.trim());
  const filtered = state.sortedHubs.filter((hub) => {
    if (!query) return true;
    return (
      normalizeText(hub.name).includes(query) ||
      normalizeText(hub.shortName).includes(query) ||
      normalizeText(hub.district).includes(query)
    );
  });

  dom.hubsGrid.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'hubs-empty';
    empty.textContent = 'Aucun pôle trouvé pour cette recherche.';
    dom.hubsGrid.appendChild(empty);
    return;
  }

  for (const hub of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hub-btn';
    btn.dataset.hubId = hub.id;

    const hintStatus = hints.get(hub.id);
    if (hintStatus) {
      btn.classList.add(`is-hint-${hintStatus}`);
    }

    const nameEl = document.createElement('span');
    nameEl.className = 'hub-btn-name';
    nameEl.textContent = hub.name;
    btn.appendChild(nameEl);

    const districtEl = document.createElement('span');
    districtEl.className = 'hub-btn-district';
    districtEl.textContent = hub.district;
    btn.appendChild(districtEl);

    const badge = renderHintBadge(hintStatus);
    if (badge) btn.appendChild(badge);

    btn.addEventListener('click', () => handleSelectValue(hub.id));
    dom.hubsGrid.appendChild(btn);
  }
}

function renderResultCard() {
  const isFinished = state.daily.status !== 'playing';
  dom.resultCard.hidden = !isFinished;
  if (!isFinished) return;

  const won = state.daily.status === 'won';
  dom.resultBadge.textContent = won ? 'Trajet trouvé ! 🎉' : 'Dommage, terminus !';
  dom.resultBadge.classList.toggle('is-loss', !won);
  dom.resultAttempts.textContent = won
    ? `${state.daily.attempts.length}/${MAX_ATTEMPTS} essai${state.daily.attempts.length > 1 ? 's' : ''}`
    : `X/${MAX_ATTEMPTS} essais`;

  dom.resultSubtitle.textContent = isArchiveMode()
    ? `Trajet secret #${state.puzzleNumber} (${formatFrenchDate(state.dateKey)} · ${MODES[state.mode].label}) :`
    : `Trajet secret du jour (${MODES[state.mode].label}) :`;

  dom.resultRoute.innerHTML = '';
  state.targetRoute.forEach((id, idx) => {
    if (idx > 0) {
      const arrow = document.createElement('span');
      arrow.className = 'route-arrow';
      arrow.textContent = '→';
      dom.resultRoute.appendChild(arrow);
    }
    if (SLOT_META[idx].type === 'line') {
      const line = state.linesById.get(id);
      if (line) dom.resultRoute.appendChild(createLinePill(line));
    } else {
      const hub = state.hubsById.get(id);
      const tag = document.createElement('span');
      tag.className = 'route-hub-tag';
      tag.textContent = hub ? hub.name : id;
      dom.resultRoute.appendChild(tag);
    }
  });

  const otherMode = state.mode === 'tram' ? 'montpellierain' : 'tram';
  dom.btnSwitchOtherMode.textContent = `Passer en ${MODES[otherMode].label}`;
}

function renderAll() {
  renderHeaderAndTabs();
  renderBoard();
  renderResultCard();
  renderSelector();
}

function findNextEmptySlot(fromIndex) {
  for (let i = fromIndex + 1; i < SLOT_COUNT; i += 1) {
    if (!state.currentGuess[i]) return i;
  }
  for (let i = 0; i < fromIndex; i += 1) {
    if (!state.currentGuess[i]) return i;
  }
  return Math.min(fromIndex + 1, SLOT_COUNT - 1);
}

function handleSelectValue(valueId) {
  if (state.daily.status !== 'playing') return;
  clearFeedbackError();
  state.currentGuess[state.activeSlot] = valueId;
  state.activeSlot = findNextEmptySlot(state.activeSlot);
  if (SLOT_META[state.activeSlot].type === 'hub') {
    state.hubSearchQuery = '';
    dom.hubSearch.value = '';
  }
  renderBoard();
  renderSelector();
}

function handleBackspace() {
  if (state.daily.status !== 'playing') return;
  clearFeedbackError();

  if (state.currentGuess[state.activeSlot]) {
    state.currentGuess[state.activeSlot] = null;
  } else {
    for (let i = state.activeSlot - 1; i >= 0; i -= 1) {
      if (state.currentGuess[i]) {
        state.currentGuess[i] = null;
        state.activeSlot = i;
        break;
      }
    }
  }
  renderBoard();
  renderSelector();
}

function handleClearRow() {
  if (state.daily.status !== 'playing') return;
  clearFeedbackError();
  state.currentGuess = [null, null, null, null, null];
  state.activeSlot = 0;
  renderBoard();
  renderSelector();
}

function handleSubmitGuess() {
  if (state.daily.status !== 'playing') return;

  const validation = validateGuess(state.currentGuess, state.network, state.mode);
  if (!validation.valid) {
    showFeedbackError(validation.reason, validation.invalidSlots || []);
    return;
  }

  clearFeedbackError();
  const guessCopy = [...state.currentGuess];
  const evaluation = evaluateGuess(guessCopy, state.targetRoute);

  state.daily.attempts.push({ guess: guessCopy, evaluation });
  state.lastRevealedRow = state.daily.attempts.length - 1;

  const won = isWinningEvaluation(evaluation);
  const archive = isArchiveMode();
  if (won) {
    state.daily.status = 'won';
    if (!archive) {
      state.stats = recordGameOutcome(state.mode, {
        dateKey: state.dateKey,
        won: true,
        attemptsCount: state.daily.attempts.length
      });
    }
  } else if (state.daily.attempts.length >= MAX_ATTEMPTS) {
    state.daily.status = 'lost';
    if (!archive) {
      state.stats = recordGameOutcome(state.mode, {
        dateKey: state.dateKey,
        won: false,
        attemptsCount: state.daily.attempts.length
      });
    }
  } else {
    state.currentGuess = [null, null, null, null, null];
    state.activeSlot = 0;
  }

  saveDailyState(state.mode, state.dateKey, state.daily);
  renderAll();
}

async function handleShare() {
  const text = formatShareText({
    puzzleNumber: state.puzzleNumber,
    mode: state.mode,
    attempts: state.daily.attempts,
    won: state.daily.status === 'won',
    maxAttempts: MAX_ATTEMPTS,
    streak: state.stats.currentStreak,
    isArchive: isArchiveMode()
  });

  dom.sharePreview.textContent = text;
  dom.sharePreview.hidden = false;

  let copied = false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied) {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      copied = document.execCommand('copy');
      document.body.removeChild(textarea);
    } catch {
      copied = false;
    }
  }

  showToast(copied ? 'Résumé copié dans le presse-papiers !' : 'Résumé affiché ci-dessous !');
}

function closeAllModals() {
  if (!dom.modalRules.hidden) {
    markRulesSeen();
  }
  dom.modalArchives.hidden = true;
  dom.modalRules.hidden = true;
  dom.modalFaq.hidden = true;
  dom.modalRgpd.hidden = true;
  dom.modalLegal.hidden = true;
  dom.modalStats.hidden = true;
  dom.modalNetwork.hidden = true;
}

function formatModeStatusBadge(dailyState) {
  if (dailyState.status === 'won') {
    return { cls: 'is-won', text: `✓ ${dailyState.attempts.length}/${MAX_ATTEMPTS}` };
  }
  if (dailyState.status === 'lost') {
    return { cls: 'is-lost', text: `✕ X/${MAX_ATTEMPTS}` };
  }
  if (dailyState.attempts.length > 0) {
    return { cls: 'is-playing', text: `⏳ ${dailyState.attempts.length}/${MAX_ATTEMPTS}` };
  }
  return { cls: '', text: 'Jouer' };
}

function renderArchivesModal() {
  const days = listAvailableDates(state.todayKey);
  let solvedActiveMode = 0;

  const enriched = days.map((entry) => {
    const tramDaily = loadDailyState('tram', entry.dateKey);
    const mtpDaily = loadDailyState('montpellierain', entry.dateKey);
    const activeDaily = state.mode === 'tram' ? tramDaily : mtpDaily;
    if (activeDaily.status === 'won') solvedActiveMode += 1;
    return { ...entry, tramDaily, mtpDaily, activeDaily };
  });

  dom.archivesSummary.textContent = `${solvedActiveMode}/${days.length} résolue${solvedActiveMode > 1 ? 's' : ''} (${MODES[state.mode].shortLabel})`;

  const filtered = enriched.filter((item) => {
    if (state.archiveFilter === 'todo') {
      return item.tramDaily.status === 'playing' || item.mtpDaily.status === 'playing';
    }
    if (state.archiveFilter === 'done') {
      return item.tramDaily.status !== 'playing' || item.mtpDaily.status !== 'playing';
    }
    return true;
  });

  dom.archivesList.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'hubs-empty';
    empty.textContent = 'Aucune énigme dans cette catégorie.';
    dom.archivesList.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const card = document.createElement('div');
    card.className = 'archive-card';
    if (item.dateKey === state.dateKey) {
      card.classList.add('is-selected');
    }

    const head = document.createElement('div');
    head.className = 'archive-card-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'archive-card-title';
    titleWrap.textContent = `Énigme #${item.puzzleNumber}`;

    const dateSpan = document.createElement('span');
    dateSpan.className = 'archive-date-text';
    dateSpan.textContent = formatFrenchDate(item.dateKey);
    titleWrap.appendChild(dateSpan);

    head.appendChild(titleWrap);

    if (item.isToday) {
      const todayPill = document.createElement('span');
      todayPill.className = 'archive-today-pill';
      todayPill.textContent = "Aujourd'hui";
      head.appendChild(todayPill);
    }

    const modesRow = document.createElement('div');
    modesRow.className = 'archive-mode-row';

    for (const modeId of ['tram', 'montpellierain']) {
      const daily = modeId === 'tram' ? item.tramDaily : item.mtpDaily;
      const badge = formatModeStatusBadge(daily);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `archive-mode-btn${badge.cls ? ` ${badge.cls}` : ''}`;
      btn.dataset.archiveDate = item.dateKey;
      btn.dataset.archiveMode = modeId;

      const labelEl = document.createElement('span');
      labelEl.textContent = modeId === 'tram' ? 'Tram' : 'Montpelliérain';

      const statusEl = document.createElement('span');
      statusEl.className = 'archive-status-badge';
      statusEl.textContent = badge.text;

      btn.append(labelEl, statusEl);
      btn.addEventListener('click', () => {
        loadPuzzle(modeId, item.dateKey);
        closeAllModals();
      });
      modesRow.appendChild(btn);
    }

    card.append(head, modesRow);
    dom.archivesList.appendChild(card);
  }
}

function openArchivesModal() {
  renderArchivesModal();
  openModal(dom.modalArchives);
}

function openModal(modalEl) {
  closeAllModals();
  modalEl.hidden = false;
}

function openStatsModal() {
  const stats = state.stats;
  dom.statsModeLabel.textContent = MODES[state.mode].label;
  dom.statPlayed.textContent = String(stats.played);
  const winRate = stats.played > 0 ? Math.round((stats.won / stats.played) * 100) : 0;
  dom.statWinrate.textContent = `${winRate}%`;
  dom.statStreak.textContent = String(stats.currentStreak);
  dom.statMaxStreak.textContent = String(stats.maxStreak);

  const maxCount = Math.max(1, ...stats.distribution);
  dom.statsDistribution.innerHTML = '';
  stats.distribution.forEach((count, index) => {
    const row = document.createElement('div');
    row.className = 'dist-row';

    const num = document.createElement('span');
    num.textContent = String(index + 1);

    const track = document.createElement('div');
    track.className = 'dist-bar-track';

    const fill = document.createElement('div');
    fill.className = `dist-bar-fill${count === 0 ? ' is-zero' : ''}`;
    fill.style.width = count === 0 ? '28px' : `${Math.max(12, Math.round((count / maxCount) * 100))}%`;
    fill.textContent = String(count);

    track.appendChild(fill);
    row.append(num, track);
    dom.statsDistribution.appendChild(row);
  });

  dom.btnStatsShare.hidden = state.daily.status === 'playing';
  openModal(dom.modalStats);
}

function renderNetworkExplorer() {
  const query = normalizeText(state.networkSearchQuery.trim());
  const allowedLines = getAllowedLines(state.network, state.mode);
  const allowedIds = new Set(allowedLines.map((l) => l.id));

  dom.networkLinesLegend.innerHTML = '';
  for (const line of allowedLines) {
    dom.networkLinesLegend.appendChild(createLinePill(line));
  }

  dom.networkHubsList.innerHTML = '';
  const hubs = state.sortedHubs.filter((hub) => {
    if (!query) return true;
    const hubMatch =
      normalizeText(hub.name).includes(query) || normalizeText(hub.district).includes(query);
    const lineMatch = hub.lines.some((lineId) => {
      if (!allowedIds.has(lineId)) return false;
      const line = state.linesById.get(lineId);
      return line && (normalizeText(line.code).includes(query) || normalizeText(line.name).includes(query));
    });
    return hubMatch || lineMatch;
  });

  for (const hub of hubs) {
    const item = document.createElement('div');
    item.className = 'network-hub-item';

    const top = document.createElement('div');
    top.className = 'network-hub-top';

    const name = document.createElement('span');
    name.className = 'network-hub-name';
    name.textContent = hub.name;

    const district = document.createElement('span');
    district.className = 'network-hub-district';
    district.textContent = hub.district;

    top.append(name, district);

    const pills = document.createElement('div');
    pills.className = 'network-hub-pills';

    const visibleLines = hub.lines.filter((id) => allowedIds.has(id));
    for (const lineId of visibleLines) {
      const line = state.linesById.get(lineId);
      if (line) pills.appendChild(createLinePill(line));
    }

    item.append(top, pills);
    dom.networkHubsList.appendChild(item);
  }
}

function bindEvents() {
  dom.btnTheme.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
  });

  dom.tabTram.addEventListener('click', () => {
    if (state.mode !== 'tram') loadMode('tram');
  });

  dom.tabMontpellierain.addEventListener('click', () => {
    if (state.mode !== 'montpellierain') loadMode('montpellierain');
  });

  dom.btnSwitchOtherMode.addEventListener('click', () => {
    loadMode(state.mode === 'tram' ? 'montpellierain' : 'tram');
  });

  dom.hubSearch.addEventListener('input', (event) => {
    state.hubSearchQuery = event.target.value;
    renderHubPicker(computeEntityHints(state.daily.attempts));
  });

  dom.networkSearch.addEventListener('input', (event) => {
    state.networkSearchQuery = event.target.value;
    renderNetworkExplorer();
  });

  dom.btnBackspace.addEventListener('click', handleBackspace);
  dom.btnClearRow.addEventListener('click', handleClearRow);
  dom.btnSubmit.addEventListener('click', handleSubmitGuess);
  dom.btnShare.addEventListener('click', handleShare);
  dom.btnStatsShare.addEventListener('click', handleShare);

  const openRules = () => openModal(dom.modalRules);
  const openFaq = () => openModal(dom.modalFaq);
  const openRgpd = () => {
    updateRgpdUi();
    openModal(dom.modalRgpd);
  };

  dom.btnArchives.addEventListener('click', openArchivesModal);
  dom.puzzleBadge.addEventListener('click', openArchivesModal);
  dom.btnGuideArchives.addEventListener('click', openArchivesModal);
  dom.btnFooterArchives.addEventListener('click', openArchivesModal);
  dom.btnResultArchives.addEventListener('click', openArchivesModal);
  dom.btnArchivePick.addEventListener('click', openArchivesModal);
  dom.btnArchiveToday.addEventListener('click', () => loadPuzzle(state.mode, state.todayKey));

  document.querySelectorAll('[data-archive-filter]').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.archiveFilter = chip.dataset.archiveFilter;
      document.querySelectorAll('[data-archive-filter]').forEach((c) =>
        c.classList.toggle('is-active', c === chip)
      );
      renderArchivesModal();
    });
  });

  dom.btnRules.addEventListener('click', openRules);
  dom.btnGuideRules.addEventListener('click', openRules);
  dom.btnFooterRules.addEventListener('click', openRules);
  dom.btnGuideFaq.addEventListener('click', openFaq);
  dom.btnFooterFaq.addEventListener('click', openFaq);
  dom.btnRulesToFaq.addEventListener('click', openFaq);
  dom.btnFooterRgpd.addEventListener('click', openRgpd);
  dom.btnFooterLegal.addEventListener('click', () => openModal(dom.modalLegal));
  dom.btnRgpdDetails.addEventListener('click', openRgpd);

  const handleConsentChoice = (choice, message) => {
    setConsent(choice);
    if (choice === 'accepted') {
      saveTheme(document.documentElement.dataset.theme || 'light');
      saveDailyState(state.mode, state.dateKey, state.daily);
    }
    updateRgpdUi();
    closeAllModals();
    showToast(message);
  };

  dom.btnRgpdAccept.addEventListener('click', () =>
    handleConsentChoice('accepted', 'Préférences enregistrées : progression et série sauvegardées.')
  );
  dom.btnRgpdDecline.addEventListener('click', () =>
    handleConsentChoice('essential', 'Mode essentiel activé : aucune donnée non essentielle enregistrée.')
  );
  dom.btnRgpdModalAccept.addEventListener('click', () =>
    handleConsentChoice('accepted', 'Stockage local activé.')
  );
  dom.btnRgpdModalEssential.addEventListener('click', () =>
    handleConsentChoice('essential', 'Mode essentiel activé.')
  );
  dom.btnRgpdClearData.addEventListener('click', () => {
    clearGameplayData();
    loadMode(state.mode);
    updateRgpdUi();
    closeAllModals();
    showToast('Toutes vos données locales ont été effacées.');
  });

  dom.btnStats.addEventListener('click', openStatsModal);
  dom.btnNetwork.addEventListener('click', () => {
    state.networkSearchQuery = '';
    dom.networkSearch.value = '';
    renderNetworkExplorer();
    openModal(dom.modalNetwork);
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  [dom.modalArchives, dom.modalRules, dom.modalFaq, dom.modalRgpd, dom.modalLegal, dom.modalStats, dom.modalNetwork].forEach((backdrop) => {
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeAllModals();
    });
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeAllModals();
      return;
    }
    const modalOpen =
      !dom.modalArchives.hidden ||
      !dom.modalRules.hidden ||
      !dom.modalFaq.hidden ||
      !dom.modalRgpd.hidden ||
      !dom.modalLegal.hidden ||
      !dom.modalStats.hidden ||
      !dom.modalNetwork.hidden;
    if (modalOpen) return;

    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT') {
      if (event.key === 'Enter' && state.currentGuess.every(Boolean)) {
        handleSubmitGuess();
      }
      return;
    }

    if (event.key === 'Backspace') {
      event.preventDefault();
      handleBackspace();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      handleSubmitGuess();
    }
  });
}

async function init() {
  cacheDom();
  applyTheme(loadTheme(), false);
  updateRgpdUi();
  bindEvents();

  try {
    const [netRes, schedRes] = await Promise.all([
      fetch('./network.json'),
      fetch('./schedule.json').catch(() => null)
    ]);
    if (!netRes.ok) throw new Error(`HTTP ${netRes.status}`);
    state.network = await netRes.json();
    if (schedRes && schedRes.ok) {
      state.schedule = await schedRes.json();
    }

    const { linesById, hubsById } = indexNetwork(state.network);
    state.linesById = linesById;
    state.hubsById = hubsById;
    state.sortedHubs = [...state.network.hubs].sort((a, b) => a.name.localeCompare(b.name, 'fr'));

    const params = new URLSearchParams(window.location.search);
    const requestedDate = params.get('date');
    const initialDate =
      requestedDate && isAccessibleDate(requestedDate, state.todayKey)
        ? requestedDate
        : state.todayKey;

    loadPuzzle('tram', initialDate);

    // Afficher les règles en pop-up lors de la toute première visite
    if (!hasSeenRules()) {
      openModal(dom.modalRules);
    }
  } catch (error) {
    dom.feedbackBanner.textContent = 'Impossible de charger les données du réseau TaM (network.json).';
    dom.feedbackBanner.hidden = false;
    console.error(error);
  }
}

init();
