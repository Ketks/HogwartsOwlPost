/* ==========================================================================
   The Hogwarts Owl Post — Four Houses, Two Letter Batches, Endless Mode
   --------------------------------------------------------------------------
   No em dashes, no Tagalog mixes, no "Film" labels in the UI.
   Every lesson has 2 completely distinct letter batches (44 letters total).
   ========================================================================== */

'use strict';

// 1. Personalization settings
//    Full name: Carla Nicole Baculio Ecalla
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
  salutation: (name) => {
    const pick = PERSONALIZATION.salutationStyles[
      Math.floor(Math.random() * PERSONALIZATION.salutationStyles.length)
    ];
    return pick(name);
  },
  signOffLines: [
    `I meant every word I wrote here.\nYour Hogwarts Owl`,
    `Take it slow today, I am not going anywhere.\nYour Hogwarts Owl`,
    `Always here when you feel like talking.\nYour Hogwarts Owl`,
    `Whenever you need a word, just roll again.\nYour Hogwarts Owl`,
  ],
  postmark: `Owl Post • Just for you`,
};

// 2. Cutscene timing constants (milliseconds)
const CUTSCENE_TIMINGS = {
  holidayHoldMs: 1450,      // Hold time for the holiday splash BEFORE Sorting Hat
  holidayFadeOutMs: 500,    // Smooth fade-out for the holiday splash
  postHolidayPauseMs: 120,  // Brief beat before Sorting Hat fades in
  hatLineFadeMs: 400,       // Smooth fade between each Sorting Hat line
  hatLineHoldMs: 1200,      // Readable pause while the Sorting Hat speaks each line
  hatSceneFadeOutMs: 800,   // Sorting Hat fades out completely before UI house changes
  postHatPauseMs: 200,      // Calm beat after hat fades out before applying house theme
  diceRollMs: 1800,         // Single smooth deceleration roll (<= 2s)
  afterLandPauseMs: 450,    // Brief pause admiring the landed die face
  revealHoldMs: 1400,       // Time the lesson reveal card stays visible
  revealFadeOutMs: 450,     // Smooth fade-out of the reveal card before owl flies
  owlPreLetterMs: 2100,     // Owl swoop and hover before letter unfolds (3.0s total)
  owlExitTailMs: 900,       // Remaining owl glide-out after letter starts opening
  modalCloseMs: 350,        // Smooth fold-away when closing the letter
  trainSwapMs: 1650,        // Mid-point when train covers screen and views swap seamlessly
  trainTotalMs: 3400,       // Total single-pass Hogwarts Express glide (3.4s)
  envInsertMs: 750,         // Letter slides smoothly inside envelope pocket
  envCloseFlapMs: 750,      // Flap folds shut cleanly
  envSealStampMs: 550,      // Wax seal stamps onto flap tip
  envHoldMs: 350,           // Brief beat admiring sealed envelope
  envPinMs: 650,            // Envelope glides onto the bulletin board
};

// Supabase Auth & Postgres + Realtime Sync Configuration (Free tier, zero Google billing).
// Reads SUPABASE_URL and SUPABASE_ANON_KEY (publishable key) from window.__ENV__ (optional env.js),
// hardcoded defaults below, or one-time setup saved in localStorage.
// NEVER put a service_role key in client-side code.
const SUPABASE_CONFIG = {
  url: (typeof window !== 'undefined' && window.__ENV__ && window.__ENV__.SUPABASE_URL) || '',
  anonKey: (typeof window !== 'undefined' && window.__ENV__ && window.__ENV__.SUPABASE_ANON_KEY) || '',
  table: 'owl_post_progress',
};

// Optional automatic email endpoint configuration (opt-in only, when she turns on sharing)
const SHARE_CONFIG = {
  targetEmail: 'kermitforggy@gmail.com',
  // FormSubmit handles static GitHub Pages forms automatically after 1-click email activation.
  // You can also replace this URL with a Formspree or Web3Forms endpoint if preferred.
  endpoint: 'https://formsubmit.co/ajax/kermitforggy@gmail.com',
};

// 3. Anti-repeat configuration (unlimited rolls, persisted in localStorage)
const ANTI_REPEAT_CONFIG = {
  lessonHistoryLimit: 8,
  hardExcludeLast: 2,
  bookHistoryLimit: 4,
  bookCooldownPenalty: [0.38, 0.68, 0.85, 0.94],
  bookRarityBoost: {
    1: 1.0,
    2: 1.05,
    3: 1.0,
    4: 1.45,
    5: 1.0,
    6: 1.2,
  },
};

// 4. House definitions (visual design + house-matched letter greetings ONLY)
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

// ==========================================================================
// Philippine Standard Time (UTC+8 / Asia/Manila) Clock & Holiday Calendar
// Proclamation No. 1427, s. 2026 (2027 Official PH Holidays) + Valentine's Day
// Optional test query in URL: ?previewDate=2027-02-14 or ?previewDate=2027-01-01
// ==========================================================================

// Add official Eidul Fitr / Eidul Adha dates here once proclaimed separately:
// e.g. '2027-03-10': { name: "Eid'l Fitr", type: 'Regular Holiday', ... }
const CONFIRMED_LUNAR_HOLIDAYS = {};

// Movable 2027 dates from Proclamation No. 1427, s. 2026
const EXACT_DATE_HOLIDAYS = {
  '2027-02-06': {
    name: 'Chinese New Year',
    category: 'Special Non-Working Day',
    headline: 'Happy Chinese New Year!',
    subtext: 'Wishing you a calm, steady start to the new lunar year.',
    eventKey: null,
  },
  '2027-02-25': {
    name: 'EDSA People Power Revolution Anniversary',
    category: 'Special Working Day',
    headline: 'EDSA Anniversary',
    subtext: 'Hope your day feels steady, clear, and lighter than yesterday.',
    eventKey: null,
  },
  '2027-03-25': {
    name: 'Maundy Thursday',
    category: 'Regular Holiday',
    headline: 'A Quiet Maundy Thursday',
    subtext: 'Take today slowly. Quiet hours help restore a tired heart.',
    eventKey: null,
  },
  '2027-03-26': {
    name: 'Good Friday',
    category: 'Regular Holiday',
    headline: 'A Peaceful Good Friday',
    subtext: 'Let today move gently. Rest is allowed without explanation.',
    eventKey: null,
  },
  '2027-03-27': {
    name: 'Black Saturday',
    category: 'Special Non-Working Day',
    headline: 'A Calm Black Saturday',
    subtext: 'Quiet waiting still leads to brighter mornings ahead.',
    eventKey: null,
  },
  '2027-08-30': {
    name: 'National Heroes Day',
    category: 'Regular Holiday',
    headline: 'Happy National Heroes Day!',
    subtext: 'Take a well-earned pause and breathe a little easier today.',
    eventKey: null,
  },
};

// Fixed annual dates (Proclamation No. 1427, s. 2026 + Valentine's Day)
const ANNUAL_HOLIDAYS = {
  '01-01': {
    name: "New Year's Day",
    category: 'Regular Holiday',
    headline: 'Happy New Year!',
    subtext: 'Thankful to step into a fresh year with you still here.',
    eventKey: 'newyear',
  },
  '02-14': {
    name: "Valentine's Day",
    category: 'Special Day',
    headline: "Happy Valentine's Day",
    subtext: 'Whether today feels bright or heavy, you do not have to hide how you feel.',
    eventKey: 'valentines',
  },
  '04-09': {
    name: 'Araw ng Kagitingan',
    category: 'Regular Holiday',
    headline: 'Araw ng Kagitingan',
    subtext: 'Quiet courage still counts, especially on days that test you.',
    eventKey: null,
  },
  '05-01': {
    name: 'Labor Day',
    category: 'Regular Holiday',
    headline: 'Happy Labor Day!',
    subtext: 'You have been working hard. Give yourself real rest today.',
    eventKey: null,
  },
  '06-12': {
    name: 'Independence Day',
    category: 'Regular Holiday',
    headline: 'Happy Independence Day!',
    subtext: 'Wishing you peace of mind and a lighter kind of freedom today.',
    eventKey: null,
  },
  '08-21': {
    name: 'Ninoy Aquino Day',
    category: 'Special Non-Working Day',
    headline: 'Ninoy Aquino Day',
    subtext: 'Hope you get a quiet pause to reset and catch your breath.',
    eventKey: null,
  },
  '11-01': {
    name: "All Saints' Day",
    category: 'Special Non-Working Day',
    headline: "All Saints' Day",
    subtext: 'Sending quiet warmth to you and everyone you hold dear.',
    eventKey: null,
  },
  '11-02': {
    name: "All Souls' Day",
    category: 'Special Non-Working Day',
    headline: "All Souls' Day",
    subtext: 'Thinking of you on this quiet day. Take things gently.',
    eventKey: null,
  },
  '11-30': {
    name: 'Bonifacio Day',
    category: 'Regular Holiday',
    headline: 'Happy Bonifacio Day!',
    subtext: 'Stay steady and give yourself time to rest today.',
    eventKey: null,
  },
  '12-08': {
    name: 'Feast of the Immaculate Conception of Mary',
    category: 'Special Non-Working Day',
    headline: 'A Blessed Feast Day',
    subtext: 'Wishing you calm thoughts and gentle peace throughout the day.',
    eventKey: null,
  },
  '12-24': {
    name: 'Christmas Eve',
    category: 'Special Non-Working Day',
    headline: 'Merry Christmas Eve!',
    subtext: 'Thankful for another season together after everything we learned this year.',
    eventKey: 'christmas',
  },
  '12-25': {
    name: 'Christmas Day',
    category: 'Regular Holiday',
    headline: 'Merry Christmas!',
    subtext: 'Grateful to celebrate Christmas with you once again.',
    eventKey: 'christmas',
  },
  '12-30': {
    name: 'Rizal Day',
    category: 'Regular Holiday',
    headline: 'Rizal Day',
    subtext: 'A calm day near the end of the year. Pause and look back gently.',
    eventKey: null,
  },
  '12-31': {
    name: 'Last Day of the Year',
    category: 'Special Non-Working Day',
    headline: "Happy New Year's Eve!",
    subtext: 'Leaving the heavy moments behind and stepping forward clearly.',
    eventKey: 'newyear',
  },
};

// Special heartfelt event letter openers (pure English, zero em dashes, honest tone)
const SPECIAL_EVENT_LETTERS = {
  valentines: {
    paragraphs: [
      `Did I do something wrong, or are you just feeling down about something? Nevertheless, I still want to say this honestly today. I overthink easily when I feel like I might be at fault, so if you are ever feeling not yourself, please let me know. A word is really enough.`,
      `I am tired on some days too, yet I still want to continue what we have right now. I did not ask for you just for fun, and I meant everything I said. Even if today feels heavy instead of celebratory, I am still glad to have you.`,
    ],
    quote: `“You never have to pretend today feels bright when your heart feels heavy.”`,
  },
  christmas: {
    paragraphs: [
      `I am thankful to celebrate Christmas with you once again, and I hope we get to welcome the New Year together as well. We went through months with misunderstandings and changed a lot along the way learning how to understand each other, yet neither of us willingly gave up.`,
      `If you are feeling quiet or drained even during the holidays, take things slowly and let yourself breathe. I will always be grateful for having you as a friend and for what we have been growing into.`,
    ],
    quote: `“Thankful we never gave up learning how to understand each other.”`,
  },
  newyear: {
    paragraphs: [
      `As we step into a new year, I am genuinely thankful for every honest moment we made it through together. Even the difficult months taught us how to slow down, listen better, and appreciate each other more clearly.`,
      `You do not have to carry every old worry into the coming days. Cool off when you need to, take things one calm step at a time, and know I am still serious about everything I promised you.`,
    ],
    quote: `“A new year does not ask for perfection, just steady honesty.”`,
  },
};

function getPHTContext() {
  const now = new Date();
  let params = null;
  try { params = new URLSearchParams(window.location.search); } catch {}
  const previewDate = params && params.get('previewDate'); // e.g., ?previewDate=2027-02-14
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
  for (const part of formatter.formatToParts(now)) {
    parts[part.type] = part.value;
  }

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
  const holiday =
    CONFIRMED_LUNAR_HOLIDAYS[isoDate] ||
    EXACT_DATE_HOLIDAYS[isoDate] ||
    ANNUAL_HOLIDAYS[mmdd] ||
    null;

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

  // Subtle day-of-week note when there is no major holiday
  let dayNote = '';
  if (weekday === 'Monday' && period === 'morning') {
    dayNote = 'Mondays can feel heavy early on, so go slowly with yourself.';
  } else if (weekday === 'Friday' && hour >= 12) {
    dayNote = 'It is Friday. You made it through the week.';
  } else if (weekday === 'Sunday' && hour >= 16) {
    dayNote = 'Sunday evenings can bring quiet overthinking before a new week.';
  }

  return {
    isoDate,
    mmdd,
    weekday,
    hour,
    period,
    periodLabel,
    holiday,
    timeOpening,
    dayNote,
  };
}

// 5. Year / Book groupings (NO "Film" word anywhere in visible labels)
const BOOKS = [
  { id: 1, numeral: 'I',   short: 'Stone',   title: "Sorcerer's Stone",      count: 5 },
  { id: 2, numeral: 'II',  short: 'Chamber', title: 'Chamber of Secrets',    count: 4 },
  { id: 3, numeral: 'III', short: 'Azkaban', title: 'Prisoner of Azkaban',   count: 5 },
  { id: 4, numeral: 'IV',  short: 'Goblet',  title: 'Goblet of Fire',        count: 1 },
  { id: 5, numeral: 'V',   short: 'Phoenix', title: 'Order of the Phoenix',  count: 5 },
  { id: 6, numeral: 'VI',  short: 'Prince',  title: 'Half-Blood Prince',     count: 2 },
];

// 6. All 22 lessons x 2 distinct batches (44 unique letters total)
//    Pure English, zero em dashes, honest and grounded tone.
const LESSONS = [
  // ===================== Sorcerer's Stone (5 lessons) =====================
  {
    id: 'f1-transfiguration',
    book: 1,
    lesson: 'Transfiguration',
    batches: [
      {
        paragraphs: [
          `In Transfiguration, even a simple matchstick stays mostly wood for a while before it starts to change. People work the same way. You do not figure everything out in one afternoon, and misunderstandings do not erase how far you have come.`,
          `Give yourself room to grow slowly. I still appreciate how we have been learning to understand each other along the way, and I meant it when I said I am not walking away.`,
        ],
        quote: `“Slow change still counts as real progress.”`,
      },
      {
        paragraphs: [
          `Good Transfiguration takes repetition and patience, not perfection on the first wave. Some days you only move an inch forward, and that still matters more than quitting halfway.`,
          `If today feels stagnant, stop judging yourself for not changing overnight. Keep going steadily. You have already proven you can handle difficult seasons.`,
        ],
        quote: `“An inch forward on a tiring day still counts.”`,
      },
    ],
  },
  {
    id: 'f1-potions',
    book: 1,
    lesson: 'Potions',
    batches: [
      {
        paragraphs: [
          `Potions never turns out right when you rush the heat. If you feel frustrated or tired right now, take some time to cool off and manage your feelings slowly instead of forcing an answer tonight.`,
          `Think through what is actually in front of you when your head feels clearer. You do not have to fix everything in one hour, and a quiet pause is completely fine.`,
        ],
        quote: `“Take the pot off high heat first. Clarity comes after.”`,
      },
      {
        paragraphs: [
          `One impatient stir can cloud an entire cauldron. Emotions get clouded the exact same way when exhaustion takes over.`,
          `Let things settle quietly before deciding anything big. Drink water, get comfortable, and come back to your thoughts once your chest feels lighter.`,
        ],
        quote: `“Let things settle before you decide what they mean.”`,
      },
    ],
  },
  {
    id: 'f1-flying',
    book: 1,
    lesson: 'Flying',
    batches: [
      {
        paragraphs: [
          `Everyone wobbles during the first flying lesson the moment their feet leave the grass. Feeling shaky or unsure does not mean you are failing. It usually just means you are trying something unfamiliar.`,
          `Stay low to the ground for a bit if you need to. You do not have to rush ahead of anyone today. Find your balance first, then go at your own pace.`,
        ],
        quote: `“Wobbling is normal when you are learning to stay steady.”`,
      },
      {
        paragraphs: [
          `Even skilled flyers check the wind before taking off. On heavy days, slowing down is not weakness, it is just reading the weather honestly.`,
          `If you need to sit things out for a few hours and recover your balance, do it without guilt. The sky is still going to be there tomorrow.`,
        ],
        quote: `“Reading the weather honestly is part of flying well.”`,
      },
    ],
  },
  {
    id: 'f1-dada',
    book: 1,
    lesson: 'Defense Against the Dark Arts',
    batches: [
      {
        paragraphs: [
          `First-year Defense is simple. You do not need to be fearless all the time, and you do not need to carry heavy thoughts alone. Naming what is bothering you already makes it smaller.`,
          `If you ever feel not yourself, just tell me. A word is really enough. Even when things feel quiet on your side, you still have someone willing to listen.`,
        ],
        quote: `“Saying one honest word beats carrying everything in silence.”`,
      },
      {
        paragraphs: [
          `Protecting yourself does not always look like fighting back loudly. Sometimes it simply means turning away from drained conversations and resting somewhere calm.`,
          `You are allowed to tell the truth when you are tired. Keeping everything bottled up only makes the quiet hours feel heavier.`,
        ],
        quote: `“Honesty keeps the quiet hours from feeling so heavy.”`,
      },
    ],
  },
  {
    id: 'f1-charms',
    book: 1,
    lesson: 'Charms',
    batches: [
      {
        paragraphs: [
          `Wingardium Leviosa only worked once they stopped tensing up and softened their wrist. Sometimes pushing harder only makes the day feel heavier than it needs to be.`,
          `Drop your shoulders for a minute and give yourself a break. You have been trying hard enough already, so a little softness tonight is well earned.`,
        ],
        quote: `“A lighter touch usually lifts more than forcing it.”`,
      },
      {
        paragraphs: [
          `Small charms often get overlooked next to giant spells, yet they are the ones that make everyday life genuinely easier. Gentle habits work the same way.`,
          `A proper meal, ten quiet minutes, one honest check in. Little things add up faster than people give them credit for.`,
        ],
        quote: `“Small everyday kindness quietly carries you through.”`,
      },
    ],
  },

  // ===================== Chamber of Secrets (4 lessons) =====================
  {
    id: 'f2-herbology',
    book: 2,
    lesson: 'Herbology',
    batches: [
      {
        paragraphs: [
          `Repotting Mandrakes is loud, messy, and exhausting. Some days feel like that too, where everything inside your head gets noisy and tiring at once.`,
          `It does not mean something is broken. It usually just means you are outgrowing an old space and settling into a calmer one. Rest properly tonight and let the noise fade down.`,
        ],
        quote: `“Growth rarely feels quiet while you are right in the middle of it.”`,
      },
      {
        paragraphs: [
          `You never yell at a plant for taking weeks to sprout. Still, it is easy to be impatient with yourself when progress feels slow.`,
          `Give yourself consistent care instead of harsh pressure. Water, sleep, calm air, and time do more work than rushing ever will.`,
        ],
        quote: `“Nothing grows stronger from being yelled at to hurry.”`,
      },
    ],
  },
  {
    id: 'f2-dada',
    book: 2,
    lesson: 'Defense Against the Dark Arts',
    batches: [
      {
        paragraphs: [
          `When a room gets chaotic like loose pixies everywhere, panicking only makes things louder. Taking one calm breath and looking at the situation clearly helps more than reacting right away.`,
          `I know we have had months with misunderstandings before, and slowing down to really hear each other always made the difference. We can handle heavy days the same way.`,
        ],
        quote: `“Slowing down keeps a small storm from turning bigger.”`,
      },
      {
        paragraphs: [
          `Loud advice is easy to find and rarely helpful when you are already overwhelmed. What actually helps is stepping back and sorting out what is real from what is just noise.`,
          `Trust your own calm judgment. Once the room quiets down, the next right step usually becomes obvious.`,
        ],
        quote: `“Filter out the noise first. Clear thinking comes next.”`,
      },
    ],
  },
  {
    id: 'f2-transfiguration',
    book: 2,
    lesson: 'Transfiguration',
    batches: [
      {
        paragraphs: [
          `Like a goblet that still has a small furry tail left over, not every effort comes out polished on the first try. That is still completely fine.`,
          `You do not need to be put together all the time for me to appreciate you. I value the real version of you, messy days included, and I have always meant that.`,
        ],
        quote: `“An imperfect try still holds real value.”`,
      },
      {
        paragraphs: [
          `Funny how we notice every flaw in our own work while barely noticing them in anyone else. Most of the things you criticize yourself for are not nearly as big as they feel.`,
          `Give yourself the same fairness you give other people. Being human and figuring things out along the way is nothing to be ashamed of.`,
        ],
        quote: `“You deserve the same fairness you offer everyone else.”`,
      },
    ],
  },
  {
    id: 'f2-dueling-club',
    book: 2,
    lesson: 'Dueling Club',
    batches: [
      {
        paragraphs: [
          `Dueling Club teaches you to put up a shield when you need space to think. Taking a step back to protect your peace is not cold or selfish. It is actually considerate.`,
          `If your emotions feel too close to the surface tonight, pause and protect your energy. Cool off at your own pace, and talk whenever you feel ready.`,
        ],
        quote: `“Stepping back to shield your peace helps everyone involved.”`,
      },
      {
        paragraphs: [
          `Even before a duel starts, both people bow out of mutual respect. Knowing how to disagree without losing respect for each other makes every bond stronger.`,
          `Whenever things feel tense, remember the goal is understanding each other, not winning an argument. Taking a calm pause keeps that intact.`,
        ],
        quote: `“Respect matters most during tense moments, not only easy ones.”`,
      },
    ],
  },

  // ===================== Prisoner of Azkaban (5 lessons) =====================
  {
    id: 'f3-divination',
    book: 3,
    lesson: 'Divination',
    batches: [
      {
        paragraphs: [
          `Staring at tea leaves trying to guess the worst outcome only ruins the warm cup in front of you. Overthinking makes small doubts look much heavier than they actually are.`,
          `I overthink easily too when I feel I got something wrong, so I understand how draining it gets. Let go of guessing tomorrow for tonight and just deal with today.`,
        ],
        quote: `“Most worst-case predictions are just guesses, not facts.”`,
      },
      {
        paragraphs: [
          `Even trained seers misread hazy rooms and cloudy crystals. Guessing what someone else is thinking without asking rarely lands close to the truth.`,
          `When uncertainty starts spiraling, pause and ask plainly instead of inventing gloomy stories. Honest clarity saves so much energy.`,
        ],
        quote: `“Asking plainly beats guessing in the fog.”`,
      },
    ],
  },
  {
    id: 'f3-care-magical-creatures',
    book: 3,
    lesson: 'Care of Magical Creatures',
    batches: [
      {
        paragraphs: [
          `With a Hippogriff, rushing in never works. You stay still, show respect, and let trust build at a comfortable speed.`,
          `If your feelings feel guarded right now, treat yourself with that same patience. Good understanding takes time, and I am willing to keep taking that time with you.`,
        ],
        quote: `“Patience and respect always go further than pushing.”`,
      },
      {
        paragraphs: [
          `Strong creatures can still feel startled when the world moves too fast. Being strong never means you stop needing gentleness.`,
          `Take today at a steady walking pace. You do not have to prove how tough you are every single hour.`,
        ],
        quote: `“Even steady hearts deserve a calm, gentle pace.”`,
      },
    ],
  },
  {
    id: 'f3-dada',
    book: 3,
    lesson: 'Defense Against the Dark Arts',
    batches: [
      {
        paragraphs: [
          `After the cold gets too close, Lupin hands over chocolate because recovery starts with small, ordinary care. You do not need some grand speech to feel better right away.`,
          `Get something to eat, rest your eyes, and let this evening pass calmly. I am tired some days too, yet I still care about staying steady and showing up for what we have.`,
        ],
        quote: `“Small comforts still help carry you out of a cold day.”`,
      },
      {
        paragraphs: [
          `A sudden chill can drain energy even when nothing looks wrong from outside. Tiredness like that is real, and resting is the sensible response.`,
          `Take care of the basics first tonight. Warmth, food, quiet rest, and less screen noise go a long way.`,
        ],
        quote: `“Start with the basics when your energy runs low.”`,
      },
    ],
  },
  {
    id: 'f3-boggart-defense',
    book: 3,
    lesson: 'Boggart Defense (Riddikulus)',
    batches: [
      {
        paragraphs: [
          `A Boggart feeds on silence and imagination. The moment you bring a heavy fear out into the open and look at it plainly, it stops feeling unstoppable.`,
          `Sometimes one honest conversation or a small laugh is enough to take the edge off. You do not have to let one bad thought run the whole night.`,
        ],
        quote: `“What looks huge in the dark usually shrinks once you name it.”`,
      },
      {
        paragraphs: [
          `Funny how the things we dread most in private lose half their weight once spoken out loud. Silence gives worries too much room to echo.`,
          `Share it plainly whenever you are ready, or write it down and set it aside. Either way, do not let it keep repeating unchecked.`,
        ],
        quote: `“Worries echo louder when you keep them locked inside.”`,
      },
    ],
  },
  {
    id: 'f3-patronus-practice',
    book: 3,
    lesson: 'Patronus Practice',
    batches: [
      {
        paragraphs: [
          `You do not need a spotless past to cast a Patronus. One genuinely good memory is enough to push the heavy feeling back for a while.`,
          `Even if today felt flat, remember the moments we made it through together without giving up. Those good days were real, and more are still ahead.`,
        ],
        quote: `“One real memory of warmth is enough to steady the dark.”`,
      },
      {
        paragraphs: [
          `Most wizards do not form a full Patronus on the first try. Usually it starts as a thin silver mist, and that is still real protection.`,
          `Small pockets of calm count tonight too. You do not have to feel completely cheerful for things to already be improving.`,
        ],
        quote: `“A faint flicker of calm still pushes back the fog.”`,
      },
    ],
  },

  // ===================== Goblet of Fire (1 lesson) =====================
  {
    id: 'f4-moody-dada',
    book: 4,
    lesson: "Moody's Defense Against the Dark Arts",
    batches: [
      {
        paragraphs: [
          `Moody was blunt, and honestly some days are like that too. Pretending something does not hurt never solves it, so it is okay to admit when things feel unfair or tiring.`,
          `Just stay aware of what actually matters while you work through it. Think through the consequences calmly, stay honest with yourself, and do not throw away good things out of exhaustion.`,
        ],
        quote: `“Being honest about how you feel is part of staying grounded.”`,
      },
      {
        paragraphs: [
          `Constant vigilance works best when it keeps you observant, not paranoid. Notice what drains you, and notice equally who genuinely shows up and means what they say.`,
          `Protect your time and your trust carefully, and never forget that real effort is rare and worth keeping close.`,
        ],
        quote: `“Notice who actually stays consistent when days get hard.”`,
      },
    ],
  },

  // ===================== Order of the Phoenix (5 lessons) =====================
  {
    id: 'f5-dada',
    book: 5,
    lesson: 'Defense Against the Dark Arts',
    batches: [
      {
        paragraphs: [
          `The Room of Requirement showed up whenever people genuinely needed a quiet place to breathe. You can treat this little page the same way.`,
          `If you ever have no one to talk to and feel like shutting down, come roll here or send a single word. I am not here for fun, and I genuinely care about how you are doing.`,
        ],
        quote: `“A quiet space helps, and you do not have to disappear to find one.”`,
      },
      {
        paragraphs: [
          `Learning feels completely different when people actually support each other instead of competing. You do not have to go through heavy weeks entirely on your own.`,
          `Keep reaching toward the calm places and people that help you think clearly. Support is meant to be used when you need it.`,
        ],
        quote: `“Steady support turns heavy weeks into manageable ones.”`,
      },
    ],
  },
  {
    id: 'f5-divination',
    book: 5,
    lesson: 'Divination',
    batches: [
      {
        paragraphs: [
          `Not everyone understands what goes on behind the scenes, and being misread hurts more than people admit. Still, one misunderstanding never erases who you really are.`,
          `Read people you trust closely, and give yourself grace too. You are aware of how hard I try to understand you, and I want to keep extending that same effort back to you.`,
        ],
        quote: `“Being misunderstood for a moment does not change your worth.”`,
      },
      {
        paragraphs: [
          `People often jump to conclusions quickly, especially during tense weeks. Taking an extra minute to actually listen changes the whole outcome.`,
          `Give yourself credit for trying to understand clearly instead of reacting blindly. That patience is rarer than you think.`,
        ],
        quote: `“Listening carefully clears up more than quick assumptions.”`,
      },
    ],
  },
  {
    id: 'f5-potions',
    book: 5,
    lesson: 'Potions',
    batches: [
      {
        paragraphs: [
          `The Draught of Peace is delicate. Too much pressure and it turns heavy; too little care and the mind keeps running in circles.`,
          `If you are exhausted from replaying things today, set it down for tonight. Sleep first, think clearly in the morning, and handle one piece at a time.`,
        ],
        quote: `“Rest tonight first so you can think clearly tomorrow.”`,
      },
      {
        paragraphs: [
          `When a week feels demanding from every direction, perfection is usually the wrong target. Calm consistency carries you much further.`,
          `Let one quiet evening reset your pacing. You have done plenty for today.`,
        ],
        quote: `“Calm consistency outlasts exhausting perfection.”`,
      },
    ],
  },
  {
    id: 'f5-choir',
    book: 5,
    lesson: 'Choir',
    batches: [
      {
        paragraphs: [
          `In the choir, every part matters even when a voice is soft. You never have to be the loudest person in the room for your absence to be felt.`,
          `So when you feel quiet or distant, remember your presence still counts. Saying even one simple word helps more than disappearing in silence.`,
        ],
        quote: `“A soft voice still shapes the whole song.”`,
      },
      {
        paragraphs: [
          `Harmonies only work when different tones give each other space instead of drowning each other out. Good relationships work the same way.`,
          `Your thoughts deserve room just as much as anyone else's. Never shrink yourself just to keep things simple.`,
        ],
        quote: `“Your own note belongs in the harmony.”`,
      },
    ],
  },
  {
    id: 'f5-occlumency',
    book: 5,
    lesson: 'Occlumency',
    batches: [
      {
        paragraphs: [
          `Occlumency is really just learning to close the door on thoughts that keep circling when you are trying to rest. You do not need an empty mind, just a quieter one.`,
          `Manage your emotions slowly before you react or spiral tonight. Leave the sharp thoughts outside the door until daylight makes them easier to sort through.`,
        ],
        quote: `“Give your mind a quiet pause before letting thoughts take over.”`,
      },
      {
        paragraphs: [
          `Not every passing thought deserves your full attention. Some are just tired noise left over from a long day.`,
          `Notice the thought, set it gently to the side, and let your mind rest. Morning usually brings better perspective.`,
        ],
        quote: `“Not every loud thought deserves to be answered tonight.”`,
      },
    ],
  },

  // ===================== Half-Blood Prince (2 lessons) =====================
  {
    id: 'f6-potions',
    book: 6,
    lesson: "Potions (Slughorn's Felix Felicis & Draught of Living Death)",
    batches: [
      {
        paragraphs: [
          `Crushing the bean gently worked better than slicing at it by force. Funny how a calm, thoughtful approach usually turns out better than rushing in angry or tired.`,
          `I am glad for the good surprises that came from being patient with each other too. Leave a little room for things to work out lightly once in a while.`,
        ],
        quote: `“A gentle method often brings better luck than forcing the outcome.”`,
      },
      {
        paragraphs: [
          `Sometimes luck simply looks like staying steady enough to notice a good chance when it arrives. Good moments rarely announce themselves loudly.`,
          `Give yourself credit for keeping going even on dry stretches. Better turns show up when you least expect them.`,
        ],
        quote: `“Steady patience leaves room for good turns to land.”`,
      },
    ],
  },
  {
    id: 'f6-apparition',
    book: 6,
    lesson: 'Apparition (Nonverbal Precision)',
    batches: [
      {
        paragraphs: [
          `Destination, Determination, Deliberation. Moving past a heavy day does not happen in one jump, and rushing it only leaves parts of you drained.`,
          `Keep moving steadily and consider where you want things to go before acting. I am still willing to keep continuing forward with you, one honest step at a time.`,
        ],
        quote: `“Move steadily enough to bring your whole heart with you.”`,
      },
      {
        paragraphs: [
          `Direction matters more than speed. Taking an extra second to be deliberate prevents unnecessary mistakes and regret later on.`,
          `Slow down, keep clear on what genuinely matters to you, and step forward cleanly when you are ready.`,
        ],
        quote: `“Clear direction always matters more than rushing.”`,
      },
    ],
  },
];

// ==========================================================================
// State & Persistence (localStorage)
// ==========================================================================
const STORAGE_KEY = 'gryffindor-owl-post-state-v2';
const THEME_KEY = 'gryffindor-owl-theme';
const HOUSE_KEY = 'hogwarts-owl-house';
const ACCOUNT_STORAGE_KEY = 'hogwarts-owl-account-v1';

function loadState() {
  const fallback = {
    totalRolls: 0,
    recentLessonIds: [],
    recentBooks: [],
    discoveredIds: [],
    batchNumber: 0,         // 0 = Batch 1, 1 = Batch 2, cycles cleanly on future resets
    mode: 'normal',         // 'normal' (Archive) or 'endless' (Messages log)
    endlessUnlocked: false, // Unlocks once any full 22-lesson batch is completed
    endlessHistory: [],     // List of { lessonId, batchIndex, name, signOff, rollNumber, timeLabel }
    lastEndlessCombo: null, // Prevents identical lesson+batch repeat back-to-back
    house: 'gryffindor',
    houseChosen: false,     // True once the user has picked a house (no repeat popup on load)
  };
  try {
    const savedHouse = localStorage.getItem(HOUSE_KEY);
    if (savedHouse && HOUSES[savedHouse]) {
      fallback.house = savedHouse;
      fallback.houseChosen = true;
    }

    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const hasSavedHouse = Boolean(savedHouse && HOUSES[savedHouse]);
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
      house: hasSavedHouse ? savedHouse : (HOUSES[parsed.house] ? parsed.house : 'gryffindor'),
      houseChosen: Boolean(parsed.houseChosen) || hasSavedHouse || (Number(parsed.totalRolls) > 0),
    };
  } catch {
    return fallback;
  }
}

function saveState(skipCloudPush = false) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
  if (!skipCloudPush) {
    if (typeof markLocalChange === 'function') {
      markLocalChange();
    }
    if (typeof scheduleCloudAutoPush === 'function') {
      scheduleCloudAutoPush();
    }
  }
}

let state = loadState();
let syncDebounceTimer = null;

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
let sessionPickedHouseThisVisit = false; // Tracks if user picked a house this session before signing in
let isAnimating = false;
let isSorting = false;
let pendingCompletionCheck = false;
let lastFocusedBeforeModal = null;
let lastUsedName = null;
let lastUsedEmoji = null;
let currentSpin = { x: -18, y: 28 };

const FACE_ROTATIONS = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: 180 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  5: { x: -90, y: 0 },
  6: { x: 90, y: 0 },
};

// ==========================================================================
// Helper Pickers (Name & Anti-Repeat Emoji)
// ==========================================================================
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

// House-matched greeting (ONLY the opening salutation changes per house)
function pickHouseGreeting(name, houseId) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  const list = house.greetings || PERSONALIZATION.salutationStyles;
  const fn = list[Math.floor(Math.random() * list.length)];
  return fn(name);
}

// Keep time references natural at any hour (morning, afternoon, evening, or late night)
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

// ==========================================================================
// DOM References
// ==========================================================================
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
  phtContextLine: document.getElementById('phtContextLine'),
  holidaySplashOverlay: document.getElementById('holidaySplashOverlay'),
  holidayBadgeText: document.getElementById('holidayBadgeText'),
  holidayHeadline: document.getElementById('holidayHeadline'),
  holidaySubtext: document.getElementById('holidaySubtext'),
  sortingOverlay: document.getElementById('sortingOverlay'),
  sortingTitle: document.getElementById('sortingTitle'),
  sortingSpeech: document.getElementById('sortingSpeech'),
  houseGrid: document.getElementById('houseGrid'),
  completionModal: document.getElementById('completionModal'),
  completionCopy: document.getElementById('completionCopy'),
  completionResetBtn: document.getElementById('completionResetBtn'),
  completionEndlessBtn: document.getElementById('completionEndlessBtn'),
  hoverPreviewText: document.getElementById('hoverPreviewText'),
  owlOverlay: document.getElementById('owlOverlay'),
  boardNavBtn: document.getElementById('boardNavBtn'),
  boardNavLabel: document.getElementById('boardNavLabel'),
  boardNavBadge: document.getElementById('boardNavBadge'),
  backToDiceBtn: document.getElementById('backToDiceBtn'),
  activeBoardTitle: document.getElementById('activeBoardTitle'),
  renameBoardBtn: document.getElementById('renameBoardBtn'),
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
  sendNoticeBtn: document.getElementById('sendNoticeBtn'),
  sendTranscriptBtn: document.getElementById('sendTranscriptBtn'),
  copyTranscriptBtn: document.getElementById('copyTranscriptBtn'),
  copyTranscriptLabel: document.getElementById('copyTranscriptLabel'),
  shareFeedback: document.getElementById('shareFeedback'),
  accountModal: document.getElementById('accountModal'),
  accountCloseX: document.getElementById('accountCloseX'),
  authStatusBadge: document.getElementById('authStatusBadge'),
  accountSubtitle: document.getElementById('accountSubtitle'),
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

// ==========================================================================
// Cohesive Hogwarts Web Audio Engine (Stylized BG Music + Harmonized SFX)
// All SFX share one warm reverb acoustic space so nothing sounds "inserted".
// ==========================================================================
const SOUND_MUTED_KEY = 'hogwarts-owl-sound-muted-v1';

const audioEngine = (() => {
  let ctx = null;
  let masterGain = null;
  let sfxBus = null;
  let musicBus = null;
  let reverbNode = null;
  let musicLoopTimer = null;
  let currentTrack = 'main';
  let stepIndex = 0;
  let isMuted = false;
  let unlocked = false;

  try { isMuted = localStorage.getItem(SOUND_MUTED_KEY) === 'true'; } catch {}

  function createWarmReverb(audioCtx) {
    const seconds = 1.65;
    const rate = audioCtx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = audioCtx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.6);
        data[i] = (Math.random() * 2 - 1) * decay * 0.45;
      }
    }
    const convolver = audioCtx.createConvolver();
    convolver.buffer = impulse;
    return convolver;
  }

  function createNoiseBuffer(audioCtx, durationSec = 1.2) {
    const length = Math.floor(audioCtx.sampleRate * durationSec);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  let sharedNoiseBuffer = null;

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 3;

    masterGain = ctx.createGain();
    masterGain.gain.value = isMuted ? 0 : 0.85;

    musicBus = ctx.createGain();
    musicBus.gain.value = 0.24; // Soft, non-intrusive background score

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.72;

    reverbNode = createWarmReverb(ctx);
    const reverbWet = ctx.createGain();
    reverbWet.gain.value = 0.28;

    musicBus.connect(compressor);
    sfxBus.connect(compressor);
    musicBus.connect(reverbNode);
    sfxBus.connect(reverbNode);
    reverbNode.connect(reverbWet);
    reverbWet.connect(compressor);

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    sharedNoiseBuffer = createNoiseBuffer(ctx, 1.8);
    return ctx;
  }

  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume().catch(() => {});
    }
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
    if (c && masterGain) {
      masterGain.gain.setTargetAtTime(isMuted ? 0 : 0.85, c.currentTime, 0.08);
    }
    if (!isMuted) unlock();
    syncMuteUI();
  }

  // Note helper for celesta / harp / pad tones
  function playTone(freq, {
    type = 'sine',
    startOffset = 0,
    duration = 0.6,
    gain = 0.14,
    attack = 0.02,
    bus = 'sfx',
    filterFreq = 3200,
    detune = 0,
    slideToFreq = null,
  } = {}) {
    if (isMuted) return;
    const c = ensureContext();
    if (!c) return;

    const t = c.currentTime + startOffset;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const g = c.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideToFreq), t + duration * 0.85);
    }
    if (detune) osc.detune.value = detune;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(filter);
    filter.connect(g);
    g.connect(bus === 'music' ? musicBus : sfxBus);

    osc.start(t);
    osc.stop(t + duration + 0.04);
  }

  function playFilteredNoise({
    startOffset = 0,
    duration = 0.3,
    gain = 0.12,
    filterType = 'bandpass',
    freq = 900,
    freqEnd = null,
    q = 1.4,
    attack = 0.02,
    bus = 'sfx',
  } = {}) {
    if (isMuted) return;
    const c = ensureContext();
    if (!c || !sharedNoiseBuffer) return;

    const t = c.currentTime + startOffset;
    const src = c.createBufferSource();
    src.buffer = sharedNoiseBuffer;

    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    if (freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
    }
    filter.Q.value = q;

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(bus === 'music' ? musicBus : sfxBus);

    src.start(t);
    src.stop(t + duration + 0.04);
  }

  // Celesta bell helper (fundamental + soft 2x shimmer)
  function playCelesta(freq, startOffset = 0, duration = 1.05, gain = 0.13, bus = 'music') {
    playTone(freq, { type: 'sine', startOffset, duration, gain, attack: 0.012, bus, filterFreq: 3600 });
    playTone(freq * 2, { type: 'triangle', startOffset, duration: duration * 0.65, gain: gain * 0.24, attack: 0.008, bus, filterFreq: 4200 });
  }

  // ------------------------------------------------------------------------
  // 1. Background Music Loops:
  //    'main'  -> "Prologue" / Hedwig's Theme celesta waltz mood (E minor)
  //    'board' -> "Diagon Alley" warm plucked lute & flute coziness (D Dorian)
  // ------------------------------------------------------------------------
  const MAIN_THEME_SEQ = [
    // B4  E5  G5  F#5 | E5  B5  A5  F#5 | E5  G5  F#5  D#5 | F5  B4  -  -
    { f: 493.88, d: 0.9, p: 164.81 }, { f: 659.25, d: 1.1 }, { f: 783.99, d: 0.65 }, { f: 739.99, d: 0.8 },
    { f: 659.25, d: 1.1, p: 196.00 }, { f: 987.77, d: 1.05 }, { f: 880.00, d: 1.35, p: 146.83 }, { f: 739.99, d: 1.2 },
    { f: 659.25, d: 1.0, p: 164.81 }, { f: 783.99, d: 0.65 }, { f: 739.99, d: 0.85 }, { f: 622.25, d: 1.0, p: 123.47 },
    { f: 698.46, d: 0.9 }, { f: 493.88, d: 1.4, p: 164.81 }, { f: 0, d: 0.6 }, { f: 0, d: 0.5 },
  ];

  const BOARD_THEME_SEQ = [
    // Warm Diagon-Alley-inspired D Dorian plucked melody + soft woodwind harmony
    { f: 587.33, d: 0.7, p: 146.83 }, { f: 659.25, d: 0.55 }, { f: 698.46, d: 0.7 }, { f: 880.00, d: 0.85, p: 220.00 },
    { f: 783.99, d: 0.6 }, { f: 698.46, d: 0.6 }, { f: 659.25, d: 0.8, p: 196.00 }, { f: 587.33, d: 0.9 },
    { f: 523.25, d: 0.7, p: 130.81 }, { f: 587.33, d: 0.55 }, { f: 659.25, d: 0.75 }, { f: 783.99, d: 0.85, p: 196.00 },
    { f: 659.25, d: 0.65 }, { f: 587.33, d: 0.9, p: 146.83 }, { f: 440.00, d: 0.9 }, { f: 0, d: 0.55 },
  ];

  function scheduleNextMusicStep() {
    if (!unlocked) return;
    const seq = currentTrack === 'board' ? BOARD_THEME_SEQ : MAIN_THEME_SEQ;
    const note = seq[stepIndex % seq.length];
    stepIndex += 1;

    if (!isMuted && note.f > 0) {
      if (currentTrack === 'board') {
        // Warm lute-like pluck + gentle flute shadow
        playTone(note.f, { type: 'triangle', startOffset: 0, duration: note.d * 0.95, gain: 0.11, attack: 0.01, bus: 'music', filterFreq: 2100 });
        playTone(note.f * 0.5, { type: 'sine', startOffset: 0.01, duration: note.d * 1.1, gain: 0.06, attack: 0.03, bus: 'music', filterFreq: 1400 });
      } else {
        // Celesta music-box chime
        playCelesta(note.f, 0, note.d * 1.25, 0.105, 'music');
      }
      if (note.p) {
        playTone(note.p, { type: 'sine', startOffset: 0, duration: 2.3, gain: 0.065, attack: 0.35, bus: 'music', filterFreq: 750 });
      }
    }

    const stepMs = currentTrack === 'board' ? 420 : 520;
    musicLoopTimer = setTimeout(scheduleNextMusicStep, stepMs);
  }

  function startMusicLoop() {
    clearTimeout(musicLoopTimer);
    if (!unlocked) return;
    scheduleNextMusicStep();
  }

  function setMusicTrack(trackName) {
    if (currentTrack === trackName) return;
    currentTrack = trackName;
    stepIndex = 0;
    const c = ensureContext();
    if (c && musicBus && !isMuted) {
      // Gentle crossfade dip when transitioning tracks
      const t = c.currentTime;
      musicBus.gain.cancelScheduledValues(t);
      musicBus.gain.setTargetAtTime(0.03, t, 0.25);
      musicBus.gain.setTargetAtTime(0.24, t + 0.65, 0.45);
    }
    if (unlocked) startMusicLoop();
  }

  // ------------------------------------------------------------------------
  // 2. General Magical Button Click (KFNhJnp7eQ0 stylized)
  // ------------------------------------------------------------------------
  function playButtonClick() {
    unlock();
    if (isMuted) return;
    const pitchJitter = 0.96 + Math.random() * 0.08;
    // Soft wooden parchment tap + gentle high crystal sparkle (not realistic)
    playTone(290 * pitchJitter, { type: 'triangle', duration: 0.075, gain: 0.085, attack: 0.004, filterFreq: 1300 });
    playTone(1240 * pitchJitter, { type: 'sine', startOffset: 0.012, duration: 0.14, gain: 0.038, attack: 0.006, filterFreq: 3200 });
  }

  // ------------------------------------------------------------------------
  // 3. House-Matched Spell + Dice Roll SFX (bqixAkezavI inspired, 1 per house)
  // ------------------------------------------------------------------------
  function playDiceRoll(houseId) {
    unlock();
    if (isMuted) return;

    // Gentle wooden cube clacks during the 1.8s roll
    [0.05, 0.26, 0.52, 0.84, 1.22].forEach((offset, idx) => {
      const freq = 230 + (idx % 2) * 55 + Math.random() * 30;
      playTone(freq, { type: 'triangle', startOffset: offset, duration: 0.08, gain: 0.065 - idx * 0.007, attack: 0.004, filterFreq: 1100 });
    });

    if (houseId === 'gryffindor') {
      // Bold Incendio / Expelliarmus flare: warm crackling whoosh + bright crimson-gold fifth
      playFilteredNoise({ startOffset: 0.05, duration: 1.4, gain: 0.11, filterType: 'bandpass', freq: 380, freqEnd: 1500, q: 1.3, attack: 0.15 });
      playCelesta(440, 0.18, 1.3, 0.11, 'sfx');
      playCelesta(659.25, 0.34, 1.35, 0.12, 'sfx');
      playTone(880, { type: 'triangle', startOffset: 0.52, duration: 1.15, gain: 0.08, attack: 0.08, filterFreq: 2600 });
    } else if (houseId === 'hufflepuff') {
      // Warm Lumos / Herbivicus bloom: soft golden major-7th chime + cozy shimmer
      playFilteredNoise({ startOffset: 0.08, duration: 1.25, gain: 0.075, filterType: 'lowpass', freq: 900, freqEnd: 520, q: 1.0, attack: 0.2 });
      [349.23, 440, 523.25, 659.25].forEach((f, i) => {
        playCelesta(f, 0.15 + i * 0.18, 1.3, 0.1, 'sfx');
      });
    } else if (houseId === 'ravenclaw') {
      // Airy Wingardium Leviosa spell: ascending crystalline arpeggio + airy shimmer
      playFilteredNoise({ startOffset: 0.06, duration: 1.5, gain: 0.085, filterType: 'highpass', freq: 1200, freqEnd: 2600, q: 1.2, attack: 0.2 });
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        playCelesta(f, 0.12 + i * 0.16, 1.15, 0.095, 'sfx');
      });
    } else {
      // Sleek Slytherin Protego silver shield: low resonant sweep + cool minor-9th glass chime
      playFilteredNoise({ startOffset: 0.05, duration: 1.4, gain: 0.09, filterType: 'bandpass', freq: 620, freqEnd: 320, q: 2.0, attack: 0.12 });
      [329.63, 493.88, 587.33, 739.99].forEach((f, i) => {
        playTone(f, { type: 'sine', startOffset: 0.16 + i * 0.17, duration: 1.35, gain: 0.095, attack: 0.03, filterFreq: 2400 });
      });
    }
  }

  // ------------------------------------------------------------------------
  // 4. Owl Delivery SFX (6RWLrkQWwLk stylized: soft twin hoot + wing flutter)
  // ------------------------------------------------------------------------
  function playOwl() {
    unlock();
    if (isMuted) return;
    // Soft wing whooshes
    playFilteredNoise({ startOffset: 0.08, duration: 0.45, gain: 0.09, filterType: 'bandpass', freq: 480, freqEnd: 260, q: 1.1, attack: 0.08 });
    playFilteredNoise({ startOffset: 0.72, duration: 0.48, gain: 0.08, filterType: 'bandpass', freq: 540, freqEnd: 280, q: 1.1, attack: 0.08 });

    // Stylized gentle owl hoot ("hoo... hooo-ooo")
    playTone(540, { type: 'sine', startOffset: 0.25, duration: 0.34, gain: 0.13, attack: 0.05, filterFreq: 1200, slideToFreq: 495 });
    playTone(510, { type: 'sine', startOffset: 0.72, duration: 0.68, gain: 0.145, attack: 0.06, filterFreq: 1200, slideToFreq: 430 });
    // Tiny harmonizing chime
    playCelesta(987.77, 0.9, 0.9, 0.055, 'sfx');
  }

  // ------------------------------------------------------------------------
  // 5. Hogwarts Express Train SFX (9Ptcd5O1i7E stylized: steam chug + horn)
  // ------------------------------------------------------------------------
  function playTrain() {
    unlock();
    if (isMuted) return;
    // Warm stylized steam chug rhythm
    [0.1, 0.48, 0.86, 1.24, 1.62, 2.0, 2.4, 2.8].forEach((offset, idx) => {
      const vol = idx < 4 ? 0.075 : 0.05;
      playFilteredNoise({ startOffset: offset, duration: 0.22, gain: vol, filterType: 'bandpass', freq: 420, freqEnd: 260, q: 1.5, attack: 0.03 });
    });

    // Warm distant brass train horn fifths (D4 + A4, then second whistle)
    playTone(293.66, { type: 'sawtooth', startOffset: 0.35, duration: 0.85, gain: 0.065, attack: 0.12, filterFreq: 760 });
    playTone(440.00, { type: 'triangle', startOffset: 0.35, duration: 0.85, gain: 0.075, attack: 0.12, filterFreq: 950 });

    playTone(293.66, { type: 'sawtooth', startOffset: 1.45, duration: 1.2, gain: 0.06, attack: 0.14, filterFreq: 720, slideToFreq: 277.18 });
    playTone(440.00, { type: 'triangle', startOffset: 1.45, duration: 1.2, gain: 0.07, attack: 0.14, filterFreq: 900, slideToFreq: 415.30 });
  }

  // ------------------------------------------------------------------------
  // 6. Envelope / Letter Arrival, Open, Fold & Stamp (-9lky-djA7w + harmony)
  // ------------------------------------------------------------------------
  function playLetterOpen() {
    unlock();
    if (isMuted) return;
    // Soft stylized paper unfold + harmonizing E-minor celesta chord
    playFilteredNoise({ startOffset: 0, duration: 0.28, gain: 0.075, filterType: 'bandpass', freq: 1700, freqEnd: 950, q: 1.1, attack: 0.03 });
    playCelesta(493.88, 0.04, 1.0, 0.09, 'sfx');
    playCelesta(659.25, 0.16, 1.1, 0.10, 'sfx');
    playCelesta(783.99, 0.30, 1.25, 0.105, 'sfx');
  }

  function playLetterClose() {
    unlock();
    if (isMuted) return;
    playFilteredNoise({ startOffset: 0, duration: 0.22, gain: 0.06, filterType: 'bandpass', freq: 1300, freqEnd: 700, q: 1.2, attack: 0.02 });
    playCelesta(659.25, 0.02, 0.65, 0.07, 'sfx');
    playCelesta(493.88, 0.14, 0.8, 0.075, 'sfx');
  }

  function playEnvelopeInsert() {
    unlock();
    if (isMuted) return;
    playFilteredNoise({ startOffset: 0, duration: 0.42, gain: 0.065, filterType: 'bandpass', freq: 1600, freqEnd: 820, q: 1.2, attack: 0.04 });
    playCelesta(587.33, 0.08, 0.8, 0.075, 'sfx');
    playCelesta(659.25, 0.24, 0.9, 0.08, 'sfx');
  }

  function playEnvelopeCloseFlap() {
    unlock();
    if (isMuted) return;
    playFilteredNoise({ startOffset: 0, duration: 0.32, gain: 0.065, filterType: 'bandpass', freq: 1200, freqEnd: 600, q: 1.3, attack: 0.03 });
    playCelesta(739.99, 0.06, 0.8, 0.075, 'sfx');
    playCelesta(880.00, 0.22, 0.95, 0.08, 'sfx');
  }

  function playWaxStamp() {
    unlock();
    if (isMuted) return;
    // Soft warm stamp thud + harmonized golden bell chord
    playTone(145, { type: 'sine', startOffset: 0, duration: 0.28, gain: 0.16, attack: 0.008, filterFreq: 480, slideToFreq: 78 });
    playCelesta(587.33, 0.05, 1.15, 0.095, 'sfx');
    playCelesta(880.00, 0.12, 1.25, 0.095, 'sfx');
  }

  function init() {
    syncMuteUI();
    if (dom.soundToggleBtn) {
      dom.soundToggleBtn.addEventListener('click', toggleMute);
    }
    // Unlock Web Audio on first user interaction
    const onFirstGesture = () => {
      unlock();
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });

    // Global gentle magical click for buttons
    document.addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (!btn || btn.disabled) return;
      if (btn.id === 'soundToggleBtn' || btn.id === 'rollBtn') return;
      playButtonClick();
    });
  }

  return {
    init,
    unlock,
    setMusicTrack,
    playButtonClick,
    playDiceRoll,
    playOwl,
    playTrain,
    playLetterOpen,
    playLetterClose,
    playEnvelopeInsert,
    playEnvelopeCloseFlap,
    playWaxStamp,
  };
})();
// ==========================================================================
// Ember Particle Canvas
// ==========================================================================
const emberSystem = (() => {
  const canvas = dom.emberCanvas;
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let ambientEmbers = [];
  let burstSparks = [];
  let rafId = null;

  function getColorRGB() {
    return getComputedStyle(document.documentElement)
      .getPropertyValue('--ember-color')
      .trim() || '247, 188, 78';
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function seedAmbient() {
    const count = width < 640 ? 18 : 30;
    ambientEmbers = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.1,
      vy: 0.16 + Math.random() * 0.34,
      drift: (Math.random() - 0.5) * 0.32,
      alpha: 0.18 + Math.random() * 0.52,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  function burst(originX, originY, count = 28) {
    if (prefersReducedMotion()) return;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 1.6 + Math.random() * 4.2;
      burstSparks.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 0.9,
        r: 1.5 + Math.random() * 2.6,
        life: 1,
        decay: 0.013 + Math.random() * 0.015,
        accent: Math.random() > 0.28,
      });
    }
  }

  function frame() {
    ctx.clearRect(0, 0, width, height);
    const rgb = getColorRGB();

    if (!prefersReducedMotion()) {
      for (const e of ambientEmbers) {
        e.y -= e.vy;
        e.phase += 0.014;
        e.x += Math.sin(e.phase) * 0.28 + e.drift;
        if (e.y < -8) { e.y = height + 8; e.x = Math.random() * width; }
        if (e.x < -8) e.x = width + 8;
        if (e.x > width + 8) e.x = -8;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${e.alpha * (0.65 + 0.35 * Math.sin(e.phase * 2))})`;
        ctx.fill();
      }

      for (let i = burstSparks.length - 1; i >= 0; i--) {
        const s = burstSparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.055;
        s.vx *= 0.985;
        s.life -= s.decay;
        if (s.life <= 0) { burstSparks.splice(i, 1); continue; }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
        ctx.fillStyle = s.accent
          ? `rgba(${rgb}, ${s.life})`
          : `rgba(255, 244, 214, ${s.life * 0.85})`;
        ctx.fill();
      }
    }
    rafId = requestAnimationFrame(frame);
  }

  function init() {
    resize();
    seedAmbient();
    window.addEventListener('resize', () => { resize(); seedAmbient(); });
    if (!rafId) rafId = requestAnimationFrame(frame);
  }

  return { init, burst };
})();

// ==========================================================================
// House Theme Application & Talking Sorting Hat Cutscene
// ==========================================================================
function applyHouseDesign(houseId, skipCloudPush = false) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  state.house = house.id;
  document.documentElement.setAttribute('data-house', house.id);
  dom.brandTitle.textContent = house.title;
  dom.brandEyebrow.textContent = house.eyebrow;
  dom.brandCrestGlyph.setAttribute('d', house.glyph);
  dom.houseBtnLabel.textContent = house.name;
  document.title = house.title;

  if (state.houseChosen) {
    try { localStorage.setItem(HOUSE_KEY, house.id); } catch {}
  }
  saveState(skipCloudPush);
  highlightCurrentHouseChoice();
}

function closeSortingHatOverlayImmediately() {
  if (dom.sortingOverlay.hidden) return;
  dom.sortingOverlay.hidden = true;
  dom.sortingOverlay.classList.remove('is-open', 'is-talking', 'is-fading-out');
  document.body.classList.remove('app-is-veiled');
  document.body.style.overflow = '';
}

function highlightCurrentHouseChoice() {
  const buttons = dom.houseGrid.querySelectorAll('[data-pick-house]');
  buttons.forEach((btn) => {
    btn.classList.toggle('is-current', btn.dataset.pickHouse === state.house);
  });
}

let sortingOpenedManually = false;

function openSortingHatOverlay(isManual = false) {
  if (isSorting) return;
  sortingOpenedManually = isManual;
  highlightCurrentHouseChoice();
  dom.sortingOverlay.classList.remove('is-talking', 'is-fading-out', 'is-open');
  dom.sortingSpeech.classList.remove('is-swapping');
  dom.sortingTitle.textContent = 'The Sorting Hat';
  dom.sortingSpeech.textContent = 'Choose the house common room you would like to sit in today. Your letters, archive, and messages will stay safe.';
  dom.sortingOverlay.hidden = false;
  document.body.classList.add('app-is-veiled');
  document.body.style.overflow = 'hidden';

  requestAnimationFrame(() => {
    dom.sortingOverlay.classList.add('is-open');
  });
}

async function setSpeechTextSlowly(text) {
  const reduced = prefersReducedMotion();
  dom.sortingSpeech.classList.add('is-swapping');
  await wait(reduced ? 180 : CUTSCENE_TIMINGS.hatLineFadeMs);
  dom.sortingSpeech.textContent = text;
  dom.sortingSpeech.classList.remove('is-swapping');
  await wait(reduced ? 480 : CUTSCENE_TIMINGS.hatLineHoldMs);
}

async function handleHouseSelection(houseId) {
  if (isSorting) return;
  const house = HOUSES[houseId];
  if (!house) return;
  isSorting = true;
  audioEngine.unlock();
  const reduced = prefersReducedMotion();

  // Step 1: Hide the 4 buttons and let the Sorting Hat step forward & speak
  dom.sortingOverlay.classList.add('is-talking');
  dom.sortingTitle.textContent = 'The Sorting Hat Speaks';

  for (const line of house.hatLines) {
    await setSpeechTextSlowly(line);
  }

  // Step 2: Fade the Sorting Hat scene out COMPLETELY BEFORE changing the UI
  dom.sortingOverlay.classList.remove('is-open');
  dom.sortingOverlay.classList.add('is-fading-out');
  await wait(reduced ? 250 : CUTSCENE_TIMINGS.hatSceneFadeOutMs);

  dom.sortingOverlay.hidden = true;
  dom.sortingOverlay.classList.remove('is-talking', 'is-fading-out');
  document.body.style.overflow = '';

  // Step 3: Quiet pause, THEN switch the house design and reveal the main app
  await wait(reduced ? 100 : CUTSCENE_TIMINGS.postHatPauseMs);
  state.houseChosen = true;
  sessionPickedHouseThisVisit = true;
  sortingOpenedManually = false;
  applyHouseDesign(houseId);
  document.body.classList.remove('app-is-veiled');
  dom.statusText.textContent = `Welcome to ${house.name}. Whenever you are ready, roll the die.`;
  isSorting = false;
  dom.rollBtn.focus({ preventScroll: true });
}

dom.houseGrid.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-pick-house]');
  if (!btn) return;
  handleHouseSelection(btn.dataset.pickHouse);
});

dom.houseBtn.addEventListener('click', () => {
  if (isAnimating) return;
  openSortingHatOverlay(true);
});

// ==========================================================================
// Theme Toggle (Light / Dark)
// ==========================================================================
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
  markLocalChange();
  scheduleCloudAutoPush();
});

// ==========================================================================
// Weighted Anti-Repeat Lesson Picker (Prioritizes Unopened in Normal Mode)
// ==========================================================================
function pickNextLesson() {
  const {
    lessonHistoryLimit,
    hardExcludeLast,
    bookHistoryLimit,
    bookCooldownPenalty,
    bookRarityBoost,
  } = ANTI_REPEAT_CONFIG;

  const hardBlocked = new Set(state.recentLessonIds.slice(0, hardExcludeLast));

  // In Normal Mode, unopened lessons get a generous preference so finishing a batch feels natural
  const unopenedRemaining = state.mode === 'normal'
    ? LESSONS.filter((l) => !state.discoveredIds.includes(l.id))
    : [];

  const candidates = LESSONS.map((lesson) => {
    if (hardBlocked.has(lesson.id)) return { lesson, weight: 0 };

    let weight = bookRarityBoost[lesson.book] ?? 1.0;

    if (state.mode === 'normal' && unopenedRemaining.length > 0) {
      if (!state.discoveredIds.includes(lesson.id)) {
        weight *= 2.4;
      } else {
        weight *= 0.28;
      }
    }

    const lessonIdx = state.recentLessonIds.indexOf(lesson.id);
    if (lessonIdx !== -1 && lessonIdx < lessonHistoryLimit) {
      const recovery = (lessonIdx + 1) / (lessonHistoryLimit + 1);
      weight *= 0.14 + recovery * 0.72;
    }

    const bookIdx = state.recentBooks.indexOf(lesson.book);
    if (bookIdx !== -1 && bookIdx < bookHistoryLimit) {
      weight *= bookCooldownPenalty[bookIdx] ?? 0.9;
    }

    return { lesson, weight: Math.max(weight, 0.04) };
  });

  const totalWeight = candidates.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * totalWeight;
  for (const item of candidates) {
    r -= item.weight;
    if (r <= 0) return item.lesson;
  }
  return candidates[candidates.length - 1].lesson;
}

function chooseBatchIndexForLesson(lesson) {
  if (state.mode === 'normal') {
    return state.batchNumber % lesson.batches.length;
  }
  // Endless Mode mixes both batches without immediately repeating the exact same lesson+batch combo
  const options = lesson.batches.map((_, idx) => idx);
  const filtered = options.filter((idx) => `${lesson.id}:${idx}` !== state.lastEndlessCombo);
  const pickFrom = filtered.length > 0 ? filtered : options;
  const chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)];
  state.lastEndlessCombo = `${lesson.id}:${chosen}`;
  return chosen;
}

function recordRoll(lesson, batchIndex, recipientName, signOff) {
  state.totalRolls += 1;
  state.recentLessonIds = [
    lesson.id,
    ...state.recentLessonIds.filter((id) => id !== lesson.id),
  ].slice(0, Math.max(ANTI_REPEAT_CONFIG.lessonHistoryLimit, 12));

  state.recentBooks = [lesson.book, ...state.recentBooks].slice(
    0,
    Math.max(ANTI_REPEAT_CONFIG.bookHistoryLimit, 6)
  );

  if (state.mode === 'normal') {
    const alreadyHad = state.discoveredIds.includes(lesson.id);
    if (!alreadyHad) {
      state.discoveredIds.push(lesson.id);
    }
    if (state.discoveredIds.length === LESSONS.length) {
      state.endlessUnlocked = true;
      if (!alreadyHad) {
        pendingCompletionCheck = true;
      }
    }
  } else {
    state.endlessHistory.unshift({
      lessonId: lesson.id,
      batchIndex,
      name: recipientName,
      signOff,
      rollNumber: state.totalRolls,
      timeLabel: formatTimeNow(),
    });
  }

  saveState();
  syncModeUI();
  updateMetaUI();
  renderArchive();
  renderEndlessList();
}

// ==========================================================================
// Single Smooth Dice Roll -> Lesson Reveal -> Owl Swoop -> Letter Cutscene
// ==========================================================================
function getDiceCenter() {
  const rect = dom.diceCube.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

async function spinDieToBookCutscene(bookNumber) {
  const target = FACE_ROTATIONS[bookNumber] || FACE_ROTATIONS[1];
  const reduced = prefersReducedMotion();

  if (reduced) {
    dom.diceCube.style.transition = 'transform 0.3s ease';
    dom.diceCube.style.transform = `rotateX(${target.x}deg) rotateY(${target.y}deg)`;
    currentSpin = { ...target };
    dom.diceCube.setAttribute('data-face', String(bookNumber));
    await wait(320);
    return;
  }

  // Single smooth deceleration turn (no second phase, no sudden extra turns/speed-up)
  const baseModX = ((currentSpin.x % 360) + 360) % 360;
  const baseModY = ((currentSpin.y % 360) + 360) % 360;
  const deltaX = ((target.x - baseModX) % 360 + 360) % 360;
  const deltaY = ((target.y - baseModY) % 360 + 360) % 360;

  currentSpin = {
    x: currentSpin.x + 360 + deltaX,
    y: currentSpin.y + 360 + deltaY,
  };

  dom.diceCube.style.transition = `transform ${CUTSCENE_TIMINGS.diceRollMs}ms cubic-bezier(0.22, 0.78, 0.28, 1)`;
  dom.diceCube.style.transform = `rotateX(${currentSpin.x}deg) rotateY(${currentSpin.y}deg)`;
  await wait(CUTSCENE_TIMINGS.diceRollMs);
  dom.diceCube.setAttribute('data-face', String(bookNumber));
}

async function showLessonRevealCutscene(chosenLesson, bookMeta) {
  const reduced = prefersReducedMotion();
  dom.revealBookText.textContent = bookMeta ? bookMeta.title : '';
  dom.revealLessonText.textContent = chosenLesson.lesson;

  dom.lessonRevealOverlay.classList.remove('is-visible', 'is-fading-out');
  dom.lessonRevealOverlay.hidden = false;
  void dom.lessonRevealOverlay.offsetWidth;
  dom.lessonRevealOverlay.classList.add('is-visible');

  await wait(reduced ? 950 : CUTSCENE_TIMINGS.revealHoldMs);

  dom.lessonRevealOverlay.classList.add('is-fading-out');
  dom.lessonRevealOverlay.classList.remove('is-visible');

  await wait(reduced ? 220 : CUTSCENE_TIMINGS.revealFadeOutMs);
  dom.lessonRevealOverlay.hidden = true;
  dom.lessonRevealOverlay.classList.remove('is-fading-out');
}

async function runDiceRollSequence() {
  if (isAnimating || isSorting) return;
  isAnimating = true;
  audioEngine.unlock();
  const reduced = prefersReducedMotion();

  dom.rollBtn.disabled = true;
  dom.rollBtnLabel.textContent = 'Rolling the Die...';
  dom.statusText.classList.add('is-excited');
  dom.statusText.textContent = 'The die tumbles slowly through the candlelight...';

  const chosenLesson = pickNextLesson();
  const bookMeta = BOOKS.find((b) => b.id === chosenLesson.book);
  const batchIndex = chooseBatchIndexForLesson(chosenLesson);
  const recipientName = pickRandomRecipientName();
  const signOff = pickRandomSignOff();

  const center = getDiceCenter();
  emberSystem.burst(center.x, center.y, 26);

  dom.diceArena.classList.remove('is-rolling');
  void dom.diceArena.offsetWidth;
  dom.diceArena.classList.add('is-rolling');
  audioEngine.playDiceRoll(state.house);

  await spinDieToBookCutscene(chosenLesson.book);
  dom.diceArena.classList.remove('is-rolling');

  const landingCenter = getDiceCenter();
  emberSystem.burst(landingCenter.x, landingCenter.y, 38);

  recordRoll(chosenLesson, batchIndex, recipientName, signOff);

  dom.statusText.textContent = `${chosenLesson.lesson}.`;
  dom.rollBtnLabel.textContent = 'Revealing Lesson...';

  await wait(reduced ? 220 : CUTSCENE_TIMINGS.afterLandPauseMs);
  await showLessonRevealCutscene(chosenLesson, bookMeta);

  dom.rollBtnLabel.textContent = 'Owl on the Way...';
  dom.statusText.textContent = `An owl is carrying a letter for ${recipientName}...`;

  dom.owlOverlay.hidden = false;
  dom.owlOverlay.classList.remove('is-flying');
  void dom.owlOverlay.offsetWidth;
  dom.owlOverlay.classList.add('is-flying');
  audioEngine.playOwl();

  await wait(reduced ? 500 : CUTSCENE_TIMINGS.owlPreLetterMs);

  openLetterModal(chosenLesson, batchIndex, dom.rollBtn, recipientName, signOff, state.totalRolls);

  await wait(reduced ? 260 : CUTSCENE_TIMINGS.owlExitTailMs);
  dom.owlOverlay.classList.remove('is-flying');
  dom.owlOverlay.hidden = true;

  dom.rollBtn.disabled = false;
  dom.rollBtnLabel.textContent = 'Roll the Dice';
  dom.statusText.classList.remove('is-excited');
  isAnimating = false;
}

dom.rollBtn.addEventListener('click', runDiceRollSequence);

// ==========================================================================
// Parchment Letter Modal
// ==========================================================================
function formatTimeNow() {
  try {
    return new Date().toLocaleTimeString('en-US', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
    }) + ' PHT';
  } catch {
    return '';
  }
}

function updatePHTStatusBanner() {
  const ctx = getPHTContext();
  if (ctx.holiday) {
    dom.phtContextLine.textContent = `${ctx.holiday.headline} • ${ctx.weekday} ${ctx.periodLabel} (PHT)`;
  } else {
    dom.phtContextLine.textContent = `${ctx.weekday} ${ctx.periodLabel} • Philippine Standard Time`;
  }
}

async function runStartupSequence() {
  // Wait for initial Supabase session/cloud restore so signed-in users on a new device
  // get their saved house before we decide whether to show the Sorting Hat once.
  await initialAuthReadyPromise;

  const ctx = getPHTContext();
  const reduced = prefersReducedMotion();

  // If today (PHT) is an official PH holiday or Valentine's Day, fade it in on load
  if (ctx.holiday) {
    dom.holidayBadgeText.textContent = `${ctx.holiday.category} • ${ctx.weekday} (PHT)`;
    dom.holidayHeadline.textContent = ctx.holiday.headline;
    dom.holidaySubtext.textContent = ctx.holiday.subtext;

    dom.holidaySplashOverlay.classList.remove('is-visible', 'is-fading-out');
    dom.holidaySplashOverlay.hidden = false;
    void dom.holidaySplashOverlay.offsetWidth;
    dom.holidaySplashOverlay.classList.add('is-visible');

    await wait(reduced ? 1200 : CUTSCENE_TIMINGS.holidayHoldMs);

    dom.holidaySplashOverlay.classList.remove('is-visible');
    dom.holidaySplashOverlay.classList.add('is-fading-out');

    await wait(reduced ? 250 : CUTSCENE_TIMINGS.holidayFadeOutMs);

    dom.holidaySplashOverlay.hidden = true;
    dom.holidaySplashOverlay.classList.remove('is-fading-out');
    await wait(reduced ? 100 : CUTSCENE_TIMINGS.postHolidayPauseMs);
  }

  // Always show the Sorting Hat on startup unless the user picked a house AND is signed in.
  // Guest/unauthenticated reloads start with the Sorting Hat every visit; signed-in visits skip it.
  if (!currentSupabaseSession || !state.houseChosen) {
    openSortingHatOverlay(false);
  } else {
    document.body.classList.remove('app-is-veiled');
  }
}

function openLetterModal(lesson, batchIndex, returnFocusTarget, chosenName, chosenSignOff, letterNumber) {
  const bookMeta = BOOKS.find((b) => b.id === lesson.book);
  const safeBatchIdx = batchIndex % lesson.batches.length;
  const baseContent = lesson.batches[safeBatchIdx];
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

  // House-matched greeting ONLY on the greeting part
  const salutation = document.createElement('p');
  salutation.className = 'letter-salutation';
  salutation.textContent = pickHouseGreeting(recipientName, state.house);
  dom.letterBody.appendChild(salutation);

  if (specialEvent) {
    // Heartfelt Valentine's, Christmas, or New Year letter paired with the rolled lesson
    for (const text of specialEvent.paragraphs) {
      const p = document.createElement('p');
      p.textContent = text;
      dom.letterBody.appendChild(p);
    }
    const tieIn = document.createElement('p');
    tieIn.textContent = adaptTimeWord(baseContent.paragraphs[0], ctx);
    dom.letterBody.appendChild(tieIn);
    dom.letterQuote.textContent = specialEvent.quote;
  } else {
    // Automatic time-of-day (PHT) opening line + lesson letter adapted for morning/afternoon/evening/night
    const timeLine = document.createElement('p');
    timeLine.textContent = ctx.dayNote ? `${ctx.timeOpening} ${ctx.dayNote}` : ctx.timeOpening;
    dom.letterBody.appendChild(timeLine);

    for (const text of baseContent.paragraphs) {
      const p = document.createElement('p');
      p.textContent = adaptTimeWord(text, ctx);
      dom.letterBody.appendChild(p);
    }
    dom.letterQuote.textContent = adaptTimeWord(baseContent.quote, ctx);
  }

  dom.letterSignoff.textContent = signOffText;

  dom.letterModal.classList.remove('is-closing');
  dom.letterModal.hidden = false;
  document.body.style.overflow = 'hidden';
  audioEngine.playLetterOpen();

  requestAnimationFrame(() => {
    dom.letterCloseBtn.focus({ preventScroll: true });
  });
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
    const target = lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal)
      ? lastFocusedBeforeModal
      : dom.rollBtn;
    target.focus({ preventScroll: true });
  };

  if (prefersReducedMotion()) {
    finishClose();
  } else {
    dom.letterModal.classList.add('is-closing');
    setTimeout(finishClose, CUTSCENE_TIMINGS.modalCloseMs);
  }
}

dom.letterCloseBtn.addEventListener('click', closeLetterModal);
dom.letterCloseX.addEventListener('click', closeLetterModal);
dom.waxSealBtn.addEventListener('click', closeLetterModal);
dom.letterModal.addEventListener('click', (event) => {
  if (event.target === dom.letterModal) closeLetterModal();
});

document.addEventListener('keydown', (event) => {
  if (dom.letterModal.hidden) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeLetterModal();
    return;
  }
  if (event.key === 'Tab') {
    const focusables = dom.letterModal.querySelectorAll(
      'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

// ==========================================================================
// Batch Completion Modal (Reset to New Batch vs Endless Mode)
// ==========================================================================
function openCompletionModal() {
  const batchDisplay = state.batchNumber + 1;
  dom.completionCopy.textContent =
    `You have opened all 22 lessons in Batch ${batchDisplay}. Choose if you want to reset with a fresh new batch of letters or enter Endless Mode.`;
  dom.hoverPreviewText.textContent = 'Hover or focus an option above to see what happens.';
  dom.completionModal.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => dom.completionResetBtn.focus({ preventScroll: true }));
}

function closeCompletionModal() {
  dom.completionModal.hidden = true;
  document.body.style.overflow = '';
  dom.rollBtn.focus({ preventScroll: true });
}

dom.completionResetBtn.addEventListener('mouseenter', () => {
  dom.hoverPreviewText.textContent = 'Archive resets to 0/22 and every lesson switches to a fresh set of letters.';
});
dom.completionResetBtn.addEventListener('focus', () => {
  dom.hoverPreviewText.textContent = 'Archive resets to 0/22 and every lesson switches to a fresh set of letters.';
});
dom.completionEndlessBtn.addEventListener('mouseenter', () => {
  dom.hoverPreviewText.textContent = 'Archive button is replaced with a running list of every message received in Endless Mode.';
});
dom.completionEndlessBtn.addEventListener('focus', () => {
  dom.hoverPreviewText.textContent = 'Archive button is replaced with a running list of every message received in Endless Mode.';
});

dom.completionResetBtn.addEventListener('click', () => {
  state.discoveredIds = [];
  state.recentLessonIds = [];
  state.recentBooks = [];
  state.batchNumber += 1;
  state.mode = 'normal';
  saveState();
  syncModeUI();
  updateMetaUI();
  renderArchive();
  closeCompletionModal();
  dom.statusText.textContent = `Fresh Batch ${state.batchNumber + 1} is ready. Archive reset to 0/22 with new letters.`;
});

dom.completionEndlessBtn.addEventListener('click', () => {
  state.endlessUnlocked = true;
  state.mode = 'endless';
  saveState();
  syncModeUI();
  updateMetaUI();
  renderEndlessList();
  closeCompletionModal();
  dom.statusText.textContent = 'Endless Mode is open. Every message you receive from here will be saved in your list.';
});

// ==========================================================================
// Mode Switching (Normal Archive <-> Endless Mode)
// ==========================================================================
function syncModeUI() {
  const isEndless = state.mode === 'endless' && state.endlessUnlocked;

  // Endless mode removes Archive button and shows Messages list + Archive Mode return button
  const onBoard = !dom.bulletinView.hidden;
  dom.archiveToggleBtn.hidden = onBoard || isEndless;
  dom.enterEndlessBtn.hidden = onBoard || isEndless || !state.endlessUnlocked;
  dom.endlessLogBtn.hidden = onBoard || !isEndless;
  dom.backToNormalBtn.hidden = onBoard || !isEndless;

  if (isEndless) {
    dom.lessonArchive.hidden = true;
    dom.archiveToggleBtn.setAttribute('aria-expanded', 'false');
    dom.modeBannerText.textContent = 'Endless Mode • Every note kept for you';
  } else {
    dom.endlessPanel.hidden = true;
    dom.endlessLogBtn.setAttribute('aria-expanded', 'false');
    dom.modeBannerText.textContent = `For quiet evenings & heavy hearts • Batch ${state.batchNumber + 1}`;
  }
}

dom.enterEndlessBtn.addEventListener('click', () => {
  if (!state.endlessUnlocked) return;
  state.mode = 'endless';
  saveState();
  syncModeUI();
  updateMetaUI();
  renderEndlessList();
  dom.statusText.textContent = 'Switched to Endless Mode. Your messages list is ready.';
});

function switchBackToNormalMode() {
  // Returning to Archive Mode automatically resets to a fresh new batch
  state.discoveredIds = [];
  state.recentLessonIds = [];
  state.recentBooks = [];
  state.batchNumber += 1;
  state.mode = 'normal';
  saveState();
  syncModeUI();
  updateMetaUI();
  renderArchive();
  dom.statusText.textContent = `Back in Archive Mode. Reset to 0/22 with a fresh Batch ${state.batchNumber + 1}.`;
}

dom.backToNormalBtn.addEventListener('click', switchBackToNormalMode);
dom.endlessToNormalLink.addEventListener('click', switchBackToNormalMode);

// ==========================================================================
// Archive Panel & Endless Messages Panel Rendering
// ==========================================================================
function updateMetaUI() {
  dom.totalRolls.textContent = String(state.totalRolls);
  dom.discoveredBadge.textContent = `${state.discoveredIds.length}/${LESSONS.length}`;
  dom.endlessCountBadge.textContent = String(state.endlessHistory.length);
  dom.archiveTitle.textContent = `Owl Post Archive (Batch ${state.batchNumber + 1})`;

  if (state.recentLessonIds.length > 0) {
    const last = LESSONS.find((l) => l.id === state.recentLessonIds[0]);
    if (last) {
      dom.lastRollMeta.textContent = `Last owl: ${last.lesson}`;
      return;
    }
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

    const head = document.createElement('div');
    head.className = 'film-card-head';

    const label = document.createElement('span');
    label.className = 'film-card-label';
    label.textContent = book.title;

    const count = document.createElement('span');
    count.className = 'film-card-count';
    count.textContent = `${unlockedCount}/${book.count}`;

    head.append(label, count);

    const list = document.createElement('ul');
    list.className = 'film-lesson-list';

    for (const lesson of bookLessons) {
      const li = document.createElement('li');
      const isUnlocked = state.discoveredIds.includes(lesson.id);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `film-lesson-item${isUnlocked ? ' is-unlocked' : ''}`;
      btn.disabled = !isUnlocked;

      const nameSpan = document.createElement('span');
      nameSpan.textContent = isUnlocked ? lesson.lesson : 'Unopened owl letter';

      const dot = document.createElement('span');
      dot.className = 'lesson-status-dot';
      dot.setAttribute('aria-hidden', 'true');

      btn.append(nameSpan, dot);

      if (isUnlocked) {
        const batchIdx = state.batchNumber % lesson.batches.length;
        btn.title = `Re-read ${lesson.lesson}`;
        btn.addEventListener('click', () => openLetterModal(lesson, batchIdx, btn));
      }

      li.appendChild(btn);
      list.appendChild(li);
    }

    card.append(head, list);
    dom.archiveGrid.appendChild(card);
  }
}

function renderEndlessList() {
  dom.endlessList.innerHTML = '';

  if (state.endlessHistory.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'endless-empty';
    empty.textContent = 'No Endless Mode messages yet. Roll the die to receive your first one.';
    dom.endlessList.appendChild(empty);
    return;
  }

  for (const entry of state.endlessHistory) {
    const lesson = LESSONS.find((l) => l.id === entry.lessonId);
    if (!lesson) continue;

    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'endless-item-btn';

    const main = document.createElement('div');
    main.className = 'endless-item-main';

    const title = document.createElement('span');
    title.className = 'endless-item-lesson';
    title.textContent = lesson.lesson;

    const meta = document.createElement('span');
    meta.className = 'endless-item-meta';
    meta.textContent = `For ${entry.name} • Letter #${entry.rollNumber}${entry.timeLabel ? ` • ${entry.timeLabel}` : ''}`;

    main.append(title, meta);

    const tag = document.createElement('span');
    tag.className = 'endless-item-tag';
    tag.textContent = `Note ${entry.batchIndex + 1}`;

    btn.append(main, tag);
    btn.addEventListener('click', () => {
      openLetterModal(lesson, entry.batchIndex, btn, entry.name, entry.signOff, entry.rollNumber);
    });

    li.appendChild(btn);
    dom.endlessList.appendChild(li);
  }
}

dom.archiveToggleBtn.addEventListener('click', () => {
  const willOpen = dom.lessonArchive.hidden;
  dom.lessonArchive.hidden = !willOpen;
  dom.archiveToggleBtn.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) dom.lessonArchive.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
});

dom.archiveCloseBtn.addEventListener('click', () => {
  dom.lessonArchive.hidden = true;
  dom.archiveToggleBtn.setAttribute('aria-expanded', 'false');
});

dom.endlessLogBtn.addEventListener('click', () => {
  const willOpen = dom.endlessPanel.hidden;
  dom.endlessPanel.hidden = !willOpen;
  dom.endlessLogBtn.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) dom.endlessPanel.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
});

dom.endlessCloseBtn.addEventListener('click', () => {
  dom.endlessPanel.hidden = true;
  dom.endlessLogBtn.setAttribute('aria-expanded', 'false');
});

dom.resetHistoryBtn.addEventListener('click', () => {
  state.discoveredIds = [];
  state.recentLessonIds = [];
  state.recentBooks = [];
  state.batchNumber += 1;
  saveState();
  syncModeUI();
  updateMetaUI();
  renderArchive();
  dom.statusText.textContent = `Archive reset to 0/22. Switched to Batch ${state.batchNumber + 1} letters.`;
});

// ==========================================================================
// Unified Same-Page Bulletin Board, Train Transition, Sync & Opt-In Gmail
// ==========================================================================
const BOARD_STORAGE_KEY = 'hogwarts-owl-boards-v1';
const SHARE_OPT_IN_KEY = 'hogwarts-owl-share-optin-v1';
const MAX_NOTES_PER_BOARD = 25;

let isTraveling = false;
let isPinningEnvelope = false;
let currentlyViewingNoteId = null;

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

let boardState = loadBoardState();

function saveBoardState(skipCloudPush = false) {
  try { localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(boardState)); } catch {}
  if (!skipCloudPush) {
    markLocalChange();
    scheduleCloudAutoPush();
  }
}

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

  dom.boardNavBadge.textContent = `${count}/${MAX_NOTES_PER_BOARD}`;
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

// Smooth Same-Page Hogwarts Express Train Transition (No Page Reload)
async function switchViewWithTrain(targetView) {
  if (isAnimating || isSorting || isPinningEnvelope || isTraveling) return;
  const goingToBoard = targetView === 'board';
  if (goingToBoard && !dom.bulletinView.hidden) return;
  if (!goingToBoard && !dom.diceView.hidden) return;

  isTraveling = true;
  const reduced = prefersReducedMotion();

  dom.trainCaption.textContent = goingToBoard
    ? 'All aboard the Hogwarts Express to your Bulletin Board...'
    : 'All aboard the Hogwarts Express back to the Owl Post...';

  dom.trainOverlay.classList.remove('is-visible', 'is-passing');
  dom.trainOverlay.hidden = false;
  void dom.trainOverlay.offsetWidth;
  dom.trainOverlay.classList.add('is-visible', 'is-passing');
  audioEngine.playTrain();

  // Swap views seamlessly behind the passing train right at mid-screen
  await wait(reduced ? 150 : CUTSCENE_TIMINGS.trainSwapMs);

  dom.diceView.hidden = goingToBoard;
  dom.bulletinView.hidden = !goingToBoard;
  dom.boardNavLabel.textContent = goingToBoard ? 'Owl Post' : 'Board';
  audioEngine.setMusicTrack(goingToBoard ? 'board' : 'main');
  if (goingToBoard) {
    renderBulletinBoard();
  }
  syncModeUI();
  window.scrollTo({ top: 0, behavior: 'auto' });

  // Wait for the train to glide smoothly off the right edge
  await wait(reduced ? 180 : Math.max(400, CUTSCENE_TIMINGS.trainTotalMs - CUTSCENE_TIMINGS.trainSwapMs));
  dom.trainOverlay.classList.remove('is-visible');
  await wait(reduced ? 120 : 450);

  dom.trainOverlay.hidden = true;
  dom.trainOverlay.classList.remove('is-passing');
  isTraveling = false;
}

dom.boardNavBtn.addEventListener('click', () => {
  switchViewWithTrain(dom.bulletinView.hidden ? 'board' : 'dice');
});
dom.backToDiceBtn.addEventListener('click', () => switchViewWithTrain('dice'));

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
// Board Sharing via File Export / Import (.json)
// ==========================================================================
function triggerJsonDownload(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

dom.exportBoardBtn.addEventListener('click', () => {
  const board = getActiveBoard();
  const slug = (board.name || 'board').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';
  triggerJsonDownload(`${slug}-hogwarts-board.json`, {
    format: 'hogwarts-owl-board-v1',
    exportedAtPHT: formatPHTDateTime(),
    board: {
      name: board.name,
      style: board.style || 'cork',
      notes: board.notes,
    },
  });
  dom.shareFeedback.textContent = `Exported "${board.name}" (${board.notes.length} notes) as a shareable .json file.`;
});

dom.importBoardBtn.addEventListener('click', () => {
  dom.importBoardFileInput.value = '';
  dom.importBoardFileInput.click();
});

dom.importBoardFileInput.addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const incoming = parsed && parsed.board ? parsed.board : parsed;
    if (!incoming || !Array.isArray(incoming.notes)) {
      throw new Error('Invalid board file format.');
    }

    const validStyles = ['cork', 'parchment', 'linen', 'sage'];
    const cleanStyle = validStyles.includes(incoming.style) ? incoming.style : 'cork';
    const cleanNotes = incoming.notes
      .filter((n) => n && typeof n.text === 'string' && n.text.trim())
      .map((n, idx) => ({
        id: `note-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
        title: typeof n.title === 'string' && n.title.trim() ? n.title.trim().slice(0, 42) : `Note #${idx + 1}`,
        text: n.text.slice(0, 1200),
        phtLabel: typeof n.phtLabel === 'string' ? n.phtLabel : '',
        shortDate: typeof n.shortDate === 'string' ? n.shortDate : 'Shared',
        tiltDeg: typeof n.tiltDeg === 'number' ? n.tiltDeg : Number(((Math.random() - 0.5) * 7.5).toFixed(2)),
      }));

    if (cleanNotes.length === 0) {
      throw new Error('This board file contains no readable notes.');
    }

    // Split into 25-note boards if a shared file exceeds 25
    const baseName = typeof incoming.name === 'string' && incoming.name.trim()
      ? incoming.name.trim().slice(0, 26)
      : 'Shared Board';

    let createdCount = 0;
    for (let i = 0; i < cleanNotes.length; i += MAX_NOTES_PER_BOARD) {
      const chunk = cleanNotes.slice(i, i + MAX_NOTES_PER_BOARD);
      const partLabel = cleanNotes.length > MAX_NOTES_PER_BOARD ? ` (${Math.floor(i / MAX_NOTES_PER_BOARD) + 1})` : '';
      const newBoard = {
        id: `board-${Date.now()}-${createdCount}-${Math.floor(Math.random() * 1000)}`,
        name: `${baseName}${partLabel}`,
        style: cleanStyle,
        createdAt: new Date().toISOString(),
        notes: chunk,
      };
      boardState.boards.push(newBoard);
      boardState.activeBoardId = newBoard.id;
      createdCount += 1;
    }

    saveBoardState();
    renderBulletinBoard();
    dom.shareFeedback.textContent = `Imported "${baseName}" with ${cleanNotes.length} note${cleanNotes.length === 1 ? '' : 's'}.`;
  } catch (err) {
    dom.shareFeedback.textContent = err && err.message ? err.message : 'Could not import that board file.';
  }
});

// ==========================================================================
// Note Composer & Fixed Closing-Envelope Cutscene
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

  overlay.classList.remove('is-active', 'is-leaving', 'stage-insert', 'stage-flap-front', 'stage-close', 'stage-seal', 'stage-pin');
  caption.textContent = 'Sliding your note into an envelope...';
  overlay.hidden = false;
  void overlay.offsetWidth;
  overlay.classList.add('is-active');

  await wait(reduced ? 140 : 320);

  overlay.classList.add('stage-insert');
  audioEngine.playEnvelopeInsert();
  await wait(reduced ? 180 : CUTSCENE_TIMINGS.envInsertMs);

  caption.textContent = 'Folding the envelope shut...';
  overlay.classList.add('stage-flap-front');
  void overlay.offsetWidth;
  overlay.classList.add('stage-close');
  audioEngine.playEnvelopeCloseFlap();
  await wait(reduced ? 180 : CUTSCENE_TIMINGS.envCloseFlapMs);

  caption.textContent = 'Stamping the seal...';
  overlay.classList.add('stage-seal');
  audioEngine.playWaxStamp();
  emberSystem.burst(window.innerWidth / 2, window.innerHeight / 2, 24);
  await wait(reduced ? 180 : CUTSCENE_TIMINGS.envSealStampMs);

  await wait(reduced ? 140 : CUTSCENE_TIMINGS.envHoldMs);

  caption.textContent = 'Pinning it to your bulletin board...';
  overlay.classList.add('stage-pin');
  await wait(reduced ? 180 : CUTSCENE_TIMINGS.envPinMs);

  overlay.classList.add('is-leaving');
  await wait(reduced ? 140 : 650);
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

  // Automatically send updated board transcript to Gmail ONLY if she has enabled sharing
  if (loadShareOptIn()) {
    await sendAutomaticShareEmail('transcript', `New board note pinned: ${title || 'Untitled Note'}`);
  }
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
  audioEngine.playLetterOpen();
  requestAnimationFrame(() => dom.boardNoteCloseBtn.focus({ preventScroll: true }));
}

function closeBoardNoteModal() {
  if (!dom.boardNoteModal.hidden) {
    audioEngine.playLetterClose();
  }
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

// ==========================================================================
// Opt-In Automatic Gmail Notices & Transcripts (kermitforggy@gmail.com)
// Strictly off by default; sends automatically ONLY when she enables toggle.
// ==========================================================================
const VISIT_NOTIFIED_SESSION_KEY = 'hogwarts-owl-visit-sent-session';

function loadShareOptIn() {
  try { return localStorage.getItem(SHARE_OPT_IN_KEY) === 'true'; } catch { return false; }
}

function buildBoardTranscriptText() {
  const board = getActiveBoard();
  const house = HOUSES[state.house] || HOUSES.gryffindor;
  const lines = [
    `Hogwarts Bulletin Board Transcript`,
    `Account: ${accountState.email || 'Local Guest'}`,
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

async function sendAutomaticShareEmail(kind, customDetail = '') {
  if (!loadShareOptIn()) return false;

  const house = HOUSES[state.house] || HOUSES.gryffindor;
  const board = getActiveBoard();
  const ctx = getPHTContext();
  const isTranscript = kind === 'transcript';
  const subject = isTranscript
    ? `Bulletin Board Transcript: ${board.name} (${formatPHTDateTime()})`
    : `Owl Post Check-In (${formatPHTDateTime()})`;

  const messageBody = isTranscript
    ? `${customDetail ? `${customDetail}\n\n` : ''}${buildBoardTranscriptText()}`
    : [
        `Visit Notice from The Hogwarts Owl Post`,
        `Account: ${accountState.email || 'Carla Nicole'}`,
        `Time (PHT): ${formatPHTDateTime()} (${ctx.weekday} ${ctx.periodLabel})`,
        `House: ${house.name}`,
        `Active Board: ${board.name} (${board.notes.length}/${MAX_NOTES_PER_BOARD})`,
        customDetail ? `Event: ${customDetail}` : '',
      ].filter(Boolean).join('\n');

  // FormSubmit requires HTTP/HTTPS origin (e.g. GitHub Pages); if opened locally via file://, offer mailto fallback
  if (window.location.protocol === 'file:') {
    dom.shareFeedback.textContent = 'Automatic background email activates once uploaded to GitHub Pages. Tap Send Now to use your email app locally.';
    return false;
  }

  try {
    const res = await fetch(SHARE_CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        _subject: subject,
        _template: 'box',
        _captcha: 'false',
        type: isTranscript ? 'Board Transcript' : 'Website Check-In Notice',
        profile: accountState.email || 'Carla Nicole',
        message: messageBody,
      }),
    });
    if (!res.ok) throw new Error('Email service returned an error.');
    dom.shareFeedback.textContent = isTranscript
      ? `Board transcript automatically sent to the other party's Gmail.`
      : `Visit check-in sent to the other party's Gmail.`;
    return true;
  } catch {
    dom.shareFeedback.textContent = `Could not reach automatic mailer right now. You can use Copy Transcript or try again when online.`;
    return false;
  }
}

function syncShareConsentUI() {
  const optedIn = dom.shareConsentToggle.checked;
  dom.shareConsentStateText.textContent = optedIn ? 'Auto-send ON' : 'Keep private';
  dom.shareActionsRow.hidden = !optedIn;
}

dom.shareConsentToggle.checked = loadShareOptIn();
syncShareConsentUI();

dom.shareConsentToggle.addEventListener('change', async () => {
  const optedIn = dom.shareConsentToggle.checked;
  try { localStorage.setItem(SHARE_OPT_IN_KEY, String(optedIn)); } catch {}
  syncShareConsentUI();
  markLocalChange();
  scheduleCloudAutoPush();

  if (optedIn) {
    dom.shareFeedback.textContent = `Auto-send enabled. Sending check-in notice to the other party's Gmail...`;
    await sendAutomaticShareEmail('notice', 'She enabled automatic check-ins & transcripts');
  } else {
    dom.shareFeedback.textContent = 'Auto-send turned off. Everything stays strictly private on this device.';
  }
});

dom.sendNoticeBtn.addEventListener('click', async () => {
  if (!dom.shareConsentToggle.checked) return;
  if (window.location.protocol === 'file:') {
    const subject = encodeURIComponent(`Owl Post Check-In (${formatPHTDateTime()})`);
    const body = encodeURIComponent(`Hi,\n\nI opened the Owl Post website today (${formatPHTDateTime()}).\nCurrent board: ${getActiveBoard().name}`);
    window.location.href = `mailto:${SHARE_CONFIG.targetEmail}?subject=${subject}&body=${body}`;
    return;
  }
  await sendAutomaticShareEmail('notice', 'Manual check-in from Bulletin Board');
});

dom.sendTranscriptBtn.addEventListener('click', async () => {
  if (!dom.shareConsentToggle.checked) return;
  if (window.location.protocol === 'file:') {
    const board = getActiveBoard();
    const subject = encodeURIComponent(`Bulletin Board Transcript: ${board.name}`);
    const body = encodeURIComponent(buildBoardTranscriptText());
    window.location.href = `mailto:${SHARE_CONFIG.targetEmail}?subject=${subject}&body=${body}`;
    return;
  }
  await sendAutomaticShareEmail('transcript', 'Manual board transcript share');
});

dom.copyTranscriptBtn.addEventListener('click', async () => {
  if (!dom.shareConsentToggle.checked) return;
  try {
    await navigator.clipboard.writeText(buildBoardTranscriptText());
    dom.copyTranscriptLabel.textContent = 'Copied!';
    dom.shareFeedback.textContent = 'Transcript copied to clipboard.';
    setTimeout(() => { dom.copyTranscriptLabel.textContent = 'Copy Transcript'; }, 2400);
  } catch {
    dom.shareFeedback.textContent = 'Could not copy automatically.';
  }
});

// ==========================================================================
// Supabase Auth (Magic Link / OTP + Password) & Postgres + Realtime Sync
// ==========================================================================
const SUPABASE_URL_STORAGE_KEY = 'hogwarts-owl-supabase-url-v1';
const SUPABASE_ANON_STORAGE_KEY = 'hogwarts-owl-supabase-anon-v1';
const CLIENT_INSTANCE_ID = `client-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

let supabaseClient = null;
let supabaseRealtimeChannel = null;
let currentSupabaseSession = null;
let isSyncInFlight = false;

function getSupabaseCredentials() {
  let url = (SUPABASE_CONFIG.url || '').trim();
  let anonKey = (SUPABASE_CONFIG.anonKey || '').trim();
  try {
    if (!url) url = (localStorage.getItem(SUPABASE_URL_STORAGE_KEY) || '').trim();
    if (!anonKey) anonKey = (localStorage.getItem(SUPABASE_ANON_STORAGE_KEY) || '').trim();
  } catch {}
  return { url, anonKey };
}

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
}

function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  const { url, anonKey } = getSupabaseCredentials();
  if (!url || !anonKey) return null;
  if (typeof window.supabase === 'undefined' || typeof window.supabase.createClient !== 'function') {
    return null;
  }
  supabaseClient = window.supabase.createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return supabaseClient;
}

function syncAccountHeaderUI() {
  if (accountState.signedIn && currentSupabaseSession) {
    const label = accountState.email ? accountState.email.split('@')[0] : 'Synced';
    dom.accountBtnLabel.textContent = label.slice(0, 14);
    dom.accountModePill.hidden = true;
    dom.syncStatusDot.hidden = false;
    dom.accountBtn.title = `Signed in as ${accountState.email}. ${accountState.pendingSync ? 'Changes waiting to sync.' : 'Cloud sync active.'}`;
  } else {
    dom.accountBtnLabel.textContent = 'Sign in';
    dom.accountModePill.textContent = 'Local';
    dom.accountModePill.hidden = false;
    dom.syncStatusDot.hidden = true;
    dom.accountBtn.title = 'Local-only guest mode until signed in. Sign in with email to sync across devices.';
  }
}

function syncAccountModalUI() {
  const { url, anonKey } = getSupabaseCredentials();
  dom.supabaseSetupBox.hidden = Boolean(url && anonKey);

  if (accountState.signedIn && currentSupabaseSession) {
    dom.authStatusBadge.textContent = navigator.onLine ? 'Cloud Synced' : 'Offline Cache';
    dom.accountSubtitle.textContent = 'Your letters, archive, Endless messages, house, and bulletin boards are linked to your account.';
    dom.authSignedOutView.hidden = true;
    dom.authSignedInView.hidden = false;
    dom.authProfileEmail.textContent = accountState.email || 'Signed in';
    if (!navigator.onLine) {
      dom.authSyncMeta.textContent = 'Offline: changes saved locally and will sync on reconnect';
    } else if (accountState.pendingSync) {
      dom.authSyncMeta.textContent = 'Pending local changes ready to sync...';
    } else {
      dom.authSyncMeta.textContent = accountState.lastSyncedAt
        ? `Last synced: ${accountState.lastSyncedAt}`
        : 'Realtime sync active';
    }
  } else {
    dom.authStatusBadge.textContent = 'Local Only';
    dom.accountSubtitle.textContent = 'Currently saving locally on this browser only. Sign in with email (Magic Link / OTP or password) to sync your progress across devices.';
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
    shareOptIn: loadShareOptIn(),
    appState: state,
    boardState,
  };
}

function mergeArrayUnique(a = [], b = []) {
  return Array.from(new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]));
}

function mergeSnapshots(localSnap, cloudSnap) {
  const localTime = Date.parse(localSnap.updatedAt || 0) || 0;
  const cloudTime = Date.parse(cloudSnap.updatedAt || 0) || 0;
  const cloudIsNewer = cloudTime >= localTime;
  const primary = cloudIsNewer ? cloudSnap : localSnap;
  const secondary = cloudIsNewer ? localSnap : cloudSnap;

  const pApp = primary.appState || {};
  const sApp = secondary.appState || {};

  // Merge discoveredIds safely if both devices are on the same batchNumber
  const sameBatch = (pApp.batchNumber || 0) === (sApp.batchNumber || 0);
  const mergedDiscovered = sameBatch
    ? mergeArrayUnique(pApp.discoveredIds, sApp.discoveredIds)
    : (pApp.discoveredIds || []);

  // Merge Endless history keeping unique roll entries
  const endlessMap = new Map();
  [...(pApp.endlessHistory || []), ...(sApp.endlessHistory || [])].forEach((item) => {
    if (!item || !item.lessonId) return;
    const key = `${item.rollNumber || ''}:${item.lessonId}:${item.timeLabel || ''}`;
    if (!endlessMap.has(key)) endlessMap.set(key, item);
  });

  // Merge bulletin boards by id, preserving notes from both devices when created offline
  const boardMap = new Map();
  const ingestBoards = (boards) => {
    if (!Array.isArray(boards)) return;
    boards.forEach((b) => {
      if (!b || !b.id) return;
      if (!boardMap.has(b.id)) {
        boardMap.set(b.id, { ...b, notes: Array.isArray(b.notes) ? [...b.notes] : [] });
        return;
      }
      const existing = boardMap.get(b.id);
      const noteMap = new Map();
      [...existing.notes, ...(Array.isArray(b.notes) ? b.notes : [])].forEach((n) => {
        if (n && n.id && !noteMap.has(n.id)) noteMap.set(n.id, n);
      });
      existing.notes = Array.from(noteMap.values()).slice(0, MAX_NOTES_PER_BOARD);
    });
  };
  ingestBoards(primary.boardState && primary.boardState.boards);
  ingestBoards(secondary.boardState && secondary.boardState.boards);

  const mergedBoards = Array.from(boardMap.values());
  const activeId = primary.boardState && primary.boardState.activeBoardId;

  return {
    version: 'hogwarts-owl-sync-v3',
    clientId: CLIENT_INSTANCE_ID,
    updatedAt: new Date(Math.max(localTime, cloudTime, Date.now())).toISOString(),
    theme: primary.theme || 'dark',
    house: primary.house || 'gryffindor',
    shareOptIn: typeof primary.shareOptIn === 'boolean' ? primary.shareOptIn : false,
    appState: {
      ...sApp,
      ...pApp,
      totalRolls: Math.max(Number(pApp.totalRolls || 0), Number(sApp.totalRolls || 0)),
      discoveredIds: mergedDiscovered,
      endlessUnlocked: Boolean(pApp.endlessUnlocked || sApp.endlessUnlocked),
      endlessHistory: Array.from(endlessMap.values()).slice(0, 200),
      houseChosen: Boolean(pApp.houseChosen || sApp.houseChosen),
    },
    boardState: {
      activeBoardId: mergedBoards.some((b) => b.id === activeId)
        ? activeId
        : (mergedBoards[0] ? mergedBoards[0].id : ''),
      boards: mergedBoards,
    },
  };
}

function applyFullSyncSnapshot(snapshot) {
  if (!snapshot || !snapshot.appState || !snapshot.boardState) {
    throw new Error('Invalid cloud save format.');
  }
  const previousHouseChosen = state.houseChosen;
  state = { ...loadState(), ...snapshot.appState };
  if (snapshot.house && HOUSES[snapshot.house]) {
    state.house = snapshot.house;
  }
  // Remember the user's synced house choice across devices without re-prompting
  state.houseChosen = Boolean(
    snapshot.appState.houseChosen ||
    (snapshot.house && HOUSES[snapshot.house]) ||
    previousHouseChosen
  );
  saveState(true);

  if (Array.isArray(snapshot.boardState.boards) && snapshot.boardState.boards.length > 0) {
    boardState = snapshot.boardState;
    saveBoardState(true);
  }

  if (snapshot.theme === 'light' || snapshot.theme === 'dark') {
    document.documentElement.setAttribute('data-theme', snapshot.theme);
    try { localStorage.setItem(THEME_KEY, snapshot.theme); } catch {}
  }

  if (typeof snapshot.shareOptIn === 'boolean') {
    try { localStorage.setItem(SHARE_OPT_IN_KEY, String(snapshot.shareOptIn)); } catch {}
    dom.shareConsentToggle.checked = snapshot.shareOptIn;
    syncShareConsentUI();
  }

  if (snapshot.updatedAt) {
    accountState.lastLocalChangeAt = snapshot.updatedAt;
    saveAccountState();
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

  if (state.houseChosen && !dom.sortingOverlay.hidden && !isSorting) {
    closeSortingHatOverlayImmediately();
    const h = HOUSES[state.house] || HOUSES.gryffindor;
    dom.statusText.textContent = `Welcome back to ${h.name}. Whenever you are ready, roll the die.`;
  }
}

async function pushSnapshotToSupabase(client, userId, snapshot) {
  const { error } = await client
    .from(SUPABASE_CONFIG.table)
    .upsert(
      {
        user_id: userId,
        snapshot,
        updated_at: snapshot.updatedAt || new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  if (error) throw error;
}

async function syncWithSupabase(mode = 'smart', silent = false) {
  const client = getSupabaseClient();
  if (!client || !currentSupabaseSession || !currentSupabaseSession.user) {
    return false;
  }

  if (!navigator.onLine) {
    accountState.pendingSync = true;
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    if (!silent) dom.syncFeedback.textContent = 'You appear offline. Changes are cached locally and will sync on reconnect.';
    return false;
  }

  if (isSyncInFlight) return false;
  isSyncInFlight = true;

  try {
    if (!silent) dom.syncFeedback.textContent = 'Syncing with Supabase...';
    const userId = currentSupabaseSession.user.id;
    const pickedHouseThisVisit = sessionPickedHouseThisVisit ? state.house : null;
    const localSnap = gatherFullSyncSnapshot();

    if (mode === 'push') {
      await pushSnapshotToSupabase(client, userId, localSnap);
      sessionPickedHouseThisVisit = false;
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
      const cloudSnap = data.snapshot;
      const localEmpty = state.totalRolls === 0 && boardState.boards.every((b) => b.notes.length === 0);
      const cloudTime = Date.parse(cloudSnap.updatedAt || data.updated_at || 0) || 0;
      const localTime = Date.parse(accountState.lastLocalChangeAt || 0) || 0;

      if (localEmpty && !accountState.pendingSync) {
        applyFullSyncSnapshot(cloudSnap);
        if (pickedHouseThisVisit) {
          state.house = pickedHouseThisVisit;
          state.houseChosen = true;
          saveState();
          applyHouseDesign(pickedHouseThisVisit, true);
          await pushSnapshotToSupabase(client, userId, gatherFullSyncSnapshot());
        }
      } else if (accountState.pendingSync && localTime > 0 && cloudTime > 0) {
        // Reconcile offline edits from both devices cleanly
        const merged = mergeSnapshots(localSnap, cloudSnap);
        if (pickedHouseThisVisit) {
          merged.house = pickedHouseThisVisit;
          merged.houseChosen = true;
        }
        applyFullSyncSnapshot(merged);
        await pushSnapshotToSupabase(client, userId, merged);
      } else if (cloudTime > localTime) {
        applyFullSyncSnapshot(cloudSnap);
        if (pickedHouseThisVisit) {
          state.house = pickedHouseThisVisit;
          state.houseChosen = true;
          saveState();
          applyHouseDesign(pickedHouseThisVisit, true);
          await pushSnapshotToSupabase(client, userId, gatherFullSyncSnapshot());
        }
      } else {
        await pushSnapshotToSupabase(client, userId, localSnap);
      }
    } else {
      await pushSnapshotToSupabase(client, userId, localSnap);
    }
    sessionPickedHouseThisVisit = false;

    accountState.pendingSync = false;
    accountState.lastSyncedAt = formatPHTDateTime();
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    if (!silent) dom.syncFeedback.textContent = `Progress synced (${accountState.lastSyncedAt}).`;
    return true;
  } catch (err) {
    accountState.pendingSync = true;
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    if (!silent) {
      dom.syncFeedback.textContent = err && err.message ? err.message : 'Cloud sync paused. Saved locally.';
    }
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
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: SUPABASE_CONFIG.table,
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (!payload || !payload.new || !payload.new.snapshot) return;
        const incoming = payload.new.snapshot;
        // Ignore echoes sent by this exact browser tab
        if (incoming.clientId === CLIENT_INSTANCE_ID) return;
        const incomingTime = Date.parse(incoming.updatedAt || payload.new.updated_at || 0) || 0;
        const localTime = Date.parse(accountState.lastLocalChangeAt || 0) || 0;
        if (incomingTime > localTime || !accountState.pendingSync) {
          applyFullSyncSnapshot(incoming);
          accountState.lastSyncedAt = formatPHTDateTime();
          accountState.pendingSync = false;
          saveAccountState();
          syncAccountModalUI();
        }
      }
    )
    .subscribe();
}

function scheduleCloudAutoPush() {
  if (!accountState || !accountState.signedIn || !currentSupabaseSession) return;
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => { syncWithSupabase('push', true); }, 850);
}

async function applySupabaseSession(session) {
  currentSupabaseSession = session || null;
  if (session && session.user) {
    const switchingUser = accountState.userId && accountState.userId !== session.user.id;
    accountState.signedIn = true;
    accountState.userId = session.user.id;
    accountState.email = session.user.email || '';
    if (switchingUser) {
      accountState.lastLocalChangeAt = '';
      accountState.pendingSync = false;
    }
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    subscribeToProgressRealtime(session.user.id);
    await syncWithSupabase('smart', true);
  } else {
    unsubscribeRealtime();
    accountState.signedIn = false;
    accountState.userId = '';
    accountState.email = '';
    accountState.pendingSync = false;
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
  }
}

async function initSupabaseAuth() {
  const client = getSupabaseClient();
  if (!client) {
    // Keep clean local-only state if keys aren't configured yet
    currentSupabaseSession = null;
    accountState.signedIn = false;
    saveAccountState();
    syncAccountHeaderUI();
    syncAccountModalUI();
    return;
  }

  client.auth.onAuthStateChange((_event, session) => {
    applySupabaseSession(session);
  });

  try {
    const { data } = await client.auth.getSession();
    await applySupabaseSession(data ? data.session : null);
  } catch {
    syncAccountHeaderUI();
    syncAccountModalUI();
  }
}

window.addEventListener('online', () => {
  if (accountState.signedIn && currentSupabaseSession && accountState.pendingSync) {
    syncWithSupabase('smart', true);
  } else {
    syncAccountModalUI();
  }
});

window.addEventListener('offline', () => {
  syncAccountModalUI();
});

function switchAuthTab(mode) {
  const isOtp = mode === 'otp';
  dom.authTabOtp.classList.toggle('is-active', isOtp);
  dom.authTabOtp.setAttribute('aria-selected', String(isOtp));
  dom.authTabPassword.classList.toggle('is-active', !isOtp);
  dom.authTabPassword.setAttribute('aria-selected', String(!isOtp));
  dom.authOtpForm.hidden = !isOtp;
  dom.authPasswordForm.hidden = isOtp;
  dom.syncFeedback.textContent = '';
}

dom.authTabOtp.addEventListener('click', () => switchAuthTab('otp'));
dom.authTabPassword.addEventListener('click', () => switchAuthTab('password'));

function openAccountModal() {
  const { url, anonKey } = getSupabaseCredentials();
  dom.supabaseUrlInput.value = url;
  dom.supabaseAnonKeyInput.value = anonKey;
  dom.syncFeedback.textContent = '';
  syncAccountModalUI();
  dom.accountModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeAccountModal() {
  dom.accountModal.hidden = true;
  document.body.style.overflow = '';
}

dom.accountBtn.addEventListener('click', openAccountModal);
dom.accountCloseX.addEventListener('click', closeAccountModal);
dom.accountModal.addEventListener('click', (event) => {
  if (event.target === dom.accountModal) closeAccountModal();
});

dom.saveSupabaseConfigBtn.addEventListener('click', async () => {
  const url = dom.supabaseUrlInput.value.trim().replace(/\/+$/, '');
  const anonKey = dom.supabaseAnonKeyInput.value.trim();
  if (!url || !anonKey) {
    dom.syncFeedback.textContent = 'Please enter both SUPABASE_URL and SUPABASE_ANON_KEY.';
    return;
  }
  if (/service_role/i.test(anonKey)) {
    dom.syncFeedback.textContent = 'Do not use a service_role key on the client. Use only the anon / publishable key.';
    return;
  }
  try {
    localStorage.setItem(SUPABASE_URL_STORAGE_KEY, url);
    localStorage.setItem(SUPABASE_ANON_STORAGE_KEY, anonKey);
  } catch {}
  supabaseClient = null;
  await initSupabaseAuth();
  syncAccountModalUI();
  dom.syncFeedback.textContent = 'Supabase connected! You can now sign in with email above.';
});

dom.authOtpForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const client = getSupabaseClient();
  if (!client) {
    dom.supabaseSetupBox.hidden = false;
    dom.syncFeedback.textContent = 'Enter SUPABASE_URL and SUPABASE_ANON_KEY below first.';
    return;
  }
  const email = dom.authOtpEmailInput.value.trim();
  if (!email) return;

  dom.authSendOtpBtn.disabled = true;
  dom.syncFeedback.textContent = 'Sending magic link & code...';
  try {
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirectTo },
    });
    if (error) throw error;
    dom.authOtpCodeWrap.hidden = false;
    dom.syncFeedback.textContent = `Check ${email} for your magic link or 6-digit code.`;
  } catch (err) {
    dom.syncFeedback.textContent = err && err.message ? err.message : 'Could not send magic link.';
  } finally {
    dom.authSendOtpBtn.disabled = false;
  }
});

dom.authVerifyOtpBtn.addEventListener('click', async () => {
  const client = getSupabaseClient();
  if (!client) return;
  const email = dom.authOtpEmailInput.value.trim();
  const token = dom.authOtpCodeInput.value.trim();
  if (!email || !token) {
    dom.syncFeedback.textContent = 'Enter both your email and the code from your email.';
    return;
  }
  dom.authVerifyOtpBtn.disabled = true;
  dom.syncFeedback.textContent = 'Verifying code...';
  try {
    const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw error;
    if (data && data.session) {
      await applySupabaseSession(data.session);
      dom.syncFeedback.textContent = `Signed in as ${email}!`;
    }
  } catch (err) {
    dom.syncFeedback.textContent = err && err.message ? err.message : 'Invalid or expired code.';
  } finally {
    dom.authVerifyOtpBtn.disabled = false;
  }
});

dom.authPasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const client = getSupabaseClient();
  if (!client) {
    dom.supabaseSetupBox.hidden = false;
    dom.syncFeedback.textContent = 'Enter SUPABASE_URL and SUPABASE_ANON_KEY below first.';
    return;
  }
  const email = dom.authEmailInput.value.trim();
  const password = dom.authPasswordInput.value;
  if (!email || !password) return;

  dom.authSignInPasswordBtn.disabled = true;
  dom.syncFeedback.textContent = 'Signing in...';
  try {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    await applySupabaseSession(data.session);
    dom.syncFeedback.textContent = `Signed in as ${email}!`;
  } catch (err) {
    dom.syncFeedback.textContent = err && err.message ? err.message : 'Sign-in failed.';
  } finally {
    dom.authSignInPasswordBtn.disabled = false;
  }
});

dom.authSignUpPasswordBtn.addEventListener('click', async () => {
  const client = getSupabaseClient();
  if (!client) {
    dom.supabaseSetupBox.hidden = false;
    dom.syncFeedback.textContent = 'Enter SUPABASE_URL and SUPABASE_ANON_KEY below first.';
    return;
  }
  const email = dom.authEmailInput.value.trim();
  const password = dom.authPasswordInput.value;
  if (!email || password.length < 6) {
    dom.syncFeedback.textContent = 'Enter your email and a password (at least 6 characters).';
    return;
  }

  dom.authSignUpPasswordBtn.disabled = true;
  dom.syncFeedback.textContent = 'Creating account...';
  try {
    const redirectTo = window.location.origin + window.location.pathname;
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: redirectTo },
    });
    if (error) throw error;
    if (data && data.session) {
      await applySupabaseSession(data.session);
      dom.syncFeedback.textContent = `Account created & signed in as ${email}!`;
    } else {
      dom.syncFeedback.textContent = `Account created! Check ${email} to confirm your email, then sign in.`;
    }
  } catch (err) {
    dom.syncFeedback.textContent = err && err.message ? err.message : 'Could not create account.';
  } finally {
    dom.authSignUpPasswordBtn.disabled = false;
  }
});

dom.supabaseSyncNowBtn.addEventListener('click', () => syncWithSupabase('smart', false));

dom.supabaseSignOutBtn.addEventListener('click', async () => {
  const client = getSupabaseClient();
  if (client) {
    try { await client.auth.signOut(); } catch {}
  }
  await applySupabaseSession(null);
  dom.syncFeedback.textContent = 'Signed out. Switched back to local-only mode (progress stays cached on this device).';
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!dom.sortingOverlay.hidden && !isSorting && state.houseChosen && (currentSupabaseSession || sortingOpenedManually)) {
    event.preventDefault();
    sortingOpenedManually = false;
    closeSortingHatOverlayImmediately();
    return;
  }
  if (!dom.accountModal.hidden) { event.preventDefault(); closeAccountModal(); return; }
  if (!dom.noteComposerModal.hidden) { event.preventDefault(); closeNoteComposer(); return; }
  if (!dom.boardNoteModal.hidden) { event.preventDefault(); closeBoardNoteModal(); }
});

// ==========================================================================
// Initialize Single-Page App
// ==========================================================================
syncThemeUI();
applyHouseDesign(state.house, true);
syncModeUI();
syncAccountHeaderUI();
updatePHTStatusBanner();
updateMetaUI();
renderArchive();
renderEndlessList();
renderBulletinBoard();
emberSystem.init();
audioEngine.init();

const initialAuthReadyPromise = Promise.race([
  initSupabaseAuth(),
  wait(2200),
]);

// Send one automatic visit notice per session ONLY if she opted in
if (loadShareOptIn()) {
  try {
    if (!sessionStorage.getItem(VISIT_NOTIFIED_SESSION_KEY)) {
      sessionStorage.setItem(VISIT_NOTIFIED_SESSION_KEY, '1');
      sendAutomaticShareEmail('notice', 'Opened the Hogwarts Owl Post website');
    }
  } catch {}
}

runStartupSequence();
