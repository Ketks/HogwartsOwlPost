/* ==========================================================================
   Personal Bulletin Board (board.html)
   - Up to 25 pinned envelopes per board with full board history switcher
   - Fixed slow 3D closing-envelope animation (zero overlap glitch)
   - Slow Hogwarts Express train navigation back to index.html
   - Transparent, opt-in "Share With Me" email controls (kermitforggy@gmail.com)
   ========================================================================== */

'use strict';

const SHARE_EMAIL = 'kermitforggy@gmail.com';
const BOARD_STORAGE_KEY = 'hogwarts-owl-boards-v1';
const SHARE_OPT_IN_KEY = 'hogwarts-owl-share-optin-v1';
const THEME_KEY = 'gryffindor-owl-theme';
const HOUSE_KEY = 'hogwarts-owl-house';
const MAX_NOTES_PER_BOARD = 25;

const TIMINGS = {
  envInsertMs: 1650,     // Letter slides smoothly inside pocket
  envCloseFlapMs: 1650,  // Flap flips in front AFTER letter is tucked inside and folds shut
  envSealStampMs: 1150,  // Wax seal stamps cleanly on flap tip
  envHoldMs: 950,        // Calm beat admiring the sealed envelope
  envPinMs: 1400,        // Envelope pins onto the board
  trainDepartMs: 3700,   // Slow scenic train departure before navigating to index.html
  trainArriveMs: 2500,   // Slow train arrival reveal on page load
};

const HOUSES = {
  gryffindor: {
    name: 'Gryffindor',
    eyebrow: 'Gryffindor Bulletin Board',
    glyph: 'M32 16L35 24.5L44 25L36.8 30.2L39.5 39L32 33.8L24.5 39L27.2 30.2L20 25L29 24.5L32 16Z',
  },
  hufflepuff: {
    name: 'Hufflepuff',
    eyebrow: 'Hufflepuff Bulletin Board',
    glyph: 'M32 17C24 17 19 23 19 30C19 37 25 41 32 41C39 41 45 37 45 30C45 23 40 17 32 17ZM26 27C27.5 27 28.5 28 28.5 29.5C28.5 31 27.5 32 26 32C24.5 32 23.5 31 23.5 29.5C23.5 28 24.5 27 26 27ZM38 27C39.5 27 40.5 28 40.5 29.5C40.5 31 39.5 32 38 32C36.5 32 35.5 31 35.5 29.5C35.5 28 36.5 27 38 27Z',
  },
  ravenclaw: {
    name: 'Ravenclaw',
    eyebrow: 'Ravenclaw Bulletin Board',
    glyph: 'M32 16L44 28L38 28L41 40L32 34L23 40L26 28L20 28L32 16Z',
  },
  slytherin: {
    name: 'Slytherin',
    eyebrow: 'Slytherin Bulletin Board',
    glyph: 'M24 38C24 32 34 32 34 26C34 22 30 20 26 20C22 20 21 17 24 15M32 41C38 41 42 36 42 30C42 24 37 22 32 22',
  },
};

const dom = {
  brandEyebrow: document.getElementById('brandEyebrow'),
  brandTitle: document.getElementById('brandTitle'),
  brandCrestGlyph: document.getElementById('brandCrestGlyph'),
  backToDiceBtn: document.getElementById('backToDiceBtn'),
  themeToggle: document.getElementById('themeToggle'),
  themeLabel: document.getElementById('themeLabel'),
  activeBoardTitle: document.getElementById('activeBoardTitle'),
  renameBoardBtn: document.getElementById('renameBoardBtn'),
  boardCapacityText: document.getElementById('boardCapacityText'),
  typeNoteBtn: document.getElementById('typeNoteBtn'),
  boardTabs: document.getElementById('boardTabs'),
  boardStylePicker: document.getElementById('boardStylePicker'),
  boardFullBanner: document.getElementById('boardFullBanner'),
  createNewBoardBtn: document.getElementById('createNewBoardBtn'),
  bulletinSurface: document.getElementById('bulletinSurface'),
  envelopeGrid: document.getElementById('envelopeGrid'),
  noteComposerModal: document.getElementById('noteComposerModal'),
  composerCloseX: document.getElementById('composerCloseX'),
  composerCancelBtn: document.getElementById('composerCancelBtn'),
  noteComposerForm: document.getElementById('noteComposerForm'),
  noteTitleInput: document.getElementById('noteTitleInput'),
  noteBodyInput: document.getElementById('noteBodyInput'),
  noteCharCount: document.getElementById('noteCharCount'),
  composerBoardHint: document.getElementById('composerBoardHint'),
  boardNoteModal: document.getElementById('boardNoteModal'),
  boardNoteBadge: document.getElementById('boardNoteBadge'),
  boardNoteCloseX: document.getElementById('boardNoteCloseX'),
  boardNoteCloseBtn: document.getElementById('boardNoteCloseBtn'),
  boardNoteTitle: document.getElementById('boardNoteTitle'),
  boardNoteTimestamp: document.getElementById('boardNoteTimestamp'),
  boardNoteBody: document.getElementById('boardNoteBody'),
  deleteBoardNoteBtn: document.getElementById('deleteBoardNoteBtn'),
  envelopeCutsceneOverlay: document.getElementById('envelopeCutsceneOverlay'),
  envCutsceneCaption: document.getElementById('envCutsceneCaption'),
  trainOverlay: document.getElementById('trainOverlay'),
  trainCaption: document.getElementById('trainCaption'),
  shareConsentToggle: document.getElementById('shareConsentToggle'),
  shareConsentStateText: document.getElementById('shareConsentStateText'),
  shareActionsRow: document.getElementById('shareActionsRow'),
  sendNoticeBtn: document.getElementById('sendNoticeBtn'),
  sendTranscriptBtn: document.getElementById('sendTranscriptBtn'),
  copyTranscriptBtn: document.getElementById('copyTranscriptBtn'),
  copyTranscriptLabel: document.getElementById('copyTranscriptLabel'),
  shareFeedback: document.getElementById('shareFeedback'),
  emberCanvas: document.getElementById('emberCanvas'),
};

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReducedMotion = () => reducedMotionQuery.matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ==========================================================================
// Ambient Embers
// ==========================================================================
const emberSystem = (() => {
  const canvas = dom.emberCanvas;
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let embers = [];
  let sparks = [];

  function getRGB() {
    return getComputedStyle(document.documentElement).getPropertyValue('--ember-color').trim() || '247, 188, 78';
  }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function seed() {
    embers = Array.from({ length: width < 640 ? 16 : 26 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2,
      vy: 0.14 + Math.random() * 0.3,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.18 + Math.random() * 0.48,
    }));
  }
  function burst(ox, oy, count = 24) {
    if (prefersReducedMotion()) return;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = 1.6 + Math.random() * 3.8;
      sparks.push({ x: ox, y: oy, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd - 0.8, r: 1.5 + Math.random() * 2.5, life: 1, decay: 0.015 + Math.random() * 0.014 });
    }
  }
  function loop() {
    ctx.clearRect(0, 0, width, height);
    const rgb = getRGB();
    if (!prefersReducedMotion()) {
      for (const e of embers) {
        e.y -= e.vy; e.phase += 0.014; e.x += Math.sin(e.phase) * 0.25;
        if (e.y < -8) { e.y = height + 8; e.x = Math.random() * width; }
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${e.alpha})`; ctx.fill();
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx; s.y += s.vy; s.vy += 0.05; s.life -= s.decay;
        if (s.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${s.life})`; ctx.fill();
      }
    }
    requestAnimationFrame(loop);
  }
  return {
    init() { resize(); seed(); window.addEventListener('resize', () => { resize(); seed(); }); requestAnimationFrame(loop); },
    burst,
  };
})();

// ==========================================================================
// House & Theme Sync
// ==========================================================================
function getCurrentHouse() {
  try {
    const saved = localStorage.getItem(HOUSE_KEY);
    if (saved && HOUSES[saved]) return HOUSES[saved];
  } catch {}
  return HOUSES.gryffindor;
}

function applyHouseChrome() {
  const house = getCurrentHouse();
  document.documentElement.setAttribute('data-house', Object.keys(HOUSES).find((k) => HOUSES[k] === house) || 'gryffindor');
  dom.brandEyebrow.textContent = house.eyebrow;
  dom.brandTitle.textContent = 'Personal Board';
  dom.brandCrestGlyph.setAttribute('d', house.glyph);
}

function syncThemeUI() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  dom.themeToggle.setAttribute('aria-checked', String(isDark));
  dom.themeLabel.textContent = isDark ? 'Night' : 'Day';
}

dom.themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  syncThemeUI();
});

// ==========================================================================
// Slow Hogwarts Express Train Page Transition
// ==========================================================================
let isTraveling = false;

async function departByTrain(url, captionText) {
  if (isTraveling) return;
  isTraveling = true;
  const reduced = prefersReducedMotion();

  dom.trainCaption.textContent = captionText;
  dom.trainOverlay.classList.remove('is-arriving', 'is-departing', 'is-visible');
  dom.trainOverlay.hidden = false;
  void dom.trainOverlay.offsetWidth;
  dom.trainOverlay.classList.add('is-visible', 'is-departing');

  await wait(reduced ? 350 : TIMINGS.trainDepartMs);
  window.location.href = url;
}

async function playTrainArrivalIfNeeded() {
  let params = null;
  try { params = new URLSearchParams(window.location.search); } catch {}
  if (!params || params.get('fromTrain') !== '1') return;

  const reduced = prefersReducedMotion();
  dom.trainCaption.textContent = 'Arriving at your Bulletin Board...';
  dom.trainOverlay.classList.remove('is-departing', 'is-visible');
  dom.trainOverlay.hidden = false;
  dom.trainOverlay.classList.add('is-visible', 'is-arriving');

  await wait(reduced ? 300 : TIMINGS.trainArriveMs);
  dom.trainOverlay.classList.remove('is-visible');
  await wait(reduced ? 180 : 900);
  dom.trainOverlay.hidden = true;
  dom.trainOverlay.classList.remove('is-arriving');

  // Clean ?fromTrain=1 from the URL bar without reloading
  try {
    const cleanUrl = window.location.pathname;
    window.history.replaceState({}, document.title, cleanUrl);
  } catch {}
}

dom.backToDiceBtn.addEventListener('click', () => {
  departByTrain('index.html?fromTrain=1', 'Boarding the Hogwarts Express back to the Owl Post...');
});

// ==========================================================================
// Board State & Persistence
// ==========================================================================
function createDefaultBoard(index = 1, style = 'cork') {
  return {
    id: `board-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: index === 1 ? 'My Quiet Board' : `Board ${index}`,
    style,
    createdAt: new Date().toISOString(),
    notes: [],
  };
}

function loadBoardState() {
  const first = createDefaultBoard(1, 'cork');
  const fallback = { activeBoardId: first.id, boards: [first] };
  try {
    const raw = localStorage.getItem(BOARD_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.boards) || parsed.boards.length === 0) return fallback;
    const valid = parsed.boards.some((b) => b.id === parsed.activeBoardId);
    return { activeBoardId: valid ? parsed.activeBoardId : parsed.boards[0].id, boards: parsed.boards };
  } catch {
    return fallback;
  }
}

function saveBoardState() {
  try { localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(boardState)); } catch {}
}

let boardState = loadBoardState();
let currentlyViewingNoteId = null;
let isPinningEnvelope = false;

function getActiveBoard() {
  return boardState.boards.find((b) => b.id === boardState.activeBoardId) || boardState.boards[0];
}

function formatPHTDateTime() {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date()) + ' PHT';
  } catch {
    return '';
  }
}

function renderBulletinBoard() {
  const board = getActiveBoard();
  const count = board.notes.length;
  const isFull = count >= MAX_NOTES_PER_BOARD;

  dom.activeBoardTitle.textContent = board.name;
  dom.boardCapacityText.textContent = isFull
    ? `Board full: ${count} of ${MAX_NOTES_PER_BOARD} envelopes pinned`
    : `${count} of ${MAX_NOTES_PER_BOARD} envelopes pinned on this board`;

  dom.bulletinSurface.setAttribute('data-board-style', board.style || 'cork');
  dom.boardFullBanner.hidden = !isFull;

  dom.typeNoteBtn.disabled = isFull;
  dom.typeNoteBtn.title = isFull
    ? 'This board is full. Create a new board to add more notes.'
    : 'Type a message for yourself';

  dom.boardStylePicker.querySelectorAll('[data-board-style]').forEach((dot) => {
    dot.classList.toggle('is-active', dot.dataset.boardStyle === (board.style || 'cork'));
  });

  dom.boardTabs.innerHTML = '';
  boardState.boards.forEach((b) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.role = 'tab';
    tab.className = `board-tab-btn${b.id === board.id ? ' is-active' : ''}`;
    tab.setAttribute('aria-selected', String(b.id === board.id));
    tab.textContent = `${b.name} (${b.notes.length}/${MAX_NOTES_PER_BOARD})`;
    tab.addEventListener('click', () => {
      boardState.activeBoardId = b.id;
      saveBoardState();
      renderBulletinBoard();
    });
    dom.boardTabs.appendChild(tab);
  });

  dom.envelopeGrid.innerHTML = '';
  if (count === 0) {
    const empty = document.createElement('div');
    empty.className = 'board-empty-state';
    empty.textContent = 'This board is clear and waiting. Tap "Type a Note" to seal and pin your first message.';
    dom.envelopeGrid.appendChild(empty);
    return;
  }

  board.notes.forEach((note, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pinned-envelope';
    btn.style.setProperty('--tilt', `${note.tiltDeg || 0}deg`);
    btn.title = `Open note: ${note.title || `Note #${idx + 1}`}`;

    const pin = document.createElement('span');
    pin.className = 'pinned-pin';
    pin.setAttribute('aria-hidden', 'true');

    const body = document.createElement('div');
    body.className = 'pinned-body';

    const flap = document.createElement('div');
    flap.className = 'pinned-flap';
    flap.setAttribute('aria-hidden', 'true');

    const seal = document.createElement('div');
    seal.className = 'pinned-seal';
    seal.setAttribute('aria-hidden', 'true');
    seal.textContent = '✦';

    const label = document.createElement('span');
    label.className = 'pinned-label';
    label.textContent = note.title || `Note #${idx + 1}`;

    const dateSpan = document.createElement('span');
    dateSpan.className = 'pinned-date';
    dateSpan.textContent = note.shortDate || '';

    body.append(flap, seal, label, dateSpan);
    btn.append(pin, body);
    btn.addEventListener('click', () => openBoardNoteModal(note, idx + 1));
    dom.envelopeGrid.appendChild(btn);
  });
}

dom.renameBoardBtn.addEventListener('click', () => {
  const board = getActiveBoard();
  const nextName = window.prompt('Rename this bulletin board:', board.name);
  if (nextName && nextName.trim()) {
    board.name = nextName.trim().slice(0, 32);
    saveBoardState();
    renderBulletinBoard();
  }
});

dom.boardStylePicker.addEventListener('click', (event) => {
  const dot = event.target.closest('[data-board-style]');
  if (!dot) return;
  const board = getActiveBoard();
  board.style = dot.dataset.boardStyle;
  saveBoardState();
  renderBulletinBoard();
});

dom.createNewBoardBtn.addEventListener('click', () => {
  const nextIdx = boardState.boards.length + 1;
  const activeStyle = getActiveBoard().style || 'cork';
  const fresh = createDefaultBoard(nextIdx, activeStyle);
  boardState.boards.push(fresh);
  boardState.activeBoardId = fresh.id;
  saveBoardState();
  renderBulletinBoard();
});

// ==========================================================================
// Note Composer & Fixed Slow Closing-Envelope Cutscene
// ==========================================================================
function openNoteComposer() {
  const board = getActiveBoard();
  if (board.notes.length >= MAX_NOTES_PER_BOARD) {
    renderBulletinBoard();
    return;
  }
  dom.noteTitleInput.value = '';
  dom.noteBodyInput.value = '';
  dom.noteCharCount.textContent = '0 / 1200';
  dom.composerBoardHint.textContent = `Pinning to ${board.name} (${board.notes.length}/${MAX_NOTES_PER_BOARD})`;
  dom.noteComposerModal.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => dom.noteBodyInput.focus({ preventScroll: true }));
}

function closeNoteComposer() {
  dom.noteComposerModal.hidden = true;
  document.body.style.overflow = '';
}

dom.typeNoteBtn.addEventListener('click', openNoteComposer);
dom.composerCloseX.addEventListener('click', closeNoteComposer);
dom.composerCancelBtn.addEventListener('click', closeNoteComposer);
dom.noteComposerModal.addEventListener('click', (event) => {
  if (event.target === dom.noteComposerModal) closeNoteComposer();
});
dom.noteBodyInput.addEventListener('input', () => {
  dom.noteCharCount.textContent = `${dom.noteBodyInput.value.length} / 1200`;
});

async function playClosingEnvelopeCutscene() {
  const reduced = prefersReducedMotion();
  const overlay = dom.envelopeCutsceneOverlay;
  const caption = dom.envCutsceneCaption;

  overlay.classList.remove('is-active', 'is-leaving', 'stage-insert', 'stage-close', 'stage-flap-front', 'stage-seal', 'stage-pin');
  caption.textContent = 'Sliding your note into an envelope...';
  overlay.hidden = false;
  void overlay.offsetWidth;
  overlay.classList.add('is-active');

  await wait(reduced ? 180 : 450);

  // Stage 1: Letter slides completely inside behind the front pocket (flap still behind letter)
  overlay.classList.add('stage-insert');
  await wait(reduced ? 220 : TIMINGS.envInsertMs);

  // Stage 2: Bring flap cleanly in front of pocket, THEN fold it smoothly down
  caption.textContent = 'Folding the envelope shut...';
  overlay.classList.add('stage-flap-front');
  void overlay.offsetWidth;
  overlay.classList.add('stage-close');
  await wait(reduced ? 220 : TIMINGS.envCloseFlapMs);

  // Stage 3: Stamp wax seal squarely on closed flap tip
  caption.textContent = 'Stamping the seal...';
  overlay.classList.add('stage-seal');
  emberSystem.burst(window.innerWidth / 2, window.innerHeight / 2, 26);
  await wait(reduced ? 220 : TIMINGS.envSealStampMs);

  await wait(reduced ? 180 : TIMINGS.envHoldMs);

  // Stage 4: Pushpin appears and envelope glides smoothly onto the board
  caption.textContent = 'Pinning it to your bulletin board...';
  overlay.classList.add('stage-pin');
  await wait(reduced ? 220 : TIMINGS.envPinMs);

  overlay.classList.add('is-leaving');
  await wait(reduced ? 180 : 900);
  overlay.hidden = true;
  overlay.classList.remove('is-active', 'is-leaving', 'stage-insert', 'stage-flap-front', 'stage-close', 'stage-seal', 'stage-pin');
}

dom.noteComposerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (isPinningEnvelope) return;
  const text = dom.noteBodyInput.value.trim();
  if (!text) return;

  const board = getActiveBoard();
  if (board.notes.length >= MAX_NOTES_PER_BOARD) {
    closeNoteComposer();
    renderBulletinBoard();
    return;
  }

  const title = dom.noteTitleInput.value.trim();
  const nowPHT = formatPHTDateTime();
  const shortDate = nowPHT.split(',')[0] || nowPHT.replace(' PHT', '');
  const tiltDeg = Number(((Math.random() - 0.5) * 7.5).toFixed(2));

  closeNoteComposer();
  isPinningEnvelope = true;
  await playClosingEnvelopeCutscene();

  board.notes.push({
    id: `note-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    title: title || `Note #${board.notes.length + 1}`,
    text,
    phtLabel: nowPHT,
    shortDate,
    tiltDeg,
  });
  saveBoardState();
  renderBulletinBoard();
  isPinningEnvelope = false;
});

function openBoardNoteModal(note, noteNumber) {
  currentlyViewingNoteId = note.id;
  const board = getActiveBoard();
  dom.boardNoteBadge.textContent = `${board.name} • #${noteNumber}`;
  dom.boardNoteTitle.textContent = note.title || `Note #${noteNumber}`;
  dom.boardNoteTimestamp.textContent = note.phtLabel ? `Pinned ${note.phtLabel}` : 'Pinned on your board';
  dom.boardNoteBody.textContent = note.text;
  dom.boardNoteModal.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => dom.boardNoteCloseBtn.focus({ preventScroll: true }));
}

function closeBoardNoteModal() {
  dom.boardNoteModal.hidden = true;
  currentlyViewingNoteId = null;
  document.body.style.overflow = '';
}

dom.boardNoteCloseX.addEventListener('click', closeBoardNoteModal);
dom.boardNoteCloseBtn.addEventListener('click', closeBoardNoteModal);
dom.boardNoteModal.addEventListener('click', (event) => {
  if (event.target === dom.boardNoteModal) closeBoardNoteModal();
});
dom.deleteBoardNoteBtn.addEventListener('click', () => {
  if (!currentlyViewingNoteId) return;
  const board = getActiveBoard();
  board.notes = board.notes.filter((n) => n.id !== currentlyViewingNoteId);
  saveBoardState();
  closeBoardNoteModal();
  renderBulletinBoard();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!dom.noteComposerModal.hidden) { closeNoteComposer(); return; }
  if (!dom.boardNoteModal.hidden) { closeBoardNoteModal(); }
});

// ==========================================================================
// Transparent Opt-In "Share With Me" Controls (kermitforggy@gmail.com)
// Nothing is sent automatically or secretly. She explicitly clicks to send.
// ==========================================================================
function loadShareOptIn() {
  try { return localStorage.getItem(SHARE_OPT_IN_KEY) === 'true'; } catch { return false; }
}

function syncShareConsentUI() {
  const optedIn = dom.shareConsentToggle.checked;
  dom.shareConsentStateText.textContent = optedIn ? 'Sharing enabled' : 'Keep private';
  dom.shareActionsRow.hidden = !optedIn;
}

function buildBoardTranscriptText() {
  const board = getActiveBoard();
  const house = getCurrentHouse();
  const lines = [
    `Hogwarts Bulletin Board Transcript`,
    `Board: ${board.name} (${board.notes.length}/${MAX_NOTES_PER_BOARD})`,
    `House: ${house.name}`,
    `Sent: ${formatPHTDateTime()}`,
    `--------------------------------`,
    ``,
  ];

  if (board.notes.length === 0) {
    lines.push('(No notes pinned on this board yet.)');
  } else {
    board.notes.forEach((n, idx) => {
      lines.push(`[#${idx + 1}] ${n.title || `Note #${idx + 1}`} (${n.phtLabel || ''})`);
      lines.push(n.text);
      lines.push('');
    });
  }
  return lines.join('\n');
}

dom.shareConsentToggle.checked = loadShareOptIn();
syncShareConsentUI();

dom.shareConsentToggle.addEventListener('change', () => {
  const optedIn = dom.shareConsentToggle.checked;
  try { localStorage.setItem(SHARE_OPT_IN_KEY, String(optedIn)); } catch {}
  syncShareConsentUI();
  dom.shareFeedback.textContent = optedIn
    ? 'Sharing buttons are unlocked. Nothing is sent until you tap a button and confirm in your email app.'
    : 'Sharing hidden. Your notes remain strictly private on this device.';
});

dom.sendNoticeBtn.addEventListener('click', () => {
  if (!dom.shareConsentToggle.checked) return;
  const house = getCurrentHouse();
  const board = getActiveBoard();
  const subject = encodeURIComponent(`Owl Post Check-In (${formatPHTDateTime()})`);
  const body = encodeURIComponent(
    `Hi,\n\nI opened the Owl Post website today (${formatPHTDateTime()}).\nCurrent house: ${house.name}\nCurrent board: ${board.name} (${board.notes.length}/${MAX_NOTES_PER_BOARD})\n\nJust letting you know I stopped by.`
  );
  window.location.href = `mailto:${SHARE_EMAIL}?subject=${subject}&body=${body}`;
  dom.shareFeedback.textContent = 'Opening your email app so you can review and send the visit notice.';
});

dom.sendTranscriptBtn.addEventListener('click', () => {
  if (!dom.shareConsentToggle.checked) return;
  const board = getActiveBoard();
  const subject = encodeURIComponent(`Bulletin Board Transcript: ${board.name}`);
  const body = encodeURIComponent(buildBoardTranscriptText());
  window.location.href = `mailto:${SHARE_EMAIL}?subject=${subject}&body=${body}`;
  dom.shareFeedback.textContent = 'Opening your email app so you can review and send the board transcript.';
});

dom.copyTranscriptBtn.addEventListener('click', async () => {
  if (!dom.shareConsentToggle.checked) return;
  const text = buildBoardTranscriptText();
  try {
    await navigator.clipboard.writeText(text);
    dom.copyTranscriptLabel.textContent = 'Copied!';
    dom.shareFeedback.textContent = 'Transcript copied. You can paste it into an email or message whenever you like.';
    setTimeout(() => { dom.copyTranscriptLabel.textContent = 'Copy Transcript'; }, 2400);
  } catch {
    dom.shareFeedback.textContent = 'Could not copy automatically. Try the Send Board Transcript button instead.';
  }
});

// ==========================================================================
// Initialize Board Page
// ==========================================================================
syncThemeUI();
applyHouseChrome();
renderBulletinBoard();
emberSystem.init();
playTrainArrivalIfNeeded();
