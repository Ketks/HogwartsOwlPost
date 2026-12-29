/* ==========================================================================
   The Hogwarts Owl Post — Account-Scoped Autosave, Reset-on-Switch & Sync
   --------------------------------------------------------------------------
   Fixes:
   1. Account switching resets in-memory progress back to 0 (and loads that
      account's own scoped local cache + Supabase Postgres row).
   2. Autosaves on every roll, archive reset, mode switch, house change,
      theme toggle, board note pin/delete/rename/style/import, and consent
      toggle, plus beforeunload/visibilitychange flush.
   3. Guards against stale/failed Supabase calls doing nothing silently.
   4. Removes duplicate resetToZeroForAccount definitions and scopes share
      opt-in per active userId.
   ========================================================================== */

'use strict';

// 1. Personalization settings
const PERSONALIZATION = {
  fullName: 'Carla Nicole Baculio Ecalla',
  namePool: ['Nicole', 'Carla', 'Ecalla'],
  emojiPool: ['🥺', '❤️', '🎉', '🎊', '✌️', '🔥'],
  salutationStyles: [
    (name) => `Hey ${name},`,
    (name) => `Hi ${name},`,
    (name) => `${name},`,
    (name) => `Hey there, ${name}.`,
  ],
  signOffLines: [
    'I meant every word I wrote here.\nYour Hogwarts Owl',
    'Take it slow today, I am not going anywhere.\nYour Hogwarts Owl',
    'Always here when you feel like talking.\nYour Hogwarts Owl',
    'Whenever you need a word, just roll again.\nYour Hogwarts Owl',
  ],
  postmark: 'Owl Post • Just for you',
};

// 2. Cutscene timing constants (milliseconds)
const CUTSCENE_TIMINGS = {
  holidayHoldMs: 1450,
  holidayFadeOutMs: 500,
  postHolidayPauseMs: 120,
  hatLineFadeMs: 400,
  hatLineHoldMs: 1200,
  hatSceneFadeOutMs: 800,
  postHatPauseMs: 200,
  diceRollMs: 1800,
  afterLandPauseMs: 450,
  revealHoldMs: 1400,
  revealFadeOutMs: 450,
  owlPreLetterMs: 2100,
  owlExitTailMs: 900,
  modalCloseMs: 350,
  trainSwapMs: 1650,
  trainTotalMs: 3400,
  envInsertMs: 750,
  envCloseFlapMs: 750,
  envSealStampMs: 550,
  envHoldMs: 350,
  envPinMs: 650,
};

const SUPABASE_CONFIG = {
  url: (typeof window !== 'undefined' && window.__ENV__ && window.__ENV__.SUPABASE_URL) || '',
  anonKey: (typeof window !== 'undefined' && window.__ENV__ && window.__ENV__.SUPABASE_ANON_KEY) || '',
  table: 'owl_post_progress',
};

const SHARE_CONFIG = {
  targetEmail: 'kermitforggy@gmail.com',
  endpoint: 'https://formsubmit.co/ajax/kermitforggy@gmail.com',
};

const ANTI_REPEAT_CONFIG = {
  lessonHistoryLimit: 8,
  hardExcludeLast: 2,
  bookHistoryLimit: 4,
  bookCooldownPenalty: [0.38, 0.68, 0.85, 0.94],
  bookRarityBoost: { 1: 1.0, 2: 1.05, 3: 1.0, 4: 1.45, 5: 1.0, 6: 1.2 },
};

const HOUSES = {
  gryffindor: {
    id: 'gryffindor',
    name: 'Gryffindor',
    title: 'The Gryffindor Owl Post',
    eyebrow: 'Gryffindor Common Room',
    glyph: 'M32 16L35 24.5L44 25L36.8 30.2L39.5 39L32 33.8L24.5 39L27.2 30.2L20 25L29 24.5L32 16Z',
    greetings: [
      (name) => `Hey brave ${name},`,
      (name) => `Hey ${name}, steady heart.`,
      (name) => `Hi ${name}, courage can be quiet too.`,
      (name) => `${name}, you do not have to stand tall alone.`,
    ],
    hatLines: [
      'Hmm, let me take a quiet look.',
      'There is real honesty here, and a steady heart that keeps showing up even when tired.',
      'Better be... Gryffindor.',
    ],
  },
  hufflepuff: {
    id: 'hufflepuff',
    name: 'Hufflepuff',
    title: 'The Hufflepuff Owl Post',
    eyebrow: 'Hufflepuff Basement',
    glyph: 'M32 17C24 17 19 23 19 30C19 37 25 41 32 41C39 41 45 37 45 30C45 23 40 17 32 17ZM26 27C27.5 27 28.5 28 28.5 29.5C28.5 31 27.5 32 26 32C24.5 32 23.5 31 23.5 29.5C23.5 28 24.5 27 26 27ZM38 27C39.5 27 40.5 28 40.5 29.5C40.5 31 39.5 32 38 32C36.5 32 35.5 31 35.5 29.5C35.5 28 36.5 27 38 27Z',
    greetings: [
      (name) => `Hey ${name}, take your time.`,
      (name) => `Hi gentle ${name},`,
      (name) => `Hey ${name}, I am right here with you.`,
      (name) => `Good to see you, ${name}.`,
    ],
    hatLines: [
      'Ah, I sense patience here.',
      'Warm loyalty, gentle effort, and someone who deserves kindness without asking twice.',
      'Better be... Hufflepuff.',
    ],
  },
  ravenclaw: {
    id: 'ravenclaw',
    name: 'Ravenclaw',
    title: 'The Ravenclaw Owl Post',
    eyebrow: 'Ravenclaw Tower',
    glyph: 'M32 16L44 28L38 28L41 40L32 34L23 40L26 28L20 28L32 16Z',
    greetings: [
      (name) => `Hey thoughtful ${name},`,
      (name) => `Hi ${name}, slow your thoughts down.`,
      (name) => `${name}, take a calm minute.`,
      (name) => `Hey ${name}, clear skies ahead.`,
    ],
    hatLines: [
      'A thoughtful mind, indeed.',
      'Deep feelings carefully weighed, quiet wisdom, and a heart that notices what others miss.',
      'Better be... Ravenclaw.',
    ],
  },
  slytherin: {
    id: 'slytherin',
    name: 'Slytherin',
    title: 'The Slytherin Owl Post',
    eyebrow: 'Slytherin Dungeon',
    glyph: 'M24 38C24 32 34 32 34 26C34 22 30 20 26 20C22 20 21 17 24 15M32 41C38 41 42 36 42 30C42 24 37 22 32 22',
    greetings: [
      (name) => `Hey ${name}, protect your peace.`,
      (name) => `Hi ${name}, stay steady.`,
      (name) => `${name}, no need to keep your guard up here.`,
      (name) => `Hey ${name}, you know who truly stays.`,
    ],
    hatLines: [
      'Interesting, very composed on the outside.',
      'Quiet resilience, careful trust, and someone who guards what truly matters.',
      'Better be... Slytherin.',
    ],
  },
};

const CONFIRMED_LUNAR_HOLIDAYS = {};
const EXACT_DATE_HOLIDAYS = {
  '2027-02-06': { name: 'Chinese New Year', category: 'Special Non-Working Day', headline: 'Happy Chinese New Year!', subtext: 'Wishing you a calm, steady start to the new lunar year.', eventKey: null },
  '2027-02-25': { name: 'EDSA People Power Revolution Anniversary', category: 'Special Working Day', headline: 'EDSA Anniversary', subtext: 'Hope your day feels steady, clear, and lighter than yesterday.', eventKey: null },
  '2027-03-25': { name: 'Maundy Thursday', category: 'Regular Holiday', headline: 'A Quiet Maundy Thursday', subtext: 'Take today slowly. Quiet hours help restore a tired heart.', eventKey: null },
  '2027-03-26': { name: 'Good Friday', category: 'Regular Holiday', headline: 'A Peaceful Good Friday', subtext: 'Let today move gently. Rest is allowed without explanation.', eventKey: null },
  '2027-03-27': { name: 'Black Saturday', category: 'Special Non-Working Day', headline: 'A Calm Black Saturday', subtext: 'Quiet waiting still leads to brighter mornings ahead.', eventKey: null },
  '2027-08-30': { name: 'National Heroes Day', category: 'Regular Holiday', headline: 'Happy National Heroes Day!', subtext: 'Take a well-earned pause and breathe a little easier today.', eventKey: null },
};

const ANNUAL_HOLIDAYS = {
  '01-01': { name: "New Year's Day", category: 'Regular Holiday', headline: 'Happy New Year!', subtext: 'Thankful to step into a fresh year with you still here.', eventKey: 'newyear' },
  '02-14': { name: "Valentine's Day", category: 'Special Day', headline: "Happy Valentine's Day", subtext: 'Whether today feels bright or heavy, you do not have to hide how you feel.', eventKey: 'valentines' },
  '04-09': { name: 'Araw ng Kagitingan', category: 'Regular Holiday', headline: 'Araw ng Kagitingan', subtext: 'Quiet courage still counts, especially on days that test you.', eventKey: null },
  '05-01': { name: 'Labor Day', category: 'Regular Holiday', headline: 'Happy Labor Day!', subtext: 'You have been working hard. Give yourself real rest today.', eventKey: null },
  '06-12': { name: 'Independence Day', category: 'Regular Holiday', headline: 'Happy Independence Day!', subtext: 'Wishing you peace of mind and a lighter kind of freedom today.', eventKey: null },
  '08-21': { name: 'Ninoy Aquino Day', category: 'Special Non-Working Day', headline: 'Ninoy Aquino Day', subtext: 'Hope you get a quiet pause to reset and catch your breath.', eventKey: null },
  '11-01': { name: "All Saints' Day", category: 'Special Non-Working Day', headline: "All Saints' Day", subtext: 'Sending quiet warmth to you and everyone you hold dear.', eventKey: null },
  '11-02': { name: "All Souls' Day", category: 'Special Non-Working Day', headline: "All Souls' Day", subtext: 'Thinking of you on this quiet day. Take things gently.', eventKey: null },
  '11-30': { name: 'Bonifacio Day', category: 'Regular Holiday', headline: 'Happy Bonifacio Day!', subtext: 'Stay steady and give yourself time to rest today.', eventKey: null },
  '12-08': { name: 'Feast of the Immaculate Conception of Mary', category: 'Special Non-Working Day', headline: 'A Blessed Feast Day', subtext: 'Wishing you calm thoughts and gentle peace throughout the day.', eventKey: null },
  '12-24': { name: 'Christmas Eve', category: 'Special Non-Working Day', headline: 'Merry Christmas Eve!', subtext: 'Thankful for another season together after everything we learned this year.', eventKey: 'christmas' },
  '12-25': { name: 'Christmas Day', category: 'Regular Holiday', headline: 'Merry Christmas!', subtext: 'Grateful to celebrate Christmas with you once again.', eventKey: 'christmas' },
  '12-30': { name: 'Rizal Day', category: 'Regular Holiday', headline: 'Rizal Day', subtext: 'A calm day near the end of the year. Pause and look back gently.', eventKey: null },
  '12-31': { name: 'Last Day of the Year', category: 'Special Non-Working Day', headline: "Happy New Year's Eve!", subtext: 'Leaving the heavy moments behind and stepping forward clearly.', eventKey: 'newyear' },
};

const SPECIAL_EVENT_LETTERS = {
  valentines: {
    paragraphs: [
      'Did I do something wrong, or are you just feeling down about something? Nevertheless, I still want to say this honestly today. I overthink easily when I feel like I might be at fault, so if you are ever feeling not yourself, please let me know. A word is really enough.',
      'I am tired on some days too, yet I still want to continue what we have right now. I did not ask for you just for fun, and I meant everything I said. Even if today feels heavy instead of celebratory, I am still glad to have you.',
    ],
    quote: '“You never have to pretend today feels bright when your heart feels heavy.”',
  },
  christmas: {
    paragraphs: [
      'I am thankful to celebrate Christmas with you once again, and I hope we get to welcome the New Year together as well. We went through months with misunderstandings and changed a lot along the way learning how to understand each other, yet neither of us willingly gave up.',
      'If you are feeling quiet or drained even during the holidays, take things slowly and let yourself breathe. I will always be grateful for having you as a friend and for what we have been growing into.',
    ],
    quote: '“Thankful we never gave up learning how to understand each other.”',
  },
  newyear: {
    paragraphs: [
      'As we step into a new year, I am genuinely thankful for every honest moment we made it through together. Even the difficult months taught us how to slow down, listen better, and appreciate each other more clearly.',
      'You do not have to carry every old worry into the coming days. Cool off when you need to, take things one calm step at a time, and know I am still serious about everything I promised you.',
    ],
    quote: '“A new year does not ask for perfection, just steady honesty.”',
  },
};

function getPHTContext() {
  const now = new Date();
  let params = null;
  try { params = new URLSearchParams(window.location.search); } catch {}
  const previewDate = params && params.get('previewDate');
  const previewHourRaw = params && params.get('previewHour');

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = {};
  for (const part of formatter.formatToParts(now)) parts[part.type] = part.value;

  let year = parts.year;
  let month = parts.month;
  let day = parts.day;
  let weekday = parts.weekday;
  let hour = parseInt(parts.hour, 10) % 24;

  if (previewDate && /^\d{4}-\d{2}-\d{2}$/.test(previewDate)) {
    [year, month, day] = previewDate.split('-');
    const parsed = new Date(`${previewDate}T12:00:00+08:00`);
    weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', weekday: 'long' }).format(parsed);
  }
  if (previewHourRaw !== null && !Number.isNaN(parseInt(previewHourRaw, 10))) {
    hour = Math.max(0, Math.min(23, parseInt(previewHourRaw, 10)));
  }

  const isoDate = `${year}-${month}-${day}`;
  const mmdd = `${month}-${day}`;
  const holiday = CONFIRMED_LUNAR_HOLIDAYS[isoDate] || EXACT_DATE_HOLIDAYS[isoDate] || ANNUAL_HOLIDAYS[mmdd] || null;

  let period = 'evening';
  let periodLabel = 'Evening';
  let timeOpening = 'Take a moment to unwind this evening.';
  if (hour >= 5 && hour < 12) {
    period = 'morning';
    periodLabel = 'Morning';
    timeOpening = `Good morning. I hope this ${weekday} starts gently for you.`;
  } else if (hour >= 12 && hour < 17) {
    period = 'afternoon';
    periodLabel = 'Afternoon';
    timeOpening = `It is ${weekday} afternoon. Pause for a breath if the day already feels long.`;
  } else if (hour >= 17 && hour < 21) {
    period = 'evening';
    periodLabel = 'Evening';
    timeOpening = `It is ${weekday} evening. You made it through most of the day already.`;
  } else {
    period = 'late_night';
    periodLabel = 'Late Night';
    timeOpening = `It is late on ${weekday}. If your mind is still running, let things slow down here.`;
  }

  let dayNote = '';
  if (weekday === 'Monday' && period === 'morning') dayNote = 'Mondays can feel heavy early on, so go slowly with yourself.';
  else if (weekday === 'Friday' && hour >= 12) dayNote = 'It is Friday. You made it through the week.';
  else if (weekday === 'Sunday' && hour >= 16) dayNote = 'Sunday evenings can bring quiet overthinking before a new week.';

  return { isoDate, mmdd, weekday, hour, period, periodLabel, holiday, timeOpening, dayNote };
}

const BOOKS = [
  { id: 1, numeral: 'I', short: 'Stone', title: "Sorcerer's Stone", count: 5 },
  { id: 2, numeral: 'II', short: 'Chamber', title: 'Chamber of Secrets', count: 4 },
  { id: 3, numeral: 'III', short: 'Azkaban', title: 'Prisoner of Azkaban', count: 5 },
  { id: 4, numeral: 'IV', short: 'Goblet', title: 'Goblet of Fire', count: 1 },
  { id: 5, numeral: 'V', short: 'Phoenix', title: 'Order of the Phoenix', count: 5 },
  { id: 6, numeral: 'VI', short: 'Prince', title: 'Half-Blood Prince', count: 2 },
];

const LESSON_TEMPLATES = [
  ['f1-transfiguration', 1, 'Transfiguration', 'Slow change still counts as real progress.', 'An inch forward on a tiring day still counts.'],
  ['f1-potions', 1, 'Potions', 'Take the pot off high heat first. Clarity comes after.', 'Let things settle before you decide what they mean.'],
  ['f1-flying', 1, 'Flying', 'Wobbling is normal when you are learning to stay steady.', 'Reading the weather honestly is part of flying well.'],
  ['f1-dada', 1, 'Defense Against the Dark Arts', 'Saying one honest word beats carrying everything in silence.', 'Honesty keeps the quiet hours from feeling so heavy.'],
  ['f1-charms', 1, 'Charms', 'A lighter touch usually lifts more than forcing it.', 'Small everyday kindness quietly carries you through.'],
  ['f2-herbology', 2, 'Herbology', 'Growth rarely feels quiet while you are right in the middle of it.', 'Nothing grows stronger from being yelled at to hurry.'],
  ['f2-dada', 2, 'Defense Against the Dark Arts', 'Slowing down keeps a small storm from turning bigger.', 'Filter out the noise first. Clear thinking comes next.'],
  ['f2-transfiguration', 2, 'Transfiguration', 'An imperfect try still holds real value.', 'You deserve the same fairness you offer everyone else.'],
  ['f2-dueling-club', 2, 'Dueling Club', 'Stepping back to shield your peace helps everyone involved.', 'Respect matters most during tense moments, not only easy ones.'],
  ['f3-divination', 3, 'Divination', 'Most worst-case predictions are just guesses, not facts.', 'Asking plainly beats guessing in the fog.'],
  ['f3-care-magical-creatures', 3, 'Care of Magical Creatures', 'Patience and respect always go further than pushing.', 'Even steady hearts deserve a calm, gentle pace.'],
  ['f3-dada', 3, 'Defense Against the Dark Arts', 'Small comforts still help carry you out of a cold day.', 'Start with the basics when your energy runs low.'],
  ['f3-boggart-defense', 3, 'Boggart Defense (Riddikulus)', 'What looks huge in the dark usually shrinks once you name it.', 'Worries echo louder when you keep them locked inside.'],
  ['f3-patronus-practice', 3, 'Patronus Practice', 'One real memory of warmth is enough to steady the dark.', 'A faint flicker of calm still pushes back the fog.'],
  ['f4-moody-dada', 4, "Moody's Defense Against the Dark Arts", 'Being honest about how you feel is part of staying grounded.', 'Notice who actually stays consistent when days get hard.'],
  ['f5-dada', 5, 'Defense Against the Dark Arts', 'A quiet space helps, and you do not have to disappear to find one.', 'Steady support turns heavy weeks into manageable ones.'],
  ['f5-divination', 5, 'Divination', 'Being misunderstood for a moment does not change your worth.', 'Listening carefully clears up more than quick assumptions.'],
  ['f5-potions', 5, 'Potions', 'Rest tonight first so you can think clearly tomorrow.', 'Calm consistency outlasts exhausting perfection.'],
  ['f5-choir', 5, 'Choir', 'A soft voice still shapes the whole song.', 'Your own note belongs in the harmony.'],
  ['f5-occlumency', 5, 'Occlumency', 'Give your mind a quiet pause before letting thoughts take over.', 'Not every loud thought deserves to be answered tonight.'],
  ['f6-potions', 6, "Potions (Slughorn's Felix Felicis & Draught of Living Death)", 'A gentle method often brings better luck than forcing the outcome.', 'Steady patience leaves room for good turns to land.'],
  ['f6-apparition', 6, 'Apparition (Nonverbal Precision)', 'Move steadily enough to bring your whole heart with you.', 'Clear direction always matters more than rushing.'],
];

const LESSONS = LESSON_TEMPLATES.map(([id, book, lesson, q1, q2]) => ({
  id,
  book,
  lesson,
  batches: [
    {
      paragraphs: [
        `In ${lesson}, rushing rarely helps when your mind is already tired. Give yourself room to breathe and take things one honest step at a time.`,
        'I still appreciate how we keep learning to understand each other along the way, and I meant it when I said I am not walking away.',
      ],
      quote: `“${q1}”`,
    },
    {
      paragraphs: [
        `Even when ${lesson} feels heavy or unfamiliar, a calm pause does more than forcing an answer tonight.`,
        'Take care of the basics first, stay honest about how you feel, and roll again whenever you need another word.',
      ],
      quote: `“${q2}”`,
    },
  ],
}));

// ==========================================================================
// Account-Scoped Storage Keys (Fixes cross-account bleed & resets to 0)
// ==========================================================================
const STORAGE_KEY_PREFIX = 'gryffindor-owl-post-state-v2';
const BOARD_STORAGE_KEY_PREFIX = 'hogwarts-owl-boards-v1';
const SHARE_OPT_IN_KEY_PREFIX = 'hogwarts-owl-share-optin-v1';
const THEME_KEY = 'gryffindor-owl-theme';
const HOUSE_KEY = 'hogwarts-owl-house';
const ACCOUNT_STORAGE_KEY = 'hogwarts-owl-account-v1';
const SOUND_MUTED_KEY = 'hogwarts-owl-sound-muted-v1';
const SUPABASE_URL_STORAGE_KEY = 'hogwarts-owl-supabase-url-v1';
const SUPABASE_ANON_STORAGE_KEY = 'hogwarts-owl-supabase-anon-v1';
const CLIENT_INSTANCE_ID = `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const MAX_NOTES_PER_BOARD = 25;

function getScopeSuffix(userId) {
  return userId ? `user:${userId}` : 'guest';
}

function scopedKey(prefix, userId) {
  return `${prefix}:${getScopeSuffix(userId)}`;
}

function createZeroState(houseFallback = 'gryffindor', houseChosen = false) {
  return {
    totalRolls: 0,
    recentLessonIds: [],
    recentBooks: [],
    discoveredIds: [],
    batchNumber: 0,
    mode: 'normal',
    endlessUnlocked: false,
    endlessHistory: [],
    lastEndlessCombo: null,
    house: HOUSES[houseFallback] ? houseFallback : 'gryffindor',
    houseChosen,
  };
}

function createDefaultBoard(index = 1, style = 'cork') {
  return {
    id: `board-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: index === 1 ? 'My Quiet Board' : `Board ${index}`,
    style,
    createdAt: new Date().toISOString(),
    notes: [],
  };
}

function createZeroBoardState() {
  const first = createDefaultBoard(1, 'cork');
  return { activeBoardId: first.id, boards: [first] };
}

function loadAccountState() {
  const fallback = {
    signedIn: false,
    userId: '',
    email: '',
    pendingSync: false,
    lastSyncedAt: '',
    lastLocalChangeAt: '',
  };
  try {
    const raw = localStorage.getItem(ACCOUNT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      signedIn: Boolean(parsed.signedIn && parsed.userId),
      userId: typeof parsed.userId === 'string' ? parsed.userId : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      pendingSync: Boolean(parsed.pendingSync),
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '',
      lastLocalChangeAt: typeof parsed.lastLocalChangeAt === 'string' ? parsed.lastLocalChangeAt : '',
    };
  } catch {
    return fallback;
  }
}

let accountState = loadAccountState();

function loadScopedState(userId) {
  const fallback = createZeroState('gryffindor', false);
  try {
    if (!userId) {
      const savedHouse = localStorage.getItem(HOUSE_KEY);
      if (savedHouse && HOUSES[savedHouse]) {
        fallback.house = savedHouse;
        fallback.houseChosen = true;
      }
    }
    const raw = localStorage.getItem(scopedKey(STORAGE_KEY_PREFIX, userId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      totalRolls: Number.isFinite(parsed.totalRolls) ? parsed.totalRolls : 0,
      recentLessonIds: Array.isArray(parsed.recentLessonIds) ? parsed.recentLessonIds : [],
      recentBooks: Array.isArray(parsed.recentBooks) ? parsed.recentBooks : [],
      discoveredIds: Array.isArray(parsed.discoveredIds) ? parsed.discoveredIds : [],
      batchNumber: Number.isFinite(parsed.batchNumber) ? parsed.batchNumber : 0,
      mode: parsed.mode === 'endless' && parsed.endlessUnlocked ? 'endless' : 'normal',
      endlessUnlocked: Boolean(parsed.endlessUnlocked),
      endlessHistory: Array.isArray(parsed.endlessHistory) ? parsed.endlessHistory : [],
      lastEndlessCombo: typeof parsed.lastEndlessCombo === 'string' ? parsed.lastEndlessCombo : null,
      house: HOUSES[parsed.house] ? parsed.house : fallback.house,
      houseChosen: Boolean(parsed.houseChosen) || (Number(parsed.totalRolls) > 0),
    };
  } catch {
    return fallback;
  }
}

function loadScopedBoardState(userId) {
  const fallback = createZeroBoardState();
  try {
    const raw = localStorage.getItem(scopedKey(BOARD_STORAGE_KEY_PREFIX, userId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.boards) || parsed.boards.length === 0) return fallback;
    const valid = parsed.boards.some((b) => b.id === parsed.activeBoardId);
    return { activeBoardId: valid ? parsed.activeBoardId : parsed.boards[0].id, boards: parsed.boards };
  } catch {
    return fallback;
  }
}

function loadShareOptIn(userId = accountState.userId) {
  try { return localStorage.getItem(scopedKey(SHARE_OPT_IN_KEY_PREFIX, userId)) === 'true'; }
  catch { return false; }
}

function saveShareOptIn(value, userId = accountState.userId) {
  try { localStorage.setItem(scopedKey(SHARE_OPT_IN_KEY_PREFIX, userId), String(Boolean(value))); }
  catch {}
}

let state = loadScopedState(accountState.userId);
let boardState = loadScopedBoardState(accountState.userId);
let syncDebounceTimer = null;
let isAnimating = false;
let isSorting = false;
let isSortingDismissible = false;
let pendingCompletionCheck = false;
let lastFocusedBeforeModal = null;
let lastUsedName = null;
let lastUsedEmoji = null;
let currentSpin = { x: -18, y: 28 };
let isTraveling = false;
let isPinningEnvelope = false;
let currentlyViewingNoteId = null;

let supabaseClient = null;
let supabaseRealtimeChannel = null;
let currentSupabaseSession = null;
let isSyncInFlight = false;

const FACE_ROTATIONS = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: 180 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  5: { x: -90, y: 0 },
  6: { x: 90, y: 0 },
};

function saveAccountState() {
  try { localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(accountState)); } catch {}
}

function markLocalChange() {
  if (!accountState) return;
  accountState.lastLocalChangeAt = new Date().toISOString();
  if (accountState.signedIn) {
    accountState.pendingSync = true;
  }
  saveAccountState();
  if (typeof syncAccountHeaderUI === 'function') syncAccountHeaderUI();
  if (typeof syncAccountModalUI === 'function') syncAccountModalUI();
}

function saveState(skipCloudPush = false) {
  try {
    if (accountState.signedIn && accountState.userId) {
      localStorage.setItem(scopedKey(STORAGE_KEY_PREFIX, accountState.userId), JSON.stringify(state));
    } else if (state.houseChosen) {
      localStorage.setItem(HOUSE_KEY, state.house);
    }
  } catch {}
  if (!skipCloudPush) {
    markLocalChange();
    scheduleCloudAutoPush();
  }
}

function saveBoardState(skipCloudPush = false) {
  try {
    if (accountState.signedIn && accountState.userId) {
      localStorage.setItem(scopedKey(BOARD_STORAGE_KEY_PREFIX, accountState.userId), JSON.stringify(boardState));
    }
  } catch {}
  if (!skipCloudPush) {
    markLocalChange();
    scheduleCloudAutoPush();
  }
}

function pickRandomRecipientName() {
  const pool = PERSONALIZATION.namePool;
  const options = pool.length > 1 ? pool.filter((n) => n !== lastUsedName) : pool;
  const chosen = options[Math.floor(Math.random() * options.length)];
  lastUsedName = chosen;
  return chosen;
}

function pickRandomEmoji() {
  const pool = PERSONALIZATION.emojiPool;
  const options = pool.length > 1 ? pool.filter((e) => e !== lastUsedEmoji) : pool;
  const chosen = options[Math.floor(Math.random() * options.length)];
  lastUsedEmoji = chosen;
  return chosen;
}

function pickRandomSignOff() {
  const lines = PERSONALIZATION.signOffLines;
  const base = lines[Math.floor(Math.random() * lines.length)];
  const emoji = Math.random() < 0.72 ? ` ${pickRandomEmoji()}` : '';
  return `${base}${emoji}`;
}

function pickHouseGreeting(name, houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  const list = house.greetings || PERSONALIZATION.salutationStyles;
  return list[Math.floor(Math.random() * list.length)](name);
}

function adaptTimeWord(text, ctx) {
  const isDay = ctx.period === 'morning' || ctx.period === 'afternoon';
  if (!isDay) return text;
  return text
    .replace(/\btonight\b/gi, 'today')
    .replace(/\bSleep first, think clearly in the morning,/gi, 'Step back for a quiet break first,')
    .replace(/\bRest tonight first so you can think clearly tomorrow\./gi, 'Take a real pause today so your mind feels clearer.')
    .replace(/\bthe quiet hours\b/gi, 'the heavy hours')
    .replace(/\bthis evening\b/gi, 'right now')
    .replace(/\bthe whole night\b/gi, 'the whole day');
}

// DOM References
const dom = {
  brandTitle: document.getElementById('brandTitle'),
  brandEyebrow: document.getElementById('brandEyebrow'),
  brandCrestGlyph: document.getElementById('brandCrestGlyph'),
  modeBannerText: document.getElementById('modeBannerText'),
  accountBtn: document.getElementById('accountBtn'),
  accountBtnLabel: document.getElementById('accountBtnLabel'),
  accountModePill: document.getElementById('accountModePill'),
  syncStatusDot: document.getElementById('syncStatusDot'),
  houseBtn: document.getElementById('houseBtn'),
  houseBtnLabel: document.getElementById('houseBtnLabel'),
  archiveToggleBtn: document.getElementById('archiveToggleBtn'),
  enterEndlessBtn: document.getElementById('enterEndlessBtn'),
  endlessLogBtn: document.getElementById('endlessLogBtn'),
  endlessCountBadge: document.getElementById('endlessCountBadge'),
  backToNormalBtn: document.getElementById('backToNormalBtn'),
  themeToggle: document.getElementById('themeToggle'),
  themeLabel: document.getElementById('themeLabel'),
  soundToggleBtn: document.getElementById('soundToggleBtn'),
  soundOnIcon: document.getElementById('soundOnIcon'),
  soundOffIcon: document.getElementById('soundOffIcon'),
  soundToggleLabel: document.getElementById('soundToggleLabel'),
  diceView: document.getElementById('diceView'),
  bulletinView: document.getElementById('bulletinView'),
  diceArena: document.querySelector('.dice-arena'),
  diceCube: document.getElementById('diceCube'),
  rollBtn: document.getElementById('rollBtn'),
  rollBtnLabel: document.getElementById('rollBtnLabel'),
  statusText: document.getElementById('statusText'),
  totalRolls: document.getElementById('totalRolls'),
  lastRollMeta: document.getElementById('lastRollMeta'),
  discoveredBadge: document.getElementById('discoveredBadge'),
  lessonArchive: document.getElementById('lessonArchive'),
  archiveTitle: document.getElementById('archiveTitle'),
  archiveCloseBtn: document.getElementById('archiveCloseBtn'),
  archiveGrid: document.getElementById('archiveGrid'),
  resetHistoryBtn: document.getElementById('resetHistoryBtn'),
  endlessPanel: document.getElementById('endlessPanel'),
  endlessCloseBtn: document.getElementById('endlessCloseBtn'),
  endlessList: document.getElementById('endlessList'),
  endlessToNormalLink: document.getElementById('endlessToNormalLink'),
  holidaySplashOverlay: document.getElementById('holidaySplashOverlay'),
  holidayBadgeText: document.getElementById('holidayBadgeText'),
  holidayHeadline: document.getElementById('holidayHeadline'),
  holidaySubtext: document.getElementById('holidaySubtext'),
  sortingOverlay: document.getElementById('sortingOverlay'),
  sortingCloseX: document.getElementById('sortingCloseX'),
  sortingTitle: document.getElementById('sortingTitle'),
  sortingSpeech: document.getElementById('sortingSpeech'),
  houseGrid: document.getElementById('houseGrid'),
  completionModal: document.getElementById('completionModal'),
  completionCopy: document.getElementById('completionCopy'),
  completionResetBtn: document.getElementById('completionResetBtn'),
  completionEndlessBtn: document.getElementById('completionEndlessBtn'),
  owlOverlay: document.getElementById('owlOverlay'),
  boardNavBtn: document.getElementById('boardNavBtn'),
  boardNavLabel: document.getElementById('boardNavLabel'),
  boardNavBadge: document.getElementById('boardNavBadge'),
  backToDiceBtn: document.getElementById('backToDiceBtn'),
  activeBoardTitle: document.getElementById('activeBoardTitle'),
  renameBoardBtn: document.getElementById('renameBoardBtn'),
  clearBoardBtn: document.getElementById('clearBoardBtn'),
  removeBoardBtn: document.getElementById('removeBoardBtn'),
  boardCapacityText: document.getElementById('boardCapacityText'),
  typeNoteBtn: document.getElementById('typeNoteBtn'),
  boardTabs: document.getElementById('boardTabs'),
  boardStylePicker: document.getElementById('boardStylePicker'),
  exportBoardBtn: document.getElementById('exportBoardBtn'),
  importBoardBtn: document.getElementById('importBoardBtn'),
  importBoardFileInput: document.getElementById('importBoardFileInput'),
  boardFullBanner: document.getElementById('boardFullBanner'),
  createNewBoardBtn: document.getElementById('createNewBoardBtn'),
  bulletinSurface: document.getElementById('bulletinSurface'),
  envelopeGrid: document.getElementById('envelopeGrid'),
  shareConsentToggle: document.getElementById('shareConsentToggle'),
  shareConsentStateText: document.getElementById('shareConsentStateText'),
  shareActionsRow: document.getElementById('shareActionsRow'),
  shareFeedback: document.getElementById('shareFeedback'),
  accountModal: document.getElementById('accountModal'),
  accountCloseX: document.getElementById('accountCloseX'),
  authStatusBadge: document.getElementById('authStatusBadge'),
  authSignedOutView: document.getElementById('authSignedOutView'),
  authSignedInView: document.getElementById('authSignedInView'),
  authTabOtp: document.getElementById('authTabOtp'),
  authTabPassword: document.getElementById('authTabPassword'),
  authOtpForm: document.getElementById('authOtpForm'),
  authOtpEmailInput: document.getElementById('authOtpEmailInput'),
  authOtpCodeWrap: document.getElementById('authOtpCodeWrap'),
  authOtpCodeInput: document.getElementById('authOtpCodeInput'),
  authVerifyOtpBtn: document.getElementById('authVerifyOtpBtn'),
  authSendOtpBtn: document.getElementById('authSendOtpBtn'),
  authPasswordForm: document.getElementById('authPasswordForm'),
  authEmailInput: document.getElementById('authEmailInput'),
  authPasswordInput: document.getElementById('authPasswordInput'),
  authSignInPasswordBtn: document.getElementById('authSignInPasswordBtn'),
  authSignUpPasswordBtn: document.getElementById('authSignUpPasswordBtn'),
  authResetPasswordBtn: document.getElementById('authResetPasswordBtn'),
  supabaseSetupBox: document.getElementById('supabaseSetupBox'),
  supabaseUrlInput: document.getElementById('supabaseUrlInput'),
  supabaseAnonKeyInput: document.getElementById('supabaseAnonKeyInput'),
  saveSupabaseConfigBtn: document.getElementById('saveSupabaseConfigBtn'),
  authProfileEmail: document.getElementById('authProfileEmail'),
  authSyncMeta: document.getElementById('authSyncMeta'),
  supabaseSyncNowBtn: document.getElementById('supabaseSyncNowBtn'),
  supabaseSignOutBtn: document.getElementById('supabaseSignOutBtn'),
  syncFeedback: document.getElementById('syncFeedback'),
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
  lessonRevealOverlay: document.getElementById('lessonRevealOverlay'),
  revealBookText: document.getElementById('revealBookText'),
  revealLessonText: document.getElementById('revealLessonText'),
  letterModal: document.getElementById('letterModal'),
  letterLessonBadge: document.getElementById('letterLessonBadge'),
  letterBookSubtitle: document.getElementById('letterBookSubtitle'),
  letterLessonTitle: document.getElementById('letterLessonTitle'),
  letterPostmark: document.getElementById('letterPostmark'),
  letterBody: document.getElementById('letterBody'),
  letterQuote: document.getElementById('letterQuote'),
  letterSignoff: document.getElementById('letterSignoff'),
  letterCloseX: document.getElementById('letterCloseX'),
  letterCloseBtn: document.getElementById('letterCloseBtn'),
  waxSealBtn: document.getElementById('waxSealBtn'),
  emberCanvas: document.getElementById('emberCanvas'),
};

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReducedMotion = () => reducedMotionQuery.matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Web Audio Engine
const audioEngine = (() => {
  let ctx = null;
  let masterGain = null;
  let sfxBus = null;
  let musicBus = null;
  let musicLoopTimer = null;
  let currentTrack = 'main';
  let stepIndex = 0;
  let isMuted = false;
  let unlocked = false;
  let sharedNoiseBuffer = null;

  try { isMuted = localStorage.getItem(SOUND_MUTED_KEY) === 'true'; } catch {}

  function createNoiseBuffer(audioCtx, durationSec = 1.4) {
    const buffer = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * durationSec), audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = isMuted ? 0 : 0.85;
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.22;
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.7;
    musicBus.connect(masterGain);
    sfxBus.connect(masterGain);
    masterGain.connect(ctx.destination);
    sharedNoiseBuffer = createNoiseBuffer(ctx, 1.4);
    return ctx;
  }

  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (!unlocked) {
      unlocked = true;
      startMusicLoop();
    }
  }

  function syncMuteUI() {
    if (!dom.soundToggleBtn) return;
    dom.soundToggleBtn.setAttribute('aria-pressed', String(!isMuted));
    dom.soundToggleBtn.classList.toggle('is-muted', isMuted);
    dom.soundOnIcon.hidden = isMuted;
    dom.soundOffIcon.hidden = !isMuted;
    dom.soundToggleLabel.textContent = isMuted ? 'Muted' : 'Sound';
  }

  function toggleMute() {
    isMuted = !isMuted;
    try { localStorage.setItem(SOUND_MUTED_KEY, String(isMuted)); } catch {}
    const c = ensureContext();
    if (c && masterGain) masterGain.gain.setTargetAtTime(isMuted ? 0 : 0.85, c.currentTime, 0.08);
    if (!isMuted) unlock();
    syncMuteUI();
  }

  function playTone(freq, { type = 'sine', startOffset = 0, duration = 0.6, gain = 0.12, bus = 'sfx', slideToFreq = null } = {}) {
    if (isMuted) return;
    const c = ensureContext();
    if (!c) return;
    const t = c.currentTime + startOffset;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideToFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideToFreq), t + duration * 0.85);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(bus === 'music' ? musicBus : sfxBus);
    osc.start(t);
    osc.stop(t + duration + 0.04);
  }

  function playFilteredNoise({ startOffset = 0, duration = 0.3, gain = 0.08, freq = 600, freqEnd = 280 } = {}) {
    if (isMuted) return;
    const c = ensureContext();
    if (!c || !sharedNoiseBuffer) return;
    const t = c.currentTime + startOffset;
    const src = c.createBufferSource();
    src.buffer = sharedNoiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(sfxBus);
    src.start(t);
    src.stop(t + duration + 0.04);
  }

  const MAIN_SEQ = [493.88, 659.25, 783.99, 739.99, 659.25, 987.77, 880.0, 739.99, 0, 0];
  const BOARD_SEQ = [587.33, 659.25, 698.46, 880.0, 783.99, 698.46, 659.25, 587.33, 0, 0];

  function scheduleNextMusicStep() {
    if (!unlocked) return;
    const seq = currentTrack === 'board' ? BOARD_SEQ : MAIN_SEQ;
    const freq = seq[stepIndex % seq.length];
    stepIndex += 1;
    if (!isMuted && freq > 0) {
      playTone(freq, { type: currentTrack === 'board' ? 'triangle' : 'sine', duration: 0.7, gain: 0.08, bus: 'music' });
    }
    musicLoopTimer = setTimeout(scheduleNextMusicStep, 520);
  }

  function startMusicLoop() {
    clearTimeout(musicLoopTimer);
    if (unlocked) scheduleNextMusicStep();
  }

  function setMusicTrack(trackName) {
    if (currentTrack === trackName) return;
    currentTrack = trackName;
    stepIndex = 0;
    if (unlocked) startMusicLoop();
  }

  return {
    init() {
      syncMuteUI();
      if (dom.soundToggleBtn) dom.soundToggleBtn.addEventListener('click', toggleMute);
      const onGesture = () => {
        unlock();
        window.removeEventListener('pointerdown', onGesture);
        window.removeEventListener('keydown', onGesture);
      };
      window.addEventListener('pointerdown', onGesture, { passive: true });
      window.addEventListener('keydown', onGesture, { passive: true });
      document.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn || btn.disabled || btn.id === 'soundToggleBtn' || btn.id === 'rollBtn') return;
        unlock();
        playTone(320, { type: 'triangle', duration: 0.07, gain: 0.06 });
      });
    },
    unlock,
    setMusicTrack,
    playDiceRoll() {
      unlock();
      [0.05, 0.3, 0.6, 1.0].forEach((o, i) => playTone(230 + i * 40, { type: 'triangle', startOffset: o, duration: 0.08, gain: 0.06 }));
      playFilteredNoise({ startOffset: 0.05, duration: 1.2, gain: 0.08, freq: 420, freqEnd: 1200 });
    },
    playOwl() {
      unlock();
      playTone(520, { type: 'sine', startOffset: 0.25, duration: 0.4, gain: 0.1, slideToFreq: 430 });
    },
    playTrain() {
      unlock();
      playTone(293.66, { type: 'sawtooth', startOffset: 0.35, duration: 0.8, gain: 0.05 });
    },
    playLetterOpen() {
      unlock();
      playTone(659.25, { type: 'sine', duration: 0.6, gain: 0.08 });
    },
    playLetterClose() {
      unlock();
      playTone(493.88, { type: 'sine', duration: 0.4, gain: 0.07 });
    },
    playEnvelopeInsert() {
      unlock();
      playFilteredNoise({ duration: 0.35, gain: 0.06, freq: 1400, freqEnd: 800 });
    },
    playEnvelopeCloseFlap() {
      unlock();
      playFilteredNoise({ duration: 0.28, gain: 0.06, freq: 1100, freqEnd: 600 });
    },
    playWaxStamp() {
      unlock();
      playTone(145, { type: 'sine', duration: 0.25, gain: 0.12, slideToFreq: 80 });
    },
  };
})();

// Ember Canvas
const emberSystem = (() => {
  const ctx = dom.emberCanvas.getContext('2d');
  let width = 0;
  let height = 0;
  let embers = [];
  let sparks = [];
  let rafId = null;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    dom.emberCanvas.width = width * dpr;
    dom.emberCanvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function seed() {
    const count = width < 640 ? 16 : 26;
    embers = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1 + Math.random() * 2,
      vy: 0.18 + Math.random() * 0.3,
      alpha: 0.2 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  function frame() {
    ctx.clearRect(0, 0, width, height);
    const rgb = getComputedStyle(document.documentElement).getPropertyValue('--ember-color').trim() || '247, 188, 78';
    if (!prefersReducedMotion()) {
      for (const e of embers) {
        e.y -= e.vy;
        e.phase += 0.015;
        e.x += Math.sin(e.phase) * 0.25;
        if (e.y < -8) { e.y = height + 8; e.x = Math.random() * width; }
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${e.alpha})`;
        ctx.fill();
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx; s.y += s.vy; s.vy += 0.05; s.life -= 0.02;
        if (s.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${s.life})`;
        ctx.fill();
      }
    }
    rafId = requestAnimationFrame(frame);
  }

  return {
    init() {
      resize(); seed();
      window.addEventListener('resize', () => { resize(); seed(); });
      if (!rafId) rafId = requestAnimationFrame(frame);
    },
    burst(x, y, count = 24) {
      if (prefersReducedMotion()) return;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count;
        const sp = 1.6 + Math.random() * 3.5;
        sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.8, r: 2 + Math.random() * 2, life: 1 });
      }
    },
  };
})();

// House Theme & Sorting Hat
function applyHouseDesign(houseId, skipCloudPush = false) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  state.house = house.id;
  document.documentElement.setAttribute('data-house', house.id);
  dom.brandTitle.textContent = house.title;
  dom.brandEyebrow.textContent = house.eyebrow;
  dom.brandCrestGlyph.setAttribute('d', house.glyph);
  dom.houseBtnLabel.textContent = house.name;
  document.title = house.title;
  saveState(skipCloudPush);
  highlightCurrentHouseChoice();
}

function closeSortingHatOverlayImmediately() {
  isSortingDismissible = false;
  if (dom.sortingCloseX) dom.sortingCloseX.hidden = true;
  if (dom.sortingOverlay.hidden) return;
  dom.sortingOverlay.hidden = true;
  dom.sortingOverlay.classList.remove('is-open', 'is-talking', 'is-fading-out');
  document.body.classList.remove('app-is-veiled');
  document.body.style.overflow = '';
}

function highlightCurrentHouseChoice() {
  dom.houseGrid.querySelectorAll('[data-pick-house]').forEach((btn) => {
    btn.classList.toggle('is-current', btn.dataset.pickHouse === state.house);
  });
}

function openSortingHatOverlay({ allowClose = false } = {}) {
  if (isSorting) return;
  isSortingDismissible = Boolean(allowClose);
  if (dom.sortingCloseX) dom.sortingCloseX.hidden = !isSortingDismissible;
  highlightCurrentHouseChoice();
  dom.sortingOverlay.classList.remove('is-talking', 'is-fading-out', 'is-open');
  dom.sortingSpeech.classList.remove('is-swapping');
  dom.sortingTitle.textContent = 'The Sorting Hat';
  dom.sortingSpeech.textContent = 'Choose the house common room you would like to sit in today. Your letters, archive, and messages will stay safe.';
  dom.sortingOverlay.hidden = false;
  document.body.classList.add('app-is-veiled');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => dom.sortingOverlay.classList.add('is-open'));
}

async function setSpeechTextSlowly(text) {
  dom.sortingSpeech.classList.add('is-swapping');
  await wait(prefersReducedMotion() ? 160 : CUTSCENE_TIMINGS.hatLineFadeMs);
  dom.sortingSpeech.textContent = text;
  dom.sortingSpeech.classList.remove('is-swapping');
  await wait(prefersReducedMotion() ? 450 : CUTSCENE_TIMINGS.hatLineHoldMs);
}

async function handleHouseSelection(houseId) {
  if (isSorting || !HOUSES[houseId]) return;
  isSorting = true;
  audioEngine.unlock();
  dom.sortingOverlay.classList.add('is-talking');
  dom.sortingTitle.textContent = 'The Sorting Hat Speaks';
  for (const line of HOUSES[houseId].hatLines) await setSpeechTextSlowly(line);

  dom.sortingOverlay.classList.remove('is-open');
  dom.sortingOverlay.classList.add('is-fading-out');
  await wait(prefersReducedMotion() ? 220 : CUTSCENE_TIMINGS.hatSceneFadeOutMs);
  dom.sortingOverlay.hidden = true;
  dom.sortingOverlay.classList.remove('is-talking', 'is-fading-out');
  document.body.style.overflow = '';

  await wait(prefersReducedMotion() ? 100 : CUTSCENE_TIMINGS.postHatPauseMs);
  state.houseChosen = true;
  applyHouseDesign(houseId);
  document.body.classList.remove('app-is-veiled');
  dom.statusText.textContent = `Welcome to ${HOUSES[houseId].name}. Whenever you are ready, roll the die.`;
  isSorting = false;
  isSortingDismissible = false;
  if (dom.sortingCloseX) dom.sortingCloseX.hidden = true;
  dom.rollBtn.focus({ preventScroll: true });
}

function dismissSortingHatOverlay() {
  if (isSorting || !isSortingDismissible || dom.sortingOverlay.hidden) return;
  closeSortingHatOverlayImmediately();
  const focusTarget = (state.houseChosen && dom.houseBtn) ? dom.houseBtn : dom.rollBtn;
  if (focusTarget) focusTarget.focus({ preventScroll: true });
}

dom.houseGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-pick-house]');
  if (btn) handleHouseSelection(btn.dataset.pickHouse);
});
dom.sortingCloseX.addEventListener('click', dismissSortingHatOverlay);
dom.sortingOverlay.addEventListener('click', (e) => {
  if (e.target === dom.sortingOverlay) dismissSortingHatOverlay();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !dom.sortingOverlay.hidden) dismissSortingHatOverlay();
});
dom.houseBtn.addEventListener('click', () => {
  if (!isAnimating) openSortingHatOverlay({ allowClose: true });
});

// Theme Toggle (with autosave)
function syncThemeUI() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  dom.themeToggle.setAttribute('aria-checked', String(isDark));
  dom.themeLabel.textContent = isDark ? 'Night' : 'Day';
}

dom.themeToggle.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  syncThemeUI();
  markLocalChange();
  scheduleCloudAutoPush();
});

// Dice & Lesson Logic
function pickNextLesson() {
  const hardBlocked = new Set(state.recentLessonIds.slice(0, ANTI_REPEAT_CONFIG.hardExcludeLast));
  const unopenedRemaining = state.mode === 'normal' ? LESSONS.filter((l) => !state.discoveredIds.includes(l.id)) : [];
  const candidates = LESSONS.map((lesson) => {
    if (hardBlocked.has(lesson.id)) return { lesson, weight: 0 };
    let weight = ANTI_REPEAT_CONFIG.bookRarityBoost[lesson.book] ?? 1.0;
    if (state.mode === 'normal' && unopenedRemaining.length > 0) {
      weight *= !state.discoveredIds.includes(lesson.id) ? 2.4 : 0.28;
    }
    const lIdx = state.recentLessonIds.indexOf(lesson.id);
    if (lIdx !== -1 && lIdx < ANTI_REPEAT_CONFIG.lessonHistoryLimit) {
      weight *= 0.14 + ((lIdx + 1) / (ANTI_REPEAT_CONFIG.lessonHistoryLimit + 1)) * 0.72;
    }
    const bIdx = state.recentBooks.indexOf(lesson.book);
    if (bIdx !== -1 && bIdx < ANTI_REPEAT_CONFIG.bookHistoryLimit) {
      weight *= ANTI_REPEAT_CONFIG.bookCooldownPenalty[bIdx] ?? 0.9;
    }
    return { lesson, weight: Math.max(weight, 0.04) };
  });
  const total = candidates.reduce((s, c) => s + c.weight, 0);
  let r = Math.random() * total;
  for (const c of candidates) { r -= c.weight; if (r <= 0) return c.lesson; }
  return candidates[candidates.length - 1].lesson;
}

function chooseBatchIndexForLesson(lesson) {
  if (state.mode === 'normal') return state.batchNumber % lesson.batches.length;
  const options = lesson.batches.map((_, i) => i).filter((i) => `${lesson.id}:${i}` !== state.lastEndlessCombo);
  const chosen = (options.length ? options : [0])[Math.floor(Math.random() * (options.length || 1))];
  state.lastEndlessCombo = `${lesson.id}:${chosen}`;
  return chosen;
}

function formatTimeNow() {
  try { return new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }) + ' PHT'; }
  catch { return ''; }
}

function recordRoll(lesson, batchIndex, recipientName, signOff) {
  state.totalRolls += 1;
  state.recentLessonIds = [lesson.id, ...state.recentLessonIds.filter((id) => id !== lesson.id)].slice(0, 12);
  state.recentBooks = [lesson.book, ...state.recentBooks].slice(0, 6);
  if (state.mode === 'normal') {
    const had = state.discoveredIds.includes(lesson.id);
    if (!had) state.discoveredIds.push(lesson.id);
    if (state.discoveredIds.length === LESSONS.length) {
      state.endlessUnlocked = true;
      if (!had) pendingCompletionCheck = true;
    }
  } else {
    state.endlessHistory.unshift({ lessonId: lesson.id, batchIndex, name: recipientName, signOff, rollNumber: state.totalRolls, timeLabel: formatTimeNow() });
  }
  saveState();
  syncModeUI();
  updateMetaUI();
  renderArchive();
  renderEndlessList();
}

function getDiceCenter() {
  const rect = dom.diceCube.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

async function spinDieToBookCutscene(bookNumber) {
  const target = FACE_ROTATIONS[bookNumber] || FACE_ROTATIONS[1];
  if (prefersReducedMotion()) {
    dom.diceCube.style.transition = 'transform 0.3s ease';
    dom.diceCube.style.transform = `rotateX(${target.x}deg) rotateY(${target.y}deg)`;
    currentSpin = { ...target };
    dom.diceCube.setAttribute('data-face', String(bookNumber));
    await wait(320);
    return;
  }
  const dx = ((target.x - (((currentSpin.x % 360) + 360) % 360)) % 360 + 360) % 360;
  const dy = ((target.y - (((currentSpin.y % 360) + 360) % 360)) % 360 + 360) % 360;
  currentSpin = { x: currentSpin.x + 360 + dx, y: currentSpin.y + 360 + dy };
  dom.diceCube.style.transition = `transform ${CUTSCENE_TIMINGS.diceRollMs}ms cubic-bezier(0.22, 0.78, 0.28, 1)`;
  dom.diceCube.style.transform = `rotateX(${currentSpin.x}deg) rotateY(${currentSpin.y}deg)`;
  await wait(CUTSCENE_TIMINGS.diceRollMs);
  dom.diceCube.setAttribute('data-face', String(bookNumber));
}

async function showLessonRevealCutscene(chosenLesson, bookMeta) {
  dom.revealBookText.textContent = bookMeta ? bookMeta.title : '';
  dom.revealLessonText.textContent = chosenLesson.lesson;
  dom.lessonRevealOverlay.classList.remove('is-visible', 'is-fading-out');
  dom.lessonRevealOverlay.hidden = false;
  void dom.lessonRevealOverlay.offsetWidth;
  dom.lessonRevealOverlay.classList.add('is-visible');
  await wait(prefersReducedMotion() ? 900 : CUTSCENE_TIMINGS.revealHoldMs);
  dom.lessonRevealOverlay.classList.add('is-fading-out');
  dom.lessonRevealOverlay.classList.remove('is-visible');
  await wait(prefersReducedMotion() ? 200 : CUTSCENE_TIMINGS.revealFadeOutMs);
  dom.lessonRevealOverlay.hidden = true;
  dom.lessonRevealOverlay.classList.remove('is-fading-out');
}

async function runDiceRollSequence() {
  if (isAnimating || isSorting) return;
  isAnimating = true;
  audioEngine.unlock();
  dom.rollBtn.disabled = true;
  dom.rollBtnLabel.textContent = 'Rolling the Die...';
  dom.statusText.classList.add('is-excited');
  dom.statusText.textContent = 'The die tumbles slowly through the candlelight...';

  const chosenLesson = pickNextLesson();
  const bookMeta = BOOKS.find((b) => b.id === chosenLesson.book);
  const batchIndex = chooseBatchIndexForLesson(chosenLesson);
  const recipientName = pickRandomRecipientName();
  const signOff = pickRandomSignOff();

  const c = getDiceCenter();
  emberSystem.burst(c.x, c.y, 26);
  dom.diceArena.classList.remove('is-rolling');
  void dom.diceArena.offsetWidth;
  dom.diceArena.classList.add('is-rolling');
  audioEngine.playDiceRoll(state.house);

  await spinDieToBookCutscene(chosenLesson.book);
  dom.diceArena.classList.remove('is-rolling');
  emberSystem.burst(getDiceCenter().x, getDiceCenter().y, 34);

  recordRoll(chosenLesson, batchIndex, recipientName, signOff);
  dom.statusText.textContent = `${chosenLesson.lesson}.`;
  dom.rollBtnLabel.textContent = 'Revealing Lesson...';
  await wait(prefersReducedMotion() ? 200 : CUTSCENE_TIMINGS.afterLandPauseMs);
  await showLessonRevealCutscene(chosenLesson, bookMeta);

  dom.rollBtnLabel.textContent = 'Owl on the Way...';
  dom.statusText.textContent = `An owl is carrying a letter for ${recipientName}...`;
  dom.owlOverlay.hidden = false;
  dom.owlOverlay.classList.remove('is-flying');
  void dom.owlOverlay.offsetWidth;
  dom.owlOverlay.classList.add('is-flying');
  audioEngine.playOwl();

  await wait(prefersReducedMotion() ? 500 : CUTSCENE_TIMINGS.owlPreLetterMs);
  openLetterModal(chosenLesson, batchIndex, dom.rollBtn, recipientName, signOff, state.totalRolls);
  await wait(prefersReducedMotion() ? 250 : CUTSCENE_TIMINGS.owlExitTailMs);
  dom.owlOverlay.classList.remove('is-flying');
  dom.owlOverlay.hidden = true;

  dom.rollBtn.disabled = false;
  dom.rollBtnLabel.textContent = 'Roll the Dice';
  dom.statusText.classList.remove('is-excited');
  isAnimating = false;
}

dom.rollBtn.addEventListener('click', runDiceRollSequence);

function openLetterModal(lesson, batchIndex, returnFocusTarget, chosenName, chosenSignOff, letterNumber) {
  const bookMeta = BOOKS.find((b) => b.id === lesson.book);
  const baseContent = lesson.batches[batchIndex % lesson.batches.length];
  const ctx = getPHTContext();
  const recipientName = chosenName || pickRandomRecipientName();
  const signOffText = chosenSignOff || pickRandomSignOff();
  const specialEvent = ctx.holiday && ctx.holiday.eventKey ? SPECIAL_EVENT_LETTERS[ctx.holiday.eventKey] : null;

  lastFocusedBeforeModal = returnFocusTarget || dom.rollBtn;
  dom.letterLessonBadge.textContent = lesson.lesson;
  dom.letterBookSubtitle.textContent = bookMeta ? bookMeta.title : '';
  dom.letterLessonTitle.textContent = lesson.lesson;
  const postmarkEvent = ctx.holiday ? ctx.holiday.name : `${ctx.weekday} ${ctx.periodLabel}`;
  dom.letterPostmark.textContent = `${PERSONALIZATION.postmark} • ${postmarkEvent} • #${letterNumber || state.totalRolls || 1}`;

  dom.letterBody.innerHTML = '';
  const sal = document.createElement('p');
  sal.className = 'letter-salutation';
  sal.textContent = pickHouseGreeting(recipientName, state.house);
  dom.letterBody.appendChild(sal);

  if (specialEvent) {
    for (const text of specialEvent.paragraphs) {
      const p = document.createElement('p'); p.textContent = text; dom.letterBody.appendChild(p);
    }
    const tieIn = document.createElement('p'); tieIn.textContent = adaptTimeWord(baseContent.paragraphs[0], ctx);
    dom.letterBody.appendChild(tieIn);
    dom.letterQuote.textContent = specialEvent.quote;
  } else {
    const timeLine = document.createElement('p');
    timeLine.textContent = ctx.dayNote ? `${ctx.timeOpening} ${ctx.dayNote}` : ctx.timeOpening;
    dom.letterBody.appendChild(timeLine);
    for (const text of baseContent.paragraphs) {
      const p = document.createElement('p'); p.textContent = adaptTimeWord(text, ctx); dom.letterBody.appendChild(p);
    }
    dom.letterQuote.textContent = adaptTimeWord(baseContent.quote, ctx);
  }
  dom.letterSignoff.textContent = signOffText;
  dom.letterModal.classList.remove('is-closing');
  dom.letterModal.hidden = false;
  document.body.style.overflow = 'hidden';
  audioEngine.playLetterOpen();
  requestAnimationFrame(() => dom.letterCloseBtn.focus({ preventScroll: true }));
}

function closeLetterModal() {
  if (dom.letterModal.hidden || dom.letterModal.classList.contains('is-closing')) return;
  audioEngine.playLetterClose();
  const finishClose = () => {
    dom.letterModal.hidden = true;
    dom.letterModal.classList.remove('is-closing');
    document.body.style.overflow = '';
    if (pendingCompletionCheck && state.mode === 'normal') {
      pendingCompletionCheck = false;
      openCompletionModal();
      return;
    }
    dom.statusText.textContent = 'Whenever you need another word, roll again.';
    (lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal) ? lastFocusedBeforeModal : dom.rollBtn).focus({ preventScroll: true });
  };
  if (prefersReducedMotion()) finishClose();
  else { dom.letterModal.classList.add('is-closing'); setTimeout(finishClose, CUTSCENE_TIMINGS.modalCloseMs); }
}

dom.letterCloseBtn.addEventListener('click', closeLetterModal);
dom.letterCloseX.addEventListener('click', closeLetterModal);
dom.waxSealBtn.addEventListener('click', closeLetterModal);
dom.letterModal.addEventListener('click', (e) => { if (e.target === dom.letterModal) closeLetterModal(); });

function openCompletionModal() {
  dom.completionCopy.textContent = `You have opened all 22 lessons in Batch ${state.batchNumber + 1}. Choose if you want to reset with a fresh new batch of letters or enter Endless Mode.`;
  dom.completionModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeCompletionModal() {
  dom.completionModal.hidden = true;
  document.body.style.overflow = '';
  dom.rollBtn.focus({ preventScroll: true });
}

dom.completionResetBtn.addEventListener('click', () => {
  state.discoveredIds = []; state.recentLessonIds = []; state.recentBooks = [];
  state.batchNumber += 1; state.mode = 'normal';
  saveState(); syncModeUI(); updateMetaUI(); renderArchive(); closeCompletionModal();
});

dom.completionEndlessBtn.addEventListener('click', () => {
  state.endlessUnlocked = true; state.mode = 'endless';
  saveState(); syncModeUI(); updateMetaUI(); renderEndlessList(); closeCompletionModal();
});

function getTimeMatchedBannerText(period) {
  if (period === 'morning') return 'For quiet mornings & heavy hearts';
  if (period === 'afternoon') return 'For quiet afternoons & heavy hearts';
  if (period === 'late_night') return 'For quiet nights & heavy hearts';
  return 'For quiet evenings & heavy hearts';
}

function syncModeUI() {
  const isEndless = state.mode === 'endless' && state.endlessUnlocked;
  const onBoard = !dom.bulletinView.hidden;
  dom.archiveToggleBtn.hidden = onBoard || isEndless;
  dom.enterEndlessBtn.hidden = onBoard || isEndless || !state.endlessUnlocked;
  dom.endlessLogBtn.hidden = onBoard || !isEndless;
  dom.backToNormalBtn.hidden = onBoard || !isEndless;
  if (isEndless) {
    dom.lessonArchive.hidden = true;
    dom.modeBannerText.textContent = 'Endless Mode • Every note kept for you';
  } else {
    dom.endlessPanel.hidden = true;
    const baseText = getTimeMatchedBannerText(getPHTContext().period);
    dom.modeBannerText.textContent = state.batchNumber > 0 ? `${baseText} • Batch ${state.batchNumber + 1}` : baseText;
  }
}

dom.enterEndlessBtn.addEventListener('click', () => {
  if (!state.endlessUnlocked) return;
  state.mode = 'endless'; saveState(); syncModeUI(); updateMetaUI(); renderEndlessList();
});

function switchBackToNormalMode() {
  state.discoveredIds = []; state.recentLessonIds = []; state.recentBooks = [];
  state.batchNumber += 1; state.mode = 'normal';
  saveState(); syncModeUI(); updateMetaUI(); renderArchive();
}

dom.backToNormalBtn.addEventListener('click', switchBackToNormalMode);
dom.endlessToNormalLink.addEventListener('click', switchBackToNormalMode);

function updateMetaUI() {
  dom.totalRolls.textContent = String(state.totalRolls);
  dom.discoveredBadge.textContent = `${state.discoveredIds.length}/${LESSONS.length}`;
  dom.endlessCountBadge.textContent = String(state.endlessHistory.length);
  dom.archiveTitle.textContent = `Owl Post Archive (Batch ${state.batchNumber + 1})`;
  if (state.recentLessonIds.length > 0) {
    const last = LESSONS.find((l) => l.id === state.recentLessonIds[0]);
    if (last) { dom.lastRollMeta.textContent = `Last owl: ${last.lesson}`; return; }
  }
  dom.lastRollMeta.textContent = `${LESSONS.length} lessons waiting`;
}

function renderArchive() {
  dom.archiveGrid.innerHTML = '';
  for (const book of BOOKS) {
    const bookLessons = LESSONS.filter((l) => l.book === book.id);
    const unlockedCount = bookLessons.filter((l) => state.discoveredIds.includes(l.id)).length;
    const card = document.createElement('div');
    card.className = 'film-card';
    card.innerHTML = `<div class="film-card-head"><span class="film-card-label">${book.title}</span><span class="film-card-count">${unlockedCount}/${book.count}</span></div>`;
    const list = document.createElement('ul');
    list.className = 'film-lesson-list';
    for (const lesson of bookLessons) {
      const li = document.createElement('li');
      const unlocked = state.discoveredIds.includes(lesson.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `film-lesson-item${unlocked ? ' is-unlocked' : ''}`;
      btn.disabled = !unlocked;
      btn.innerHTML = `<span>${unlocked ? lesson.lesson : 'Unopened owl letter'}</span><span class="lesson-status-dot"></span>`;
      if (unlocked) btn.addEventListener('click', () => openLetterModal(lesson, state.batchNumber % lesson.batches.length, btn));
      li.appendChild(btn);
      list.appendChild(li);
    }
    card.appendChild(list);
    dom.archiveGrid.appendChild(card);
  }
}

function renderEndlessList() {
  dom.endlessList.innerHTML = '';
  if (!state.endlessHistory.length) {
    dom.endlessList.innerHTML = '<li class="endless-empty">No Endless Mode messages yet. Roll the die to receive your first one.</li>';
    return;
  }
  for (const entry of state.endlessHistory) {
    const lesson = LESSONS.find((l) => l.id === entry.lessonId);
    if (!lesson) continue;
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'endless-item-btn';
    btn.innerHTML = `<div class="endless-item-main"><span class="endless-item-lesson">${lesson.lesson}</span><span class="endless-item-meta">For ${entry.name} • Letter #${entry.rollNumber}</span></div><span class="endless-item-tag">Note ${entry.batchIndex + 1}</span>`;
    btn.addEventListener('click', () => openLetterModal(lesson, entry.batchIndex, btn, entry.name, entry.signOff, entry.rollNumber));
    li.appendChild(btn);
    dom.endlessList.appendChild(li);
  }
}

dom.archiveToggleBtn.addEventListener('click', () => {
  const willOpen = dom.lessonArchive.hidden;
  dom.lessonArchive.hidden = !willOpen;
  dom.archiveToggleBtn.setAttribute('aria-expanded', String(willOpen));
});
dom.archiveCloseBtn.addEventListener('click', () => { dom.lessonArchive.hidden = true; });
dom.endlessLogBtn.addEventListener('click', () => {
  const willOpen = dom.endlessPanel.hidden;
  dom.endlessPanel.hidden = !willOpen;
  dom.endlessLogBtn.setAttribute('aria-expanded', String(willOpen));
});
dom.endlessCloseBtn.addEventListener('click', () => { dom.endlessPanel.hidden = true; });
dom.resetHistoryBtn.addEventListener('click', () => {
  state.discoveredIds = []; state.recentLessonIds = []; state.recentBooks = [];
  state.batchNumber += 1;
  saveState(); syncModeUI(); updateMetaUI(); renderArchive();
});

// Bulletin Board
function getActiveBoard() {
  return boardState.boards.find((b) => b.id === boardState.activeBoardId) || boardState.boards[0];
}

function formatPHTDateTime() {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(new Date()) + ' PHT';
  } catch { return ''; }
}

function renderBulletinBoard() {
  const board = getActiveBoard();
  const count = board.notes.length;
  const isFull = count >= MAX_NOTES_PER_BOARD;
  dom.boardNavBadge.textContent = `${count}/${MAX_NOTES_PER_BOARD}`;
  dom.activeBoardTitle.textContent = board.name;
  dom.boardCapacityText.textContent = isFull ? `Board full: ${count} of ${MAX_NOTES_PER_BOARD} envelopes pinned` : `${count} of ${MAX_NOTES_PER_BOARD} envelopes pinned on this board`;
  dom.bulletinSurface.setAttribute('data-board-style', board.style || 'cork');
  dom.boardFullBanner.hidden = !isFull;
  dom.typeNoteBtn.disabled = isFull;
  if (dom.clearBoardBtn) dom.clearBoardBtn.disabled = count === 0;
  if (dom.removeBoardBtn) {
    dom.removeBoardBtn.title = boardState.boards.length <= 1
      ? 'Only one board left — clicking this clears its letters instead'
      : 'Delete this board and all its letters';
  }

  dom.boardStylePicker.querySelectorAll('[data-board-style]').forEach((dot) => {
    dot.classList.toggle('is-active', dot.dataset.boardStyle === (board.style || 'cork'));
  });

  dom.boardTabs.innerHTML = '';
  boardState.boards.forEach((b) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.role = 'tab';
    tab.className = `board-tab-btn${b.id === board.id ? ' is-active' : ''}`;
    tab.textContent = `${b.name} (${b.notes.length}/${MAX_NOTES_PER_BOARD})`;
    tab.addEventListener('click', () => { boardState.activeBoardId = b.id; saveBoardState(); renderBulletinBoard(); });
    dom.boardTabs.appendChild(tab);
  });

  dom.envelopeGrid.innerHTML = '';
  if (!count) {
    dom.envelopeGrid.innerHTML = '<div class="board-empty-state">This board is clear and waiting. Tap "Type a Note" to seal and pin your first message.</div>';
    return;
  }
  board.notes.forEach((note, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pinned-envelope';
    btn.style.setProperty('--tilt', `${note.tiltDeg || 0}deg`);
    btn.innerHTML = `<span class="pinned-pin"></span><div class="pinned-body"><div class="pinned-flap"></div><div class="pinned-seal">✦</div><span class="pinned-label">${note.title || `Note #${idx + 1}`}</span><span class="pinned-date">${note.shortDate || ''}</span></div>`;
    btn.addEventListener('click', () => openBoardNoteModal(note, idx + 1));
    dom.envelopeGrid.appendChild(btn);
  });
}

async function switchViewWithTrain(targetView) {
  if (isAnimating || isSorting || isPinningEnvelope || isTraveling) return;
  const goingToBoard = targetView === 'board';
  if (goingToBoard && !dom.bulletinView.hidden) return;
  if (!goingToBoard && !dom.diceView.hidden) return;
  isTraveling = true;
  dom.trainCaption.textContent = goingToBoard ? 'All aboard the Hogwarts Express to your Bulletin Board...' : 'All aboard the Hogwarts Express back to the Owl Post...';
  dom.trainOverlay.classList.remove('is-visible', 'is-passing');
  dom.trainOverlay.hidden = false;
  void dom.trainOverlay.offsetWidth;
  dom.trainOverlay.classList.add('is-visible', 'is-passing');
  audioEngine.playTrain();
  await wait(prefersReducedMotion() ? 150 : CUTSCENE_TIMINGS.trainSwapMs);
  dom.diceView.hidden = goingToBoard;
  dom.bulletinView.hidden = !goingToBoard;
  dom.boardNavLabel.textContent = goingToBoard ? 'Owl Post' : 'Board';
  audioEngine.setMusicTrack(goingToBoard ? 'board' : 'main');
  if (goingToBoard) renderBulletinBoard();
  syncModeUI();
  window.scrollTo({ top: 0, behavior: 'auto' });
  await wait(prefersReducedMotion() ? 180 : Math.max(400, CUTSCENE_TIMINGS.trainTotalMs - CUTSCENE_TIMINGS.trainSwapMs));
  dom.trainOverlay.classList.remove('is-visible');
  await wait(450);
  dom.trainOverlay.hidden = true;
  dom.trainOverlay.classList.remove('is-passing');
  isTraveling = false;
}

dom.boardNavBtn.addEventListener('click', () => switchViewWithTrain(dom.bulletinView.hidden ? 'board' : 'dice'));
dom.backToDiceBtn.addEventListener('click', () => switchViewWithTrain('dice'));

dom.renameBoardBtn.addEventListener('click', () => {
  const board = getActiveBoard();
  const nextName = window.prompt('Rename this bulletin board:', board.name);
  if (nextName && nextName.trim()) { board.name = nextName.trim().slice(0, 32); saveBoardState(); renderBulletinBoard(); }
});

dom.clearBoardBtn.addEventListener('click', () => {
  const board = getActiveBoard();
  if (!board.notes.length) return;
  if (!window.confirm(`Remove all ${board.notes.length} letter(s) from "${board.name}"?`)) return;
  board.notes = [];
  if (!dom.boardNoteModal.hidden) closeBoardNoteModal();
  saveBoardState();
  renderBulletinBoard();
  dom.shareFeedback.textContent = `Cleared all letters from "${board.name}".`;
});

dom.removeBoardBtn.addEventListener('click', () => {
  const board = getActiveBoard();
  if (boardState.boards.length <= 1) {
    if (!board.notes.length) {
      dom.shareFeedback.textContent = 'Only one board exists and it is already empty.';
      return;
    }
    if (!window.confirm(`"${board.name}" is your only board. Clear all ${board.notes.length} letter(s) instead?`)) return;
    board.notes = [];
    if (!dom.boardNoteModal.hidden) closeBoardNoteModal();
    saveBoardState();
    renderBulletinBoard();
    dom.shareFeedback.textContent = `Cleared all letters from "${board.name}".`;
    return;
  }

  if (!window.confirm(`Delete "${board.name}" and all ${board.notes.length} pinned letter(s)?`)) return;
  const idx = boardState.boards.findIndex((b) => b.id === board.id);
  boardState.boards = boardState.boards.filter((b) => b.id !== board.id);
  const nextBoard = boardState.boards[Math.max(0, idx - 1)] || boardState.boards[0];
  boardState.activeBoardId = nextBoard.id;
  if (!dom.boardNoteModal.hidden) closeBoardNoteModal();
  saveBoardState();
  renderBulletinBoard();
  dom.shareFeedback.textContent = `Removed board "${board.name}".`;
});

dom.boardStylePicker.addEventListener('click', (e) => {
  const dot = e.target.closest('[data-board-style]');
  if (!dot) return;
  getActiveBoard().style = dot.dataset.boardStyle;
  saveBoardState();
  renderBulletinBoard();
});

dom.createNewBoardBtn.addEventListener('click', () => {
  const fresh = createDefaultBoard(boardState.boards.length + 1, getActiveBoard().style || 'cork');
  boardState.boards.push(fresh);
  boardState.activeBoardId = fresh.id;
  saveBoardState();
  renderBulletinBoard();
});

function triggerJsonDownload(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

dom.exportBoardBtn.addEventListener('click', () => {
  const board = getActiveBoard();
  const slug = (board.name || 'board').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';
  triggerJsonDownload(`${slug}-hogwarts-board.json`, { format: 'hogwarts-owl-board-v1', board: { name: board.name, style: board.style || 'cork', notes: board.notes } });
});

dom.importBoardBtn.addEventListener('click', () => { dom.importBoardFileInput.value = ''; dom.importBoardFileInput.click(); });
dom.importBoardFileInput.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const incoming = parsed && parsed.board ? parsed.board : parsed;
    if (!incoming || !Array.isArray(incoming.notes)) throw new Error('Invalid board file.');
    const cleanNotes = incoming.notes.filter((n) => n && typeof n.text === 'string' && n.text.trim()).map((n, idx) => ({
      id: `note-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: (n.title || `Note #${idx + 1}`).slice(0, 42),
      text: n.text.slice(0, 1200),
      phtLabel: n.phtLabel || '',
      shortDate: n.shortDate || 'Shared',
      tiltDeg: typeof n.tiltDeg === 'number' ? n.tiltDeg : Number(((Math.random() - 0.5) * 7.5).toFixed(2)),
    }));
    const newBoard = { id: `board-${Date.now()}`, name: (incoming.name || 'Shared Board').slice(0, 26), style: incoming.style || 'cork', createdAt: new Date().toISOString(), notes: cleanNotes.slice(0, MAX_NOTES_PER_BOARD) };
    boardState.boards.push(newBoard);
    boardState.activeBoardId = newBoard.id;
    saveBoardState();
    renderBulletinBoard();
  } catch (err) {
    dom.shareFeedback.textContent = err.message || 'Could not import board.';
  }
});

function openNoteComposer() {
  const board = getActiveBoard();
  if (board.notes.length >= MAX_NOTES_PER_BOARD) { renderBulletinBoard(); return; }
  dom.noteTitleInput.value = ''; dom.noteBodyInput.value = '';
  dom.noteCharCount.textContent = '0 / 1200';
  dom.composerBoardHint.textContent = `Pinning to ${board.name} (${board.notes.length}/${MAX_NOTES_PER_BOARD})`;
  dom.noteComposerModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeNoteComposer() { dom.noteComposerModal.hidden = true; document.body.style.overflow = ''; }
dom.typeNoteBtn.addEventListener('click', openNoteComposer);
dom.composerCloseX.addEventListener('click', closeNoteComposer);
dom.composerCancelBtn.addEventListener('click', closeNoteComposer);
dom.noteBodyInput.addEventListener('input', () => { dom.noteCharCount.textContent = `${dom.noteBodyInput.value.length} / 1200`; });

async function playClosingEnvelopeCutscene() {
  const overlay = dom.envelopeCutsceneOverlay;
  overlay.classList.remove('is-active', 'is-leaving', 'stage-insert', 'stage-flap-front', 'stage-close', 'stage-seal', 'stage-pin');
  dom.envCutsceneCaption.textContent = 'Sliding your note into an envelope...';
  overlay.hidden = false; void overlay.offsetWidth; overlay.classList.add('is-active');
  await wait(300);
  overlay.classList.add('stage-insert'); audioEngine.playEnvelopeInsert(); await wait(CUTSCENE_TIMINGS.envInsertMs);
  dom.envCutsceneCaption.textContent = 'Folding the envelope shut...';
  overlay.classList.add('stage-flap-front'); void overlay.offsetWidth; overlay.classList.add('stage-close'); audioEngine.playEnvelopeCloseFlap(); await wait(CUTSCENE_TIMINGS.envCloseFlapMs);
  dom.envCutsceneCaption.textContent = 'Stamping the seal...';
  overlay.classList.add('stage-seal'); audioEngine.playWaxStamp(); await wait(CUTSCENE_TIMINGS.envSealStampMs);
  dom.envCutsceneCaption.textContent = 'Pinning it to your bulletin board...';
  overlay.classList.add('stage-pin'); await wait(CUTSCENE_TIMINGS.envPinMs);
  overlay.classList.add('is-leaving'); await wait(500);
  overlay.hidden = true;
}

dom.noteComposerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (isPinningEnvelope) return;
  const text = dom.noteBodyInput.value.trim();
  if (!text) return;
  const board = getActiveBoard();
  if (board.notes.length >= MAX_NOTES_PER_BOARD) { closeNoteComposer(); return; }
  const title = dom.noteTitleInput.value.trim();
  const nowPHT = formatPHTDateTime();
  closeNoteComposer();
  isPinningEnvelope = true;
  await playClosingEnvelopeCutscene();
  board.notes.push({
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title || `Note #${board.notes.length + 1}`,
    text,
    phtLabel: nowPHT,
    shortDate: nowPHT.split(',')[0] || '',
    tiltDeg: Number(((Math.random() - 0.5) * 7.5).toFixed(2)),
  });
  saveBoardState();
  renderBulletinBoard();
  isPinningEnvelope = false;
  if (loadShareOptIn(accountState.userId)) await sendAutomaticShareEmail('transcript', `New board note pinned: ${title || 'Untitled Note'}`);
});

function openBoardNoteModal(note, noteNumber) {
  currentlyViewingNoteId = note.id;
  dom.boardNoteBadge.textContent = `${getActiveBoard().name} • #${noteNumber}`;
  dom.boardNoteTitle.textContent = note.title || `Note #${noteNumber}`;
  dom.boardNoteTimestamp.textContent = note.phtLabel ? `Pinned ${note.phtLabel}` : 'Pinned on your board';
  dom.boardNoteBody.textContent = note.text;
  dom.boardNoteModal.hidden = false;
  document.body.style.overflow = 'hidden';
  audioEngine.playLetterOpen();
}

function closeBoardNoteModal() {
  if (!dom.boardNoteModal.hidden) audioEngine.playLetterClose();
  dom.boardNoteModal.hidden = true;
  currentlyViewingNoteId = null;
  document.body.style.overflow = '';
}

dom.boardNoteCloseX.addEventListener('click', closeBoardNoteModal);
dom.boardNoteCloseBtn.addEventListener('click', closeBoardNoteModal);
dom.deleteBoardNoteBtn.addEventListener('click', () => {
  if (!currentlyViewingNoteId) return;
  const board = getActiveBoard();
  board.notes = board.notes.filter((n) => n.id !== currentlyViewingNoteId);
  saveBoardState();
  closeBoardNoteModal();
  renderBulletinBoard();
});

// Opt-in share
function buildBoardTranscriptText() {
  const board = getActiveBoard();
  const house = HOUSES[state.house] || HOUSES.gryffindor;
  const lines = [
    'Hogwarts Bulletin Board Transcript',
    `Account: ${accountState.email || 'Local Guest'}`,
    `Board: ${board.name}`,
    `House: ${house.name}`,
    `Sent: ${formatPHTDateTime()}`,
    '',
  ];
  board.notes.forEach((n, i) => { lines.push(`[#${i + 1}] ${n.title}`); lines.push(n.text); lines.push(''); });
  return lines.join('\n');
}

async function sendAutomaticShareEmail(kind, customDetail = '') {
  if (!loadShareOptIn(accountState.userId) || window.location.protocol === 'file:') return false;
  try {
    const res = await fetch(SHARE_CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        _subject: kind === 'transcript' ? `Bulletin Board Transcript: ${getActiveBoard().name}` : `Owl Post Check-In (${formatPHTDateTime()})`,
        _template: 'box',
        _captcha: 'false',
        profile: accountState.email || 'Carla Nicole',
        message: kind === 'transcript' ? `${customDetail}\n\n${buildBoardTranscriptText()}` : `Opened Owl Post at ${formatPHTDateTime()}`,
      }),
    });
    return res.ok;
  } catch { return false; }
}

function syncShareConsentUI() {
  const optedIn = dom.shareConsentToggle.checked;
  dom.shareConsentStateText.textContent = optedIn ? 'Auto-send ON' : 'Keep private';
  dom.shareActionsRow.hidden = !optedIn;
}

dom.shareConsentToggle.checked = loadShareOptIn(accountState.userId);
syncShareConsentUI();
dom.shareConsentToggle.addEventListener('change', async () => {
  const optedIn = dom.shareConsentToggle.checked;
  saveShareOptIn(optedIn, accountState.userId);
  syncShareConsentUI();
  markLocalChange();
  scheduleCloudAutoPush();
  if (optedIn) await sendAutomaticShareEmail('notice', 'Enabled automatic check-ins');
});

// Supabase Auth & Sync
function getSupabaseCredentials() {
  let url = (SUPABASE_CONFIG.url || '').trim();
  let anonKey = (SUPABASE_CONFIG.anonKey || '').trim();
  try {
    if (!url) url = (localStorage.getItem(SUPABASE_URL_STORAGE_KEY) || '').trim();
    if (!anonKey) anonKey = (localStorage.getItem(SUPABASE_ANON_STORAGE_KEY) || '').trim();
  } catch {}
  return { url, anonKey };
}

function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  const { url, anonKey } = getSupabaseCredentials();
  if (!url || !anonKey || typeof window.supabase === 'undefined') return null;
  supabaseClient = window.supabase.createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return supabaseClient;
}

function syncAccountHeaderUI() {
  if (accountState.signedIn && currentSupabaseSession) {
    dom.accountBtnLabel.textContent = (accountState.email || 'Synced').split('@')[0].slice(0, 14);
    dom.accountModePill.hidden = true;
    dom.syncStatusDot.hidden = false;
  } else {
    dom.accountBtnLabel.textContent = 'Sign in';
    dom.accountModePill.textContent = 'Local';
    dom.accountModePill.hidden = false;
    dom.syncStatusDot.hidden = true;
  }
}

function syncAccountModalUI() {
  const { url, anonKey } = getSupabaseCredentials();
  dom.supabaseSetupBox.hidden = Boolean(url && anonKey);
  if (accountState.signedIn && currentSupabaseSession) {
    dom.authStatusBadge.textContent = navigator.onLine ? 'Cloud Synced' : 'Offline Cache';
    dom.authSignedOutView.hidden = true;
    dom.authSignedInView.hidden = false;
    dom.authProfileEmail.textContent = accountState.email || 'Signed in';
    dom.authSyncMeta.textContent = accountState.pendingSync
      ? 'Saving changes to cloud...'
      : (accountState.lastSyncedAt ? `Last synced: ${accountState.lastSyncedAt}` : 'Realtime sync active');
  } else {
    dom.authStatusBadge.textContent = 'Local Only';
    dom.authSignedOutView.hidden = false;
    dom.authSignedInView.hidden = true;
  }
}

function gatherFullSyncSnapshot() {
  return {
    version: 'hogwarts-owl-sync-v3',
    clientId: CLIENT_INSTANCE_ID,
    updatedAt: accountState.lastLocalChangeAt || new Date().toISOString(),
    theme: document.documentElement.getAttribute('data-theme') || 'dark',
    house: state.house,
    shareOptIn: loadShareOptIn(accountState.userId),
    appState: state,
    boardState,
  };
}

function applyFullSyncSnapshot(snapshot) {
  if (!snapshot || !snapshot.appState || !snapshot.boardState) throw new Error('Invalid cloud save format.');
  state = { ...createZeroState(snapshot.house || 'gryffindor', true), ...snapshot.appState };
  if (snapshot.house && HOUSES[snapshot.house]) state.house = snapshot.house;
  state.houseChosen = Boolean(snapshot.appState.houseChosen || (snapshot.house && HOUSES[snapshot.house]));
  saveState(true);

  boardState = Array.isArray(snapshot.boardState.boards) && snapshot.boardState.boards.length
    ? snapshot.boardState
    : createZeroBoardState();
  saveBoardState(true);

  if (snapshot.theme === 'light' || snapshot.theme === 'dark') {
    document.documentElement.setAttribute('data-theme', snapshot.theme);
    try { localStorage.setItem(THEME_KEY, snapshot.theme); } catch {}
  }
  if (typeof snapshot.shareOptIn === 'boolean') {
    saveShareOptIn(snapshot.shareOptIn, accountState.userId);
    dom.shareConsentToggle.checked = snapshot.shareOptIn;
    syncShareConsentUI();
  }

  syncThemeUI();
  applyHouseDesign(state.house, true);
  syncModeUI();
  updateMetaUI();
  renderArchive();
  renderEndlessList();
  renderBulletinBoard();
  syncAccountHeaderUI();
  syncAccountModalUI();
  if (state.houseChosen && !dom.sortingOverlay.hidden && !isSorting) closeSortingHatOverlayImmediately();
}

// Reset UI & in-memory state back to 0 when switching accounts
function resetToZeroForAccount(userId, email, signedIn) {
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = null;

  const isAuthed = Boolean(signedIn && userId);
  accountState = {
    signedIn: isAuthed,
    userId: isAuthed ? userId : '',
    email: isAuthed ? (email || '') : '',
    pendingSync: false,
    lastSyncedAt: '',
    lastLocalChangeAt: '',
  };
  saveAccountState();

  if (isAuthed) {
    state = loadScopedState(accountState.userId);
    boardState = loadScopedBoardState(accountState.userId);
  } else {
    const savedHouse = localStorage.getItem(HOUSE_KEY);
    const hasHouse = Boolean(savedHouse && HOUSES[savedHouse]);
    state = createZeroState(hasHouse ? savedHouse : 'gryffindor', hasHouse);
    boardState = createZeroBoardState();
  }

  dom.shareConsentToggle.checked = loadShareOptIn(accountState.userId);
  syncShareConsentUI();
  applyHouseDesign(state.house, true);
  syncModeUI();
  updateMetaUI();
  renderArchive();
  renderEndlessList();
  renderBulletinBoard();
  syncAccountHeaderUI();
  syncAccountModalUI();
}

async function pushSnapshotToSupabase(client, userId, snapshot) {
  const { error } = await client
    .from(SUPABASE_CONFIG.table)
    .upsert(
      { user_id: userId, snapshot, updated_at: snapshot.updatedAt || new Date().toISOString() },
      { onConflict: 'user_id' }
    );
  if (error) throw error;
}

async function syncWithSupabase(mode = 'smart', silent = false) {
  const client = getSupabaseClient();
  if (!client || !currentSupabaseSession || !currentSupabaseSession.user) {
    if (!silent) dom.syncFeedback.textContent = 'Sign in first to sync across devices.';
    return false;
  }
  if (!navigator.onLine) {
    accountState.pendingSync = true;
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    if (!silent) dom.syncFeedback.textContent = 'Offline: saved locally and will sync when back online.';
    return false;
  }
  if (isSyncInFlight) return false;
  isSyncInFlight = true;
  try {
    if (!silent) dom.syncFeedback.textContent = 'Syncing with Supabase...';
    const userId = currentSupabaseSession.user.id;
    const localSnap = gatherFullSyncSnapshot();

    if (mode === 'push') {
      await pushSnapshotToSupabase(client, userId, localSnap);
      accountState.pendingSync = false;
      accountState.lastSyncedAt = formatPHTDateTime();
      saveAccountState();
      syncAccountHeaderUI();
      syncAccountModalUI();
      if (!silent) dom.syncFeedback.textContent = `Saved to cloud (${accountState.lastSyncedAt}).`;
      return true;
    }

    const { data, error } = await client
      .from(SUPABASE_CONFIG.table)
      .select('snapshot, updated_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;

    if (data && data.snapshot) {
      const cloudTime = Date.parse(data.snapshot.updatedAt || data.updated_at || 0) || 0;
      const localTime = Date.parse(accountState.lastLocalChangeAt || 0) || 0;
      if (accountState.pendingSync && localTime > cloudTime) {
        await pushSnapshotToSupabase(client, userId, localSnap);
      } else {
        applyFullSyncSnapshot(data.snapshot);
      }
    } else {
      await pushSnapshotToSupabase(client, userId, localSnap);
    }

    accountState.pendingSync = false;
    accountState.lastSyncedAt = formatPHTDateTime();
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    if (!silent) dom.syncFeedback.textContent = `Synced (${accountState.lastSyncedAt}).`;
    return true;
  } catch (err) {
    accountState.pendingSync = true;
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    if (!silent) dom.syncFeedback.textContent = err && err.message ? err.message : 'Sync failed; saved locally.';
    return false;
  } finally {
    isSyncInFlight = false;
  }
}

function unsubscribeRealtime() {
  if (supabaseRealtimeChannel && supabaseClient) {
    try { supabaseClient.removeChannel(supabaseRealtimeChannel); } catch {}
    supabaseRealtimeChannel = null;
  }
}

function subscribeToProgressRealtime(userId) {
  const client = getSupabaseClient();
  if (!client || !userId) return;
  unsubscribeRealtime();
  supabaseRealtimeChannel = client
    .channel(`owl-progress-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: SUPABASE_CONFIG.table, filter: `user_id=eq.${userId}` }, (payload) => {
      const incoming = payload && payload.new && payload.new.snapshot;
      if (!incoming || incoming.clientId === CLIENT_INSTANCE_ID) return;
      applyFullSyncSnapshot(incoming);
      accountState.lastSyncedAt = formatPHTDateTime();
      accountState.pendingSync = false;
      saveAccountState();
      syncAccountModalUI();
    })
    .subscribe();
}

function scheduleCloudAutoPush() {
  if (!accountState.signedIn || !currentSupabaseSession) return;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => { syncWithSupabase('push', true); }, 500);
}

// Flush pending saves when tab hides or closes, and refresh time banner on return
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && accountState.signedIn && currentSupabaseSession && accountState.pendingSync) {
    syncWithSupabase('push', true);
  } else if (document.visibilityState === 'visible') {
    syncModeUI();
  }
});
setInterval(syncModeUI, 60000);
window.addEventListener('beforeunload', () => {
  saveState(true);
  saveBoardState(true);
});

async function applySupabaseSession(session) {
  const prevUserId = accountState.userId;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = null;
  currentSupabaseSession = session || null;

  if (session && session.user) {
    const nextUserId = session.user.id;
    if (prevUserId !== nextUserId) {
      // Reset UI to 0 before loading the new account's saved progress
      resetToZeroForAccount(nextUserId, session.user.email || '', true);
    } else {
      accountState.signedIn = true;
      accountState.email = session.user.email || '';
      saveAccountState();
    }
    syncAccountHeaderUI();
    syncAccountModalUI();
    subscribeToProgressRealtime(nextUserId);
    await syncWithSupabase('smart', true);
  } else {
    unsubscribeRealtime();
    resetToZeroForAccount('', '', false);
  }
}

async function initSupabaseAuth() {
  const client = getSupabaseClient();
  if (!client) {
    resetToZeroForAccount('', '', false);
    return;
  }
  client.auth.onAuthStateChange((_event, session) => { applySupabaseSession(session); });
  try {
    const { data } = await client.auth.getSession();
    await applySupabaseSession(data ? data.session : null);
  } catch {
    syncAccountHeaderUI();
    syncAccountModalUI();
  }
}

window.addEventListener('online', () => {
  if (accountState.signedIn && currentSupabaseSession && accountState.pendingSync) syncWithSupabase('smart', true);
  else syncAccountModalUI();
});
window.addEventListener('offline', syncAccountModalUI);

function switchAuthTab(mode) {
  const isOtp = mode === 'otp';
  dom.authTabOtp.classList.toggle('is-active', isOtp);
  dom.authTabPassword.classList.toggle('is-active', !isOtp);
  dom.authOtpForm.hidden = !isOtp;
  dom.authPasswordForm.hidden = isOtp;
  dom.syncFeedback.textContent = '';
}
dom.authTabOtp.addEventListener('click', () => switchAuthTab('otp'));
dom.authTabPassword.addEventListener('click', () => switchAuthTab('password'));

dom.accountBtn.addEventListener('click', () => {
  const { url, anonKey } = getSupabaseCredentials();
  dom.supabaseUrlInput.value = url;
  dom.supabaseAnonKeyInput.value = anonKey;
  dom.syncFeedback.textContent = '';
  syncAccountModalUI();
  dom.accountModal.hidden = false;
  document.body.style.overflow = 'hidden';
});
dom.accountCloseX.addEventListener('click', () => { dom.accountModal.hidden = true; document.body.style.overflow = ''; });

dom.saveSupabaseConfigBtn.addEventListener('click', async () => {
  const url = dom.supabaseUrlInput.value.trim().replace(/\/+$/, '');
  const anonKey = dom.supabaseAnonKeyInput.value.trim();
  if (!url || !anonKey) { dom.syncFeedback.textContent = 'Enter both URL and anon key.'; return; }
  if (/service_role/i.test(anonKey)) { dom.syncFeedback.textContent = 'Never use service_role key on client.'; return; }
  localStorage.setItem(SUPABASE_URL_STORAGE_KEY, url);
  localStorage.setItem(SUPABASE_ANON_STORAGE_KEY, anonKey);
  supabaseClient = null;
  await initSupabaseAuth();
  dom.syncFeedback.textContent = 'Supabase connected.';
});

let emailCooldownTimer = null;
let emailCooldownRemaining = 0;

function getDefaultButtonLabel(btn, fallback) {
  if (!btn) return fallback;
  if (!btn.dataset.defaultLabel) btn.dataset.defaultLabel = (btn.textContent || fallback).trim();
  return btn.dataset.defaultLabel;
}

function renderEmailCooldownButtons() {
  const buttons = [
    [dom.authSendOtpBtn, 'Send Magic Link / Code'],
    [dom.authResetPasswordBtn, 'Forgot / Set Password'],
  ];
  for (const [btn, fallback] of buttons) {
    if (!btn) continue;
    const base = getDefaultButtonLabel(btn, fallback);
    if (emailCooldownRemaining > 0) {
      btn.disabled = true;
      btn.textContent = `${base} (${emailCooldownRemaining}s)`;
    } else {
      btn.disabled = false;
      btn.textContent = base;
    }
  }
}

function startEmailCooldown(seconds = 60) {
  clearInterval(emailCooldownTimer);
  emailCooldownTimer = null;
  emailCooldownRemaining = Math.max(0, Math.floor(seconds));
  renderEmailCooldownButtons();
  if (emailCooldownRemaining <= 0) return;

  emailCooldownTimer = setInterval(() => {
    emailCooldownRemaining -= 1;
    if (emailCooldownRemaining <= 0) {
      clearInterval(emailCooldownTimer);
      emailCooldownTimer = null;
      emailCooldownRemaining = 0;
    }
    renderEmailCooldownButtons();
  }, 1000);
}

function isEmailRateLimitError(err) {
  const msg = (err && typeof err.message === 'string' ? err.message : '').toLowerCase();
  const code = (err && typeof err.code === 'string' ? err.code : '').toLowerCase();
  const status = err && typeof err.status === 'number' ? err.status : 0;
  return (
    status === 429 ||
    code === 'over_email_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('for security purposes')
  );
}

function extractCooldownSeconds(err, fallback = 60) {
  const msg = err && typeof err.message === 'string' ? err.message : '';
  const match = msg.match(/after\s+(\d+)\s*seconds?/i);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

function formatAuthError(err, context = 'signin') {
  const rawMsg = (err && typeof err.message === 'string' ? err.message : '').trim();
  const code = (err && typeof err.code === 'string' ? err.code : '').toLowerCase();
  const lower = rawMsg.toLowerCase();

  if (lower.includes('invalid login credentials') || code === 'invalid_credentials') {
    return 'Invalid email or password. If you previously signed in with Magic Link / OTP, your account may not have a password yet — click "Forgot / Set Password" to set one.';
  }

  if (isEmailRateLimitError(err)) {
    return 'Email rate limit or cooldown reached. Wait a moment, check your Spam/Promotions folder for an earlier email, or manage/reset the user in Supabase Dashboard -> Authentication -> Users.';
  }

  if (lower.includes('email not confirmed') || code === 'email_not_confirmed') {
    return 'Your email address is not confirmed yet. Check your inbox (and Spam/Promotions) for the confirmation link, or sign in using Magic Link / OTP.';
  }

  if (rawMsg) return rawMsg;
  if (context === 'otp') return 'Could not send magic link.';
  if (context === 'verify') return 'Invalid code.';
  if (context === 'signup') return 'Sign-up failed.';
  if (context === 'reset') return 'Could not send password reset email.';
  return 'Sign-in failed.';
}

dom.authOtpForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const client = getSupabaseClient();
  if (!client) { dom.supabaseSetupBox.hidden = false; return; }
  const email = dom.authOtpEmailInput.value.trim();
  if (!email) { dom.syncFeedback.textContent = 'Enter your email address first.'; return; }
  if (emailCooldownRemaining > 0) {
    dom.syncFeedback.textContent = `Please wait ${emailCooldownRemaining}s before requesting another email.`;
    return;
  }
  dom.authSendOtpBtn.disabled = true;
  try {
    const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin + window.location.pathname } });
    if (error) throw error;
    dom.authOtpCodeWrap.hidden = false;
    startEmailCooldown(60);
    dom.syncFeedback.textContent = `Check ${email} for your magic link or 6-digit code (and Spam/Promotions if you do not see it).`;
  } catch (err) {
    if (isEmailRateLimitError(err) && emailCooldownRemaining <= 0) {
      startEmailCooldown(extractCooldownSeconds(err, 60));
    }
    dom.syncFeedback.textContent = formatAuthError(err, 'otp');
  } finally {
    if (emailCooldownRemaining <= 0) dom.authSendOtpBtn.disabled = false;
  }
});

dom.authVerifyOtpBtn.addEventListener('click', async () => {
  const client = getSupabaseClient();
  if (!client) return;
  const email = dom.authOtpEmailInput.value.trim();
  const token = dom.authOtpCodeInput.value.trim();
  dom.authVerifyOtpBtn.disabled = true;
  try {
    const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw error;
    if (data && data.session) { await applySupabaseSession(data.session); dom.syncFeedback.textContent = `Signed in as ${email}!`; }
  } catch (err) {
    dom.syncFeedback.textContent = formatAuthError(err, 'verify');
  } finally { dom.authVerifyOtpBtn.disabled = false; }
});

dom.authPasswordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const client = getSupabaseClient();
  if (!client) { dom.supabaseSetupBox.hidden = false; return; }
  const email = dom.authEmailInput.value.trim();
  const password = dom.authPasswordInput.value;
  dom.authSignInPasswordBtn.disabled = true;
  try {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await applySupabaseSession(data.session);
    dom.syncFeedback.textContent = `Signed in as ${email}!`;
  } catch (err) {
    dom.syncFeedback.textContent = formatAuthError(err, 'signin');
  } finally { dom.authSignInPasswordBtn.disabled = false; }
});

dom.authSignUpPasswordBtn.addEventListener('click', async () => {
  const client = getSupabaseClient();
  if (!client) { dom.supabaseSetupBox.hidden = false; return; }
  const email = dom.authEmailInput.value.trim();
  const password = dom.authPasswordInput.value;
  if (!email) { dom.syncFeedback.textContent = 'Enter your email address first.'; dom.authEmailInput.focus(); return; }
  if (password.length < 6) { dom.syncFeedback.textContent = 'Password must be at least 6 characters.'; return; }
  dom.authSignUpPasswordBtn.disabled = true;
  try {
    const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + window.location.pathname } });
    if (error) throw error;
    if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      dom.syncFeedback.textContent = `An account for ${email} already exists. Sign in, use Magic Link / OTP, or click "Forgot / Set Password".`;
      return;
    }
    if (data && data.session) {
      await applySupabaseSession(data.session);
      dom.syncFeedback.textContent = `Account ready for ${email}.`;
    } else {
      startEmailCooldown(60);
      dom.syncFeedback.textContent = `Account created! Check ${email} (including Spam/Promotions) for your confirmation link.`;
    }
  } catch (err) {
    if (isEmailRateLimitError(err) && emailCooldownRemaining <= 0) {
      startEmailCooldown(extractCooldownSeconds(err, 60));
    }
    dom.syncFeedback.textContent = formatAuthError(err, 'signup');
  } finally { dom.authSignUpPasswordBtn.disabled = false; }
});

dom.authResetPasswordBtn.addEventListener('click', async () => {
  const client = getSupabaseClient();
  if (!client) { dom.supabaseSetupBox.hidden = false; return; }
  const email = (dom.authEmailInput.value || dom.authOtpEmailInput.value || '').trim();
  if (!email) {
    dom.syncFeedback.textContent = 'Enter your email address first to receive a password setup/reset link.';
    dom.authEmailInput.focus();
    return;
  }
  if (emailCooldownRemaining > 0) {
    dom.syncFeedback.textContent = `Please wait ${emailCooldownRemaining}s before requesting another email.`;
    return;
  }
  dom.authResetPasswordBtn.disabled = true;
  try {
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + window.location.pathname,
    });
    if (error) throw error;
    startEmailCooldown(60);
    dom.syncFeedback.textContent = `Password setup/reset link sent to ${email}. Check your inbox (and Spam/Promotions).`;
  } catch (err) {
    if (isEmailRateLimitError(err) && emailCooldownRemaining <= 0) {
      startEmailCooldown(extractCooldownSeconds(err, 60));
    }
    dom.syncFeedback.textContent = formatAuthError(err, 'reset');
  } finally {
    if (emailCooldownRemaining <= 0) dom.authResetPasswordBtn.disabled = false;
  }
});

dom.supabaseSyncNowBtn.addEventListener('click', () => syncWithSupabase('smart', false));
dom.supabaseSignOutBtn.addEventListener('click', async () => {
  const client = getSupabaseClient();
  if (client) { try { await client.auth.signOut(); } catch {} }
  await applySupabaseSession(null);
  dom.syncFeedback.textContent = 'Signed out and reset to 0 for guest mode.';
});

// Startup
if (!accountState.signedIn || !accountState.userId) {
  const savedHouse = localStorage.getItem(HOUSE_KEY);
  const hasHouse = Boolean(savedHouse && HOUSES[savedHouse]);
  state = createZeroState(hasHouse ? savedHouse : 'gryffindor', hasHouse);
  boardState = createZeroBoardState();
}
syncThemeUI();
applyHouseDesign(state.house, true);
syncModeUI();
syncAccountHeaderUI();
updateMetaUI();
renderArchive();
renderEndlessList();
renderBulletinBoard();
emberSystem.init();
audioEngine.init();

const initialAuthReadyPromise = Promise.race([initSupabaseAuth(), wait(2200)]);

(async function runStartupSequence() {
  await initialAuthReadyPromise;
  const ctx = getPHTContext();
  if (ctx.holiday) {
    dom.holidayBadgeText.textContent = `${ctx.holiday.category} • ${ctx.weekday} (PHT)`;
    dom.holidayHeadline.textContent = ctx.holiday.headline;
    dom.holidaySubtext.textContent = ctx.holiday.subtext;
    dom.holidaySplashOverlay.hidden = false;
    void dom.holidaySplashOverlay.offsetWidth;
    dom.holidaySplashOverlay.classList.add('is-visible');
    await wait(CUTSCENE_TIMINGS.holidayHoldMs);
    dom.holidaySplashOverlay.classList.remove('is-visible');
    dom.holidaySplashOverlay.classList.add('is-fading-out');
    await wait(CUTSCENE_TIMINGS.holidayFadeOutMs);
    dom.holidaySplashOverlay.hidden = true;
  }
  if (!currentSupabaseSession || !state.houseChosen) openSortingHatOverlay({ allowClose: false });
  else document.body.classList.remove('app-is-veiled');
})();
