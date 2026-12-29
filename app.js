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
  formAction: 'https://formsubmit.co/kermitforggy@gmail.com',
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
  [
    'f1-transfiguration', 1, 'Transfiguration',
    'In Transfiguration, you do not change something big in one noisy try. Look at how tired your head probably feels right now, and stop forcing yourself to act completely okay overnight.',
    'An inch of honest effort on a heavy day still counts for something real. Take your time changing seasons, because I am not rushing you out of this one.',
    'Slow change still counts as real progress.',
    'You learned in Transfiguration that even small shifts take steady focus first. If your thoughts feel scrambled today, you do not have to turn everything upside down before midnight.',
    'Let yourself settle into what is actually in front of you. I still meant every promise I made to stay patient while we both keep growing.',
    'An inch forward on a tiring day still counts.'
  ],
  [
    'f1-potions', 1, 'Potions',
    'The first rule of Potions is simple, when a cauldron starts boiling over, throwing more heat under it only makes a mess. If your feelings are spilling over tonight, step back from what is crowding your chest.',
    'Give everything a minute to cool before deciding what it means. Whenever you feel close to overthinking something between us, just ask me instead of guessing alone.',
    'Take the pot off high heat first. Clarity comes after.',
    'Even careful Potions go sideways when someone rushes a simmer. Maybe today felt like three small things stacked on top of one tired heart, and now everything feels louder than usual.',
    'Do not judge a hard evening while the steam is still up. Let things settle tonight, rest your eyes, and talk to me when you are ready.',
    'Let things settle before you decide what they mean.'
  ],
  [
    'f1-flying', 1, 'Flying',
    'Nobody looks steady on their very first Flying lesson, and wobbling above the pitch does not mean you do not belong up there. Today might have caught you off balance, so go easy on yourself.',
    'Even if you feel shaky right now, you are doing better than your quiet worries are telling you. Stay low to the grass for a bit until your breathing evens out.',
    'Wobbling is normal when you are learning to stay steady.',
    'Before taking off in Flying, you always read the wind honestly instead of pretending the sky is clear. If your mood feels gusty or worn out today, stop acting fine just to keep the peace.',
    'Tell me when the weather feels rough on your end. A simple word is honestly enough, and I would rather know than have you carrying it alone.',
    'Reading the weather honestly is part of flying well.'
  ],
  [
    'f1-dada', 1, 'Defense Against the Dark Arts',
    'In Defense Against the Dark Arts, the worst shadows get heavier only when everyone keeps quiet and tries to handle them solo. You do not need to lock your door and carry every hard feeling by yourself tonight.',
    'Even one honest sentence takes half the sting out of a lonely hour. Whenever you feel quiet or distant, remember I actually want to hear what is on your mind.',
    'Saying one honest word beats carrying everything in silence.',
    'Defense Against the Dark Arts taught you that hiding behind a tough face drains you twice as fast. You have been holding a lot together lately without asking much from anyone.',
    'Put the armor down here for a little while. I meant it when I chose you for real, not just on the bright, easy days.',
    'Honesty keeps the quiet hours from feeling so heavy.'
  ],
  [
    'f1-charms', 1, 'Charms',
    'Remember how Charms always goes sideways when someone grips the wand too tight? You have been trying so hard to handle every detail right lately that even resting probably feels like homework.',
    'Loosen your shoulders tonight. A soft, gentle touch lifts far more weight than forcing yourself to smile through exhaustion.',
    'A lighter touch usually lifts more than forcing it.',
    'The best lessons in Charms are tiny everyday spells that keep a room warm without making a show of it. Small check-ins, honest replies, and simple kindness matter more than grand speeches.',
    'Thank you for sticking with us even through awkward weeks. Those quiet little efforts are honestly what keep me grateful to have you.',
    'Small everyday kindness quietly carries you through.'
  ],
  [
    'f2-herbology', 2, 'Herbology',
    'In Herbology, nothing good grows by yanking on the stem to make it hurry up. If you feel stuck or behind right now, give yourself the same patience you would offer someone you love.',
    'Growth mostly happens quietly under the soil where nobody can clap for it yet. You are still growing through everything we learned this year.',
    'Growth rarely feels quiet while you are right in the middle of it.',
    'Taking care of stubborn roots in Herbology takes warm water, sunlight, and patience without scolding the plant. Talk more kindly to yourself tonight, especially if today felt flat or draining.',
    'I am still right here cheering for you softly, whether today felt bright or took everything you had just to get through.',
    'Nothing grows stronger from being yelled at to hurry.'
  ],
  [
    'f2-dada', 2, 'Defense Against the Dark Arts',
    'Half the trouble in Defense Against the Dark Arts starts when someone swings back out of panic instead of pausing first. When misunderstandings flare up between people who care, slowing down saves both hearts.',
    'Neither of us has to win an argument or figure out the whole week in five minutes. Cool off gently, breathe, and let us meet each other calmly again.',
    'Slowing down keeps a small storm from turning bigger.',
    'In Defense Against the Dark Arts, noise and panic make tiny sparks look like house fires. If your mind is spinning scenarios right now, filter out the rumors your tired brain is making up.',
    'I did not ask for you just to pass the time, and one rough day does not change how seriously I care about us.',
    'Filter out the noise first. Clear thinking comes next.'
  ],
  [
    'f2-transfiguration', 2, 'Transfiguration',
    'Even advanced Transfiguration ends up lopsided halfway through before it turns into something clean. Having a messy day or saying something clumsily does not erase how hard you try.',
    'Give yourself credit for showing up honestly instead of grading every little mistake. Imperfect tries still hold real heart.',
    'An imperfect try still holds real value.',
    'In Transfiguration, you would never mock a friend just because their spell flickered twice before landing. So stop holding yourself to a harsher rule than anyone else around you.',
    'Be gentle with yourself tonight. We are both still learning how to love and understand each other better, and I am glad neither of us walked away.',
    'You deserve the same fairness you offer everyone else.'
  ],
  [
    'f2-dueling-club', 2, 'Dueling Club',
    'Dueling Club starts with learning a shield charm before anything else, because protecting your peace is never selfish. If today felt noisy or pushy, step back and guard your quiet.',
    'Take a real breather without feeling guilty for needing space. I will still be right here whenever you are ready to talk.',
    'Stepping back to shield your peace helps everyone involved.',
    'Anyone can trade sharp words during Dueling Club, but keeping genuine respect when tension runs high takes real care. Even on days we misread each other, I never want to hurt you just to feel right.',
    'If anything bothered you today, tell me plainly so we can fix it gently instead of letting quiet tension sit between us.',
    'Respect matters most during tense moments, not only easy ones.'
  ],
  [
    'f3-divination', 3, 'Divination',
    'In Divination, staring at tea leaves too long makes anyone see disaster in ordinary shapes. Most worst-case stories running around your head tonight are just tired guesses, not facts.',
    'Please do not suffer through imaginary endings on your own. If something feels off between us or inside your head, just reach out and check with me.',
    'Most worst-case predictions are just guesses, not facts.',
    'Divination proves how unreliable guessing in the dark really is. When someone goes quiet, my head overthinks right away too, wondering if I messed up without realizing it.',
    'Asking plainly beats sitting in the fog every single time. Tell me how your day actually felt, good or heavy, and I will listen.',
    'Asking plainly beats guessing in the fog.'
  ],
  [
    'f3-care-magical-creatures', 3, 'Care of Magical Creatures',
    'In Care of Magical Creatures, you never walk up loud and demanding, you slow your steps and earn trust gently. Treat your own tired heart with that same soft patience tonight.',
    'You do not owe anyone instant energy when you are running on fumes. Slow down and let yourself be cared for without rushing.',
    'Patience and respect always go further than pushing.',
    'Even the proudest creature in Care of Magical Creatures needs quiet space and kindness on a rough afternoon. You work hard for everyone around you, so do not forget to be kind to yourself too.',
    'Take tonight slowly. I am not going anywhere, and you never have to earn rest from me.',
    'Even steady hearts deserve a calm, gentle pace.'
  ],
  [
    'f3-dada', 3, 'Defense Against the Dark Arts',
    'Remember how chocolate right after Defense Against the Dark Arts never solved the whole winter, yet it warmed your hands enough to keep going? Do not skip the small comforts waiting right beside you tonight.',
    'Drink some water, eat something warm, and let a bad day stay small instead of letting it swallow your whole week.',
    'Small comforts still help carry you out of a cold day.',
    'When Defense Against the Dark Arts leaves you chilled down to your bones, starting with the basics is smarter than forcing giant speeches. Rest first, breathe slow, and forgive yourself for having low battery.',
    'Tomorrow gets easier when you stop punishing yourself for feeling drained tonight. Text me anytime, even just a sticker or two words.',
    'Start with the basics when your energy runs low.'
  ],
  [
    'f3-boggart-defense', 3, 'Boggart Defense (Riddikulus)',
    'A boggart looks ten feet tall only while the cupboard stays shut. Once you crack the door and name what scares you out loud to someone safe, half its weight falls apart.',
    'Whatever has been sitting heavy on your mind today, you do not have to lock it inside yourself tonight. Share a piece of it here if you want.',
    'What looks huge in the dark usually shrinks once you name it.',
    'In Boggart Defense, turning something heavy into something honest in front of friends changes the whole room. Worries echo twice as loud when you bounce them only against your own walls.',
    'Let some air into the room tonight. Even if you do not have neat words for why you feel low, I still care and want to sit beside you.',
    'Worries echo louder when you keep them locked inside.'
  ],
  [
    'f3-patronus-practice', 3, 'Patronus Practice',
    'Patronus Practice never asks for a perfect, trouble-free life, just one real memory warm enough to push back the chill. Think of one honest moment we shared when things felt easy and bright.',
    'Hold onto that small warmth tonight. Even a quiet spark is plenty to keep the dark from settling in too deep.',
    'One real memory of warmth is enough to steady the dark.',
    'Even Harry struggled with Patronus Practice on nights when exhaustion caught up first. If your spark feels faint right now, that does not mean you failed, it just means you are tired.',
    'Borrow a little warmth from knowing someone is genuinely grateful you are still here. Tomorrow will feel lighter after real sleep.',
    'A faint flicker of calm still pushes back the fog.'
  ],
  [
    'f4-moody-dada', 4, "Moody's Defense Against the Dark Arts",
    'Moody kept telling his class to stay alert, yet staying guarded all the time leaves your heart sore. Around me, you can stop bracing for betrayal and be honest about how tired you actually feel.',
    'Staying grounded means checking in with what is real today, and what is real is that I still care deeply about keeping this steady with you.',
    'Being honest about how you feel is part of staying grounded.',
    'In Moody\'s Defense Against the Dark Arts, noise makes it hard to tell friend from foe. When life gets loud, pay attention to who actually checks up gently and stays consistent when days turn gray.',
    'Actions always outtalk big promises. I am still right here showing up for you, quietly and seriously.',
    'Notice who actually stays consistent when days get hard.'
  ],
  [
    'f5-dada', 5, 'Defense Against the Dark Arts',
    'When things got heavy in fifth year Defense Against the Dark Arts, having a hidden quiet room changed everything. Let this little space be a calm corner where nobody asks you to perform.',
    'You do not have to disappear completely just to catch your breath. Step away from the noise for a bit, and know I am still waiting warmly.',
    'A quiet space helps, and you do not have to disappear to find one.',
    'Real Defense Against the Dark Arts happened when people stood together and reminded each other they were not crazy for feeling worn down. Heavy weeks feel a lot lighter when someone steady has your back.',
    'Take tonight slowly. Even if you only have half a smile left today, you never have to apologize for it here.',
    'Steady support turns heavy weeks into manageable ones.'
  ],
  [
    'f5-divination', 5, 'Divination',
    'Even in Divination, people kept misreading quiet clues and jumping straight to panic. Being misunderstood for a moment hurts, yet it does not change who you are or how much you matter.',
    'Whenever our wires cross, let us slow down and clear the air instead of assuming the worst behind each other\'s silence.',
    'Being misunderstood for a moment does not change your worth.',
    'Nobody wants their feelings tossed aside with quick assumptions like a bad Divination lesson. When you talk, I want to actually listen without getting defensive or rushing past what hurts.',
    'Even on days we miss the mark a bit, learning how to understand each other has always been worth every ounce of patience.',
    'Listening carefully clears up more than quick assumptions.'
  ],
  [
    'f5-potions', 5, 'Potions',
    'In fifth year Potions, pulling an all-nighter on empty fumes never makes the draft clearer, it just blurs every line on the page. Put tonight down and let your mind actually sleep first.',
    'Things look much less overwhelming in morning light after real rest. I will still be right here tomorrow too.',
    'Rest tonight first so you can think clearly tomorrow.',
    'Steadier Potions work comes from unhurried hands rather than running yourself empty to please everybody. You do not need to earn your rest tonight by checking off every single chore first.',
    'Take a slow breath, forgive yourself for whatever stayed undone today, and go rest gently.',
    'Calm consistency outlasts exhausting perfection.'
  ],
  [
    'f5-choir', 5, 'Choir',
    'Even the smallest note in Hogwarts Choir changes the whole warmth of the hall. You might feel quiet or overlooked today, yet your voice still matters more than you realize.',
    'Do not shrink yourself just to keep things convenient for everyone else. How you feel belongs in the song too.',
    'A soft voice still shapes the whole song.',
    'No harmony in Choir works if one voice tries to swallow every emotion just to blend in quietly. Tell me what actually sits heavy on your heart when you have the words for it.',
    'Even in soft pauses between notes, I am always glad to share the same season with you.',
    'Your own note belongs in the harmony.'
  ],
  [
    'f5-occlumency', 5, 'Occlumency',
    'Occlumency was never supposed to feel like fighting your own head in a cold dungeon. When midnight thoughts start knocking loud, you do not have to open the door to every single fear tonight.',
    'Let the loud worries wait outside until morning. Most of them look smaller once you have eaten and slept.',
    'Give your mind a quiet pause before letting thoughts take over.',
    'Learning Occlumency fails every time someone bullies themselves into trying harder while exhausted. Shut your eyes softly, put the phone down after one last gentle breath, and stop answering anxious rumors.',
    'Nothing bad is waiting for you on my end. Everything I told you still stands, calmly and honestly.',
    'Not every loud thought deserves to be answered tonight.'
  ],
  [
    'f6-potions', 6, "Potions (Slughorn's Felix Felicis & Draught of Living Death)",
    'Remember how following the messy old margin notes in Slughorn\'s Potions worked better than forcing the textbook? Pushing harder on an exhausted heart only burns you out.',
    'Try the gentler way tonight. Leave yourself room for small lucky breaks instead of expecting every hour to be uphill.',
    'A gentle method often brings better luck than forcing the outcome.',
    'Between Felix Felicis and Draught of Living Death in Slughorn\'s class, patience makes all the difference in how things turn out. Good turns take a little breathing room before they land.',
    'Wait gently with yourself through this stretch. Better days are still coming for both of us.',
    'Steady patience leaves room for good turns to land.'
  ],
  [
    'f6-apparition', 6, 'Apparition (Nonverbal Precision)',
    'The whole point of Apparition is simple, rushing half-hearted only leaves pieces of yourself behind. Move steadily enough to bring your whole heart along with you instead of sprinting through days half numb.',
    'Slow down right here if your week felt blurry. Taking care of where your heart actually is beats hurrying just to cross another finish line.',
    'Move steadily enough to bring your whole heart with you.',
    'In Apparition, knowing clearly where you want to land matters way more than jumping fast. Even when our days get busy or tired, I know clearly where I stand with you.',
    'Take one calm step at a time tonight. There is zero rush between us, only steady care.',
    'Clear direction always matters more than rushing.'
  ],
];

const LESSONS = LESSON_TEMPLATES.map(([id, book, lesson, p1a, p2a, qa, p1b, p2b, qb]) => ({
  id,
  book,
  face: book,
  lesson,
  batches: [
    { paragraphs: [p1a, p2a], quote: `“${qa}”` },
    { paragraphs: [p1b, p2b], quote: `“${qb}”` },
  ],
}));

// ==========================================================================
// Special Design Themes, Song Catalogs & Per-Theme Copy
// ==========================================================================
const DESIGN_THEME_KEY = 'hogwarts-owl-design-theme-v1';

const DESIGN_THEMES = {
  hogwarts: {
    id: 'hogwarts',
    name: 'Harry Potter',
    shortLabel: 'Harry Potter',
    hasHouses: true,
    brandTitle: null, // uses HOUSES[house].title
    brandEyebrow: null,
    postmark: 'Owl Post • Just for you',
    signOffAuthor: 'Your Hogwarts Owl',
    introCopy: 'Whenever the day feels too heavy and you have no one to talk to, roll the die. An owl will arrive with a lesson and a note meant just for you.',
    totalRollsLabel: 'Owls received:',
    statusIdle: 'The owlery is quiet and waiting for your roll.',
    statusRolling: 'The die tumbles slowly through the candlelight...',
    statusDelivery: (name) => `An owl is carrying a letter for ${name}...`,
    statusAfterClose: 'Whenever you need another word, roll again.',
    rollDeliveringLabel: 'Owl on the Way...',
    revealHint: 'Dispatching an owl from the tower…',
    sealHint: 'Tap seal to close',
    itemNoun: 'lesson',
    itemNounPlural: 'lessons',
    archiveHeading: (batch) => `Owl Post Archive (Batch ${batch})`,
    archiveSubtitle: (count) => `Discover all ${count} lessons to unlock a fresh batch or Endless Mode.`,
    unopenedLabel: 'Unopened owl letter',
    lastRollPrefix: 'Last owl',
    boardNavLabel: 'Board',
    boardNavTitle: 'Board the Hogwarts Express to your Personal Bulletin Board',
    boardEyebrow: 'Personal Bulletin Board',
    boardDefaultName: 'My Quiet Board',
    boardTabPrefix: 'Board',
    boardSwitcherLabel: 'Boards:',
    boardItemSingular: 'envelope',
    boardItemPlural: 'envelopes pinned on this board',
    boardFullTitle: 'This board is full (25/25)',
    boardFullCopy: 'Create a new bulletin board to keep pinning notes. You can still switch back and open any envelope on this board anytime.',
    newBoardBtn: 'Create New Board',
    boardEmptyText: 'This board is clear and waiting. Tap "Type a Note" to seal and pin your first message.',
    composerSubtitle: 'When you submit, your message will slide gently into an envelope, fold shut, seal, and pin to your board.',
    composerSubmit: 'Seal & Pin Envelope',
    cutsceneStep1: 'Sliding your note into an envelope...',
    cutsceneStep2: 'Folding the envelope shut...',
    cutsceneStep3: 'Stamping the seal...',
    cutsceneStep4: 'Pinning it to your bulletin board...',
    transitionToBoard: 'All aboard the Hogwarts Express to your Bulletin Board...',
    transitionToDice: 'All aboard the Hogwarts Express back to the Owl Post...',
    footerText: 'Always remember: courage is not always loud. Sometimes it is just staying until tomorrow.',
    styleLabels: { cork: 'Classic Cork', parchment: 'Warm Parchment', linen: 'Night Linen', sage: 'Quiet Sage' },
    greetings: null, // uses HOUSES[house].greetings
    faces: [
      { numeral: 'I', caption: 'Stone' },
      { numeral: 'II', caption: 'Chamber' },
      { numeral: 'III', caption: 'Azkaban' },
      { numeral: 'IV', caption: 'Goblet' },
      { numeral: 'V', caption: 'Phoenix' },
      { numeral: 'VI', caption: 'Prince' },
    ],
  },
  'who-knows': {
    id: 'who-knows',
    name: 'Who Knows',
    shortLabel: 'Who Knows',
    hasHouses: false,
    brandTitle: 'Who Knows • Night Notes',
    brandEyebrow: 'Who Knows • Red Portrait Edition',
    postmark: 'Folded Note • Just for you',
    signOffAuthor: 'Still right here',
    introCopy: 'When your thoughts run loud in the quiet, roll the die. A folded paper note built around a midnight track will open just for you.',
    totalRollsLabel: 'Notes opened:',
    statusIdle: 'Red light resting. Roll whenever you want a note.',
    statusRolling: 'The die rolls across the table in deep shadow...',
    statusDelivery: (name) => `Unfolding a crumpled note for ${name}...`,
    statusAfterClose: 'Keep the paper close, or roll again anytime.',
    rollDeliveringLabel: 'Unfolding Paper...',
    revealHint: 'Unfolding a crumpled paper note…',
    sealHint: 'Tap to fold paper',
    itemNoun: 'track',
    itemNounPlural: 'tracks',
    archiveHeading: (batch) => `Tracklist Archive (Batch ${batch})`,
    archiveSubtitle: (count) => `Open all ${count} tracks to unlock a fresh batch or Endless Mode.`,
    unopenedLabel: 'Folded paper note',
    lastRollPrefix: 'Last track',
    boardNavLabel: 'Shelf',
    boardNavTitle: 'Drive down the avenue to your Notes Shelf',
    boardEyebrow: 'Personal Notes & Vinyl Shelf',
    boardDefaultName: 'Red Shelf',
    boardTabPrefix: 'Shelf',
    boardSwitcherLabel: 'Shelves:',
    boardItemSingular: 'crumpled note',
    boardItemPlural: 'crumpled notes resting on this shelf',
    boardFullTitle: 'This shelf is full (25/25)',
    boardFullCopy: 'Add a new shelf to keep stacking crumpled notes. Every shelf stays saved and clickable anytime.',
    newBoardBtn: 'Add New Shelf',
    boardEmptyText: 'This shelf is clear. Tap "Type a Note" to crumple a note and place it here.',
    composerSubtitle: 'When you submit, your message will fold, crumple into paper, and rest quietly on your shelf.',
    composerSubmit: 'Crumple & Place on Shelf',
    cutsceneStep1: 'Gathering your written page...',
    cutsceneStep2: 'Crumpling the paper gently...',
    cutsceneStep3: 'Tucking the creases tight...',
    cutsceneStep4: 'Setting it onto your shelf...',
    transitionToBoard: 'Cruising past the traffic lights to your Notes Shelf...',
    transitionToDice: 'Driving back under the red light to the Dice...',
    footerText: 'Even when nobody else knows what you are carrying, you do not have to carry it in the dark alone.',
    styleLabels: { cork: 'Crimson Shelf', parchment: 'White-Label Cream', linen: 'Deep Shadow', sage: 'Coke Bottle Green' },
    greetings: [
      (name) => `Hey ${name}, slow down for a second.`,
      (name) => `${name}, sit with me in the quiet.`,
      (name) => `Hi ${name}, no pretending needed here.`,
      (name) => `Hey ${name}, let the noise settle.`,
    ],
    faces: [
      { numeral: 'I', caption: 'Freudian' },
      { numeral: 'II', caption: 'Case Study' },
      { numeral: 'III', caption: 'Never Enough' },
      { numeral: 'IV', caption: 'Spergy' },
      { numeral: 'V', caption: 'Praise / Birds' },
      { numeral: 'VI', caption: 'Pilgrim' },
    ],
  },
  'slow-dance': {
    id: 'slow-dance',
    name: 'Slow Dance',
    shortLabel: 'Slow Dance',
    hasHouses: false,
    brandTitle: 'Slow Dance • Lily Garden',
    brandEyebrow: 'Slow Dance • Charm & Lilies Edition',
    postmark: 'Lily Post • Just for you',
    signOffAuthor: 'Warmly, always',
    introCopy: 'Whenever the day feels fragile or overgrown, roll the die. A butterfly will bring a lily and a gentle note meant for you.',
    totalRollsLabel: 'Lilies opened:',
    statusIdle: 'The garden is calm and waiting for your roll.',
    statusRolling: 'The olive die turns softly among warm petals...',
    statusDelivery: (name) => `A butterfly is carrying a lily to ${name}...`,
    statusAfterClose: 'Let the petals rest, or roll again whenever you need.',
    rollDeliveringLabel: 'Butterfly Approaching...',
    revealHint: 'A butterfly is bringing a lily…',
    sealHint: 'Tap center to close',
    itemNoun: 'song',
    itemNounPlural: 'songs',
    archiveHeading: (batch) => `Slow Dance Song Archive (Batch ${batch})`,
    archiveSubtitle: (count) => `Discover all ${count} songs to unlock a fresh batch or Endless Mode.`,
    unopenedLabel: 'Unopened lily note',
    lastRollPrefix: 'Last song',
    boardNavLabel: 'Garden',
    boardNavTitle: 'Follow the butterfly trail to your Lily Garden',
    boardEyebrow: 'Personal Lily Garden',
    boardDefaultName: 'Lily Garden',
    boardTabPrefix: 'Garden',
    boardSwitcherLabel: 'Gardens:',
    boardItemSingular: 'bloomed lily',
    boardItemPlural: 'lilies blooming in this garden',
    boardFullTitle: 'This garden bed is full (25/25)',
    boardFullCopy: 'Plant a new garden bed to keep growing notes. Every flower in this garden stays saved to open anytime.',
    newBoardBtn: 'Plant New Garden',
    boardEmptyText: 'This garden bed is quiet and ready. Tap "Type a Note" to bloom your first lily here.',
    composerSubtitle: 'When you submit, golden fairy dust will gather into a seed, plant softly into your garden lawn, and bloom into a pink lily.',
    composerSubmit: 'Plant Lily in Garden',
    cutsceneStep1: 'Gathering golden & pink fairy dust...',
    cutsceneStep2: 'Condensing dust into a glowing lily seed...',
    cutsceneStep3: 'Planting the seed softly in your lawn...',
    cutsceneStep4: 'Blooming into a pink lily flower...',
    transitionToBoard: 'Following a butterfly and lily trail to your Garden...',
    transitionToDice: 'Drifting back with the petals to the Dice...',
    footerText: 'Small, gentle growth still counts, even when everything around you feels rushed.',
    styleLabels: { cork: 'Moss Meadow', parchment: 'Baby Pink Bloom', linen: 'Sage Olive', sage: 'Warm Ochre Bed' },
    greetings: [
      (name) => `Hey ${name}, breathe easy.`,
      (name) => `Hi gentle ${name},`,
      (name) => `${name}, take this slowly.`,
      (name) => `Hey ${name}, stay soft with yourself today.`,
    ],
    faces: [
      { numeral: 'I', caption: 'Immunity I' },
      { numeral: 'II', caption: 'Immunity II' },
      { numeral: 'III', caption: 'Sling I' },
      { numeral: 'IV', caption: 'Sling II' },
      { numeral: 'V', caption: 'Charm' },
      { numeral: 'VI', caption: 'diary 001' },
    ],
  },
};

const WHO_KNOWS_ALBUMS = [
  { id: 'wk-freudian', title: 'Freudian (2017)' },
  { id: 'wk-case-study', title: 'Case Study 01 (2019)' },
  { id: 'wk-never-enough', title: 'Never Enough (2023)' },
  { id: 'wk-spergy', title: 'Son of Spergy (2025)' },
  { id: 'wk-birds', title: 'Birds of Paradise (2013)' },
  { id: 'wk-praise', title: 'Praise Break (2014)' },
  { id: 'wk-pilgrim', title: "Pilgrim's Paradise (2015)" },
];

const WHO_KNOWS_TEMPLATES = [
  // Freudian (face 1)
  [
    'wk-get-you', 1, 'wk-freudian', 'Get You (feat. Kali Uchis)',
    'Get You sounds like midnight with zero pretending, when somebody actually slows down enough to look right at you and still want everything real underneath.',
    'Whenever you start thinking you have to clean up your mood before texting me, stop. Just show up tired or quiet, because I still want to be right here.',
    'Being truly seen without armor is worth protecting.',
    'Sometimes Get You feels unreal until you remember how rare steady care actually is. Through all the quiet weeks and long talks, I am still genuinely grateful I got to know you this close.',
    'You never have to dim yourself or act unbothered around me. Come as you are tonight, honestly.',
    'Real closeness does not ask you to shrink who you are.'
  ],
  [
    'wk-best-part', 1, 'wk-freudian', 'Best Part (feat. H.E.R.)',
    'Best Part is about how simple evenings turn out to be the ones you hold onto longest, no big speeches needed, just warmth sitting beside you while the room stays quiet.',
    'Even on days where nothing big happened and you just feel worn out, hearing from you still feels like the softest part of my night.',
    'Ordinary quiet moments with the right person are enough.',
    'What I like about Best Part is that nothing has to be dramatic to count as real. You do not need endless energy or a bright mood for me to appreciate your company.',
    'Rest your eyes tonight and stop worrying about whether you were exciting enough today. You already matter a lot to me.',
    'You do not have to earn tenderness by burning yourself out.'
  ],
  [
    'wk-hold-me-down', 1, 'wk-freudian', 'Hold Me Down',
    'Hold Me Down hits differently on nights when everything outside feels shaky and you wonder who actually means their words once the hype fades out.',
    'Consider this my steady reminder tonight, I am not walking away when things get quiet or tiring. I still care about holding this down with you for real.',
    'Loyalty shows up on tiring evenings, not just easy mornings.',
    'It takes courage to lean back and let someone hold you down when past disappointments taught you to stay guarded. Whenever your chest feels tight, let yourself lean a little here.',
    'You do not have to hold up the whole world without a pause. I am staying right in your corner.',
    'Letting someone steady hold space for you is allowed.'
  ],
  [
    'wk-loose', 1, 'wk-freudian', 'Loose',
    'Listening to Loose makes it obvious how heavy it gets when someone clings onto bruised pride instead of speaking plainly. Letting tense thoughts sit tight in your chest only wears you down.',
    'Loosen your grip on whatever annoyed you today before sleeping. Tomorrow deserves cleaner air than tonight\'s stress.',
    'Letting go of what hurts takes honesty before it feels clean.',
    'Loose always feels like the moment right after you admit something was bothering you instead of pretending you did not feel it. Talk to me whenever something small starts rubbing wrong.',
    'I would much rather hear one honest worry early than watch you pull back silently all week.',
    'You can release heavy expectations without losing your heart.'
  ],
  [
    'wk-we-find-love', 1, 'wk-freudian', 'We Find Love',
    'We Find Love carries that bittersweet truth, caring about somebody real still comes with clumsy days and misunderstandings you have to walk through together.',
    'We had our own rough stretches figuring each other out too, yet look how neither of us willingly let go. That quiet staying still means everything.',
    'Learning how to stay gentle takes patience after misunderstandings.',
    'Half the weight in We Find Love comes from learning not to run away the second something takes work. You stuck around and tried even when communicating felt hard for both of us.',
    'Even after weird or tiring days, my care for you stays steady and honest.',
    'Even after storms, sincere care finds its footing again.'
  ],
  [
    'wk-blessed', 1, 'wk-freudian', 'Blessed',
    'Blessed strips everything down to warm keys and a tired heart looking back on how far it made it without falling apart completely. Give yourself credit for making it through another week.',
    'Even if today felt messy or quiet, I am genuinely thankful we crossed paths and kept choosing patience with each other.',
    'Quiet gratitude keeps you grounded when everything feels loud.',
    'Putting on Blessed at night makes small good things stand out louder than the noise. Your patience, your honest voice, and even your stubborn little moments still mean the world to me.',
    'Pause for a minute before sleeping and let yourself feel proud for simply staying steady.',
    'Surviving hard stretches still leaves room to feel thankful.'
  ],
  [
    'wk-transform', 1, 'wk-freudian', 'Transform (feat. Charlotte Day Wilson)',
    'Transform takes its slow time shifting from bare honesty into something wider, and changing how you carry pain works the exact same way. Nothing healthy heals all at once.',
    'Notice how much softer and clearer we have both grown since the start. Even slow changes are worth trusting.',
    'Growing into who you are meant to be happens slowly.',
    'Whenever Transform plays, it sounds like turning heavy lessons into steadier mornings. Outgrowing old habits that kept you anxious does not mean losing your soft heart.',
    'Take tonight slowly while you figure out your next step. I am still right here beside you.',
    'Changing for the healthier does not erase what matters.'
  ],
  // Case Study 01 (face 2)
  [
    'wk-entropy', 2, 'wk-case-study', 'Entropy',
    'Entropy opens with the idea that everything naturally scatters into noise unless something steady keeps pulling it back together. On scattered days, do not blame yourself for feeling all over the place.',
    'Come sit in the quiet here for five minutes until your head slows down. One honest anchor makes the noise bearable.',
    'Even when life feels scattered, one honest anchor steadies it.',
    'When your chest feels like Entropy, twenty half-finished thoughts bouncing at once, stop fighting every worry simultaneously. Pick sleep and a warm drink first, and leave the rest for daylight.',
    'Nothing between us is drifting away. Take a slow breath tonight.',
    'Chaos slows down once you stop fighting every feeling at once.'
  ],
  [
    'wk-love-again', 2, 'wk-case-study', 'Love Again (with Brandy)',
    'Love Again sounds like two cautious hearts testing if softness is actually safe this time. Maybe you kept quiet lately because trusting fully still feels like a risk.',
    'I will keep matching my words with real consistency so you never have to stay guessing whether I meant what I told you.',
    'Trust returns gently when actions keep matching words.',
    'There is nothing weak about wanting certainty before letting your walls drop, just like the hush inside Love Again. Take your time opening up whenever you feel guarded.',
    'Even if you only share a small piece tonight, I will treat it gently.',
    'Opening your heart carefully is wisdom, not weakness.'
  ],
  [
    'wk-complexities', 2, 'wk-case-study', 'Complexities',
    'Complexities admits out loud what most songs try to smooth over, feelings are rarely black and white, and loving people well takes room for tangled moods.',
    'If you cannot neatly explain why today feels off, that is completely fine. You never have to simplify yourself just to make me comfortable.',
    'You are allowed to have layered feelings that need time.',
    'Some nights fit right inside Complexities, quiet, tired, mixed up, and honestly human. Do not rush to slap a neat label on your chest before sitting with it gently.',
    'Just tell me if you need distraction, company, or quiet tonight.',
    'Not everything in the heart fits inside a quick answer.'
  ],
  // Never Enough (face 3)
  [
    'wk-ocho-rios', 3, 'wk-never-enough', 'Ocho Rios',
    'Ocho Rios feels like warm air hitting your face after weeks locked indoors with your own worries. Even when responsibilities keep piling up, you are allowed to set your load down tonight.',
    'Rest is not something you only deserve once every task hits zero. Breathe out slowly and let yourself off the hook for a few hours.',
    'Rest is allowed even before every problem is solved.',
    'Every note in Ocho Rios asks why people keep punishing themselves instead of tasting a calm evening right in front of them. Step away from noisy screens and draining expectations for a bit.',
    'I hope tonight gives you even a small pocket of real quiet. You earned every minute of it.',
    'Step out of the noise for a breath, you earned the calm.'
  ],
  [
    'wk-valentina', 3, 'wk-never-enough', 'Valentina',
    'Valentina is straight to the point, no cryptic riddles, just wanting to be close to someone you genuinely adore. That kind of plain honesty saves so much late-night overthinking.',
    'If you ever wonder whether I still feel the same on quiet days, hear it straight, I still want you and I still mean it.',
    'Simple, direct honesty always beats wondering in silence.',
    'Listening to Valentina reminds me how clean affection feels when nobody plays hide and seek with their feelings. Tell me plainly when you miss talking or when something crossed your mind.',
    'A single honest text from you always beats twenty quiet guesses in my head.',
    'Saying what you actually feel keeps distance from growing.'
  ],
  [
    'wk-toronto-2014', 3, 'wk-never-enough', 'Toronto 2014 (feat. Mustafa)',
    'Toronto 2014 looks backward without pretending the cold days never happened, honoring every version of you that pushed through to reach tonight.',
    'Do not look down on how far you have come just because today felt tiring. You already survived plenty of seasons that scared you back then.',
    'Remembering where you came from helps you honor how far you have come.',
    'Even heavy memories soften when you hold them the way Toronto 2014 does, with mercy instead of regret. Be just as forgiving to the older version of yourself tonight.',
    'I am proud of who you are becoming, and glad I get to walk alongside this season.',
    'Old memories hurt less when you let them remind you of your strength.'
  ],
  [
    'wk-let-me-go', 3, 'wk-never-enough', 'Let Me Go',
    'Let Me Go hits hard when you have been clutching onto stress so tight that your neck and shoulders ache by dark. Tonight is allowed to belong to peace instead of people-pleasing.',
    'Drop whatever drained your patience today at the bedroom door. Protect your quiet before trying to fix everyone else\'s mood.',
    'Protecting your peace means knowing what you should not carry tonight.',
    'The guitars in Let Me Go sound like finally admitting you cannot keep carrying what keeps hurting you. Release the knot in your chest before closing your eyes.',
    'Let tomorrow sort out tomorrow. Right now, just exhale and rest easy.',
    'Release the tension in your shoulders before trying to fix tomorrow.'
  ],
  [
    'wk-buyers-remorse', 3, 'wk-never-enough', "Buyer's Remorse (feat. Omar Apollo)",
    "Buyer's Remorse lingers on that late-night habit of replaying old choices and wishing you had done ten things differently. Stop putting yourself on trial after midnight.",
    'Look back at your past steps with the same kindness you give your friends. Every mistake taught you something that brought you safely here.',
    'Looking back with kindness beats punishing yourself for past choices.',
    "When Buyer's Remorse catches your mood, it is easy to turn every old flaw into proof you are failing. You are not failing, you are just human and learning in real time.",
    'Put the replay button down tonight. I accept you fully, tired days and all.',
    'Mistakes only teach when you stop beating yourself up over them.'
  ],
  [
    'wk-superpowers', 3, 'wk-never-enough', 'Superpowers',
    'Superpowers is quiet assurance wrapped in warm brass, reminding someone steady that they already hold everything they need inside their own chest.',
    'Maybe you felt ordinary or behind today, yet watching how gently you care for people around you already shows your real strength.',
    'You already hold quieter strength than you give yourself credit for.',
    'Even on weeks you doubt yourself, Superpowers rings true, bad moods cannot cancel out your real heart. Stop measuring your worth by how productive one tired Tuesday looked.',
    'Hold your head up gently tomorrow. Someone right here already sees how rare you are.',
    'Even tired days cannot take away who you truly are.'
  ],
  [
    'wk-please-do-not-lean', 3, 'wk-never-enough', 'Please Do Not Lean (feat. BADBADNOTGOOD) (Bonus)',
    'Please Do Not Lean knows what it feels like when everyone hangs their problems on you while nobody asks if your own legs are tired. You cannot carry everyone on empty.',
    'Put your own footing first tonight without apologizing. Resting now keeps you steady for what actually matters.',
    'Take care of your own footing before carrying everyone else.',
    'Inside Please Do Not Lean, saying I need a minute is honesty, not selfishness. Protect what keeps your mind calm instead of stretching yourself thin until you snap.',
    'Whenever everyone else pulls at your time, remember you never have to perform energy around me.',
    'Healthy boundaries protect what you care about most.'
  ],
  [
    'wk-valentina-rick-ross', 3, 'wk-never-enough', 'Valentina (feat. Rick Ross) (Bonus)',
    'This fuller version of Valentina walks in unbothered and sure of itself, no scrambling for approval, just standing calmly beside what is true.',
    'Trust what is quiet and real between us instead of chasing noisy reassurance from people who barely know you.',
    'Confidence can be calm and unbothered rather than loud.',
    'Sometimes Valentina (Bonus) feels like taking a deep breath and saying I know who stayed and what I meant. Let that steady confidence warm your night.',
    'I am still right here backing my words up with time and patience.',
    'Stand firmly in what you mean and let time prove it.'
  ],
  // Son of Spergy (face 4)
  [
    'wk-rain-down', 4, 'wk-spergy', 'Rain Down (feat. Sampha)',
    'Rain Down does not beg the storm to stop mid-pour, it stands right inside it until the air finally washes clean. If tears or exhaustion want out tonight, stop choking them back.',
    'Crying or sitting completely drained after a heavy week does not make you weak. Let the rain pass gently without fighting yourself.',
    'Letting heavy rain fall without resisting helps clear the air.',
    'Sampha and Daniel on Rain Down sound like rain hitting glass while you finally exhale after holding things together all afternoon. You are safe to feel tired here.',
    'Once the heavy air clears, I will still be waiting warmly on the other side of it.',
    'Crying or resting tonight does not mean you are failing.'
  ],
  [
    'wk-have-a-baby', 4, 'wk-spergy', 'Have A Baby (With Me)',
    'Have A Baby (With Me) talks about real, long-view devotion, not passing boredom, wanting a life sturdy enough to build real tomorrows inside.',
    'Even on simple days right now, remember I never treated what we have like temporary fun. I care about building something lasting and honest with you.',
    'Building something real takes long-term patience and steady care.',
    'What stands out in Have A Baby (With Me) is the quiet seriousness behind everyday promises. Showing up gently week after week says way more than flashy moments.',
    'Take one calm evening at a time knowing my intentions toward you stay genuine.',
    'Staying serious about someone shows in small everyday consistency.'
  ],
  [
    'wk-call-on-me', 4, 'wk-spergy', 'Call On Me',
    'Call On Me cuts straight through hesitation, you do not have to wait until things feel unbearable before letting someone show up for you.',
    'Next time your mood drops unexpectedly, please do not vanish just to spare me trouble. One text is really enough, call on me anytime.',
    'You never have to wait until things break before reaching out.',
    'Every line of Call On Me sounds like a reminder meant for late nights, do not lock yourself outside when somebody genuinely wants to answer the door.',
    'Even if you only say hi or send one tired sigh, I am glad when you reach out.',
    'A single word is enough whenever you need company.'
  ],
  [
    'wk-baby-blue', 4, 'wk-spergy', 'Baby Blue (feat. Norwill Simmonds)',
    'Baby Blue sits close to home, letting tenderness and memory live right alongside strength without hiding either one. Softness belongs inside your days too.',
    'Let the warmth of everyone who genuinely loves you wrap around you tonight instead of listening only to harsh self-criticism.',
    'Softness and heritage can sit side by side without apology.',
    'Listening to Baby Blue feels like hearing someone who knows you deeply tell you to slow down and eat well. Carry that gentle comfort into tomorrow morning.',
    'You deserve softness from your own thoughts just as much as from me.',
    'Carry the warmth of those who care for you into hard days.'
  ],
  [
    'wk-root-of-all-evil', 4, 'wk-spergy', 'Root of all Evil',
    'Root of all Evil digs underneath surface distractions to ask what is actually eating at your peace. Usually one honest worry sits behind ten little irritations.',
    'Stop blaming yourself for feeling snappy or overwhelmed before naming what truly hurt or drained you today. Naming it cuts its power cleanly in half.',
    'Naming what actually troubles you takes away half its weight.',
    'Instead of spiraling through twenty tiny chores like Root of all Evil warns against, look kindly at what really tired your heart out this week.',
    'Once you spot what is actually bothering you, tell me plainly if you want a listening ear.',
    'Honest reflection cuts through distractions fast.'
  ],
  [
    'wk-who-knows', 4, 'wk-spergy', 'Who Knows',
    'Who Knows sits right inside that red-lit stillness, nobody gets a map of next year, and trying to predict every twist tonight only steals peace from right now.',
    'You do not have to hold all of next month inside your head before sleeping. I am still staying right here with you one honest day at a time.',
    'You do not have to predict the whole future tonight.',
    'The best part of Who Knows is making peace with not having every answer yet while still meaning every word you give today. Walk forward calmly even through open questions.',
    'Whenever uncertainty gets loud, remember one steady truth, I still care deeply about us.',
    'Walking forward honestly is enough even when nobody knows every turn.'
  ],
  [
    'wk-moon', 4, 'wk-spergy', 'Moon (feat. Bon Iver)',
    'Moon feels like stepping onto a quiet balcony at midnight while everyone else is asleep and the noise of the day finally drops below a whisper.',
    'Do not use late-night stillness to interrogate every mistake you ever made. Let your chest rise slowly and let the night just be quiet.',
    'Late-night stillness is for breathing, not overthinking.',
    'Bon Iver and Daniel on Moon make cold light feel oddly comforting, like realizing you are small enough that you do not have to fix the whole universe tonight.',
    'Look outside for a second, take one slow breath, and go sleep warmly.',
    'Look at the quiet sky and let your mind slow down.'
  ],
  [
    'wk-touching-god', 4, 'wk-spergy', 'Touching God (feat. Yebba & Blood Orange)',
    'Touching God glows in the small, unexpected warmth that reaches you right after a week felt cold and endless. Good moments often arrive unannounced.',
    'Stay gently open to small pockets of warmth tomorrow, a funny message, good food, a calm hour where your shoulders finally drop.',
    'Small moments of grace arrive when you least force them.',
    'Yebba\'s voice on Touching God rises out of quiet hurt without losing a trace of tenderness. Even bruised hearts still stumble right into warm mornings.',
    'Thank you for keeping your heart open to what we have been growing.',
    'Stay open to warmth even after a draining week.'
  ],
  [
    'wk-sins-of-the-father', 4, 'wk-spergy', 'Sins Of The Father (feat. Bon Iver)',
    'Sins Of The Father faces old, inherited heaviness honestly and decides the cycle does not have to own tomorrow. You are not doomed to repeat painful things you survived.',
    'Put down old habits of bracing for rejection or hiding how you feel just because past people made it unsafe.',
    'You are not required to repeat heavy patterns you outgrew.',
    'There is quiet freedom inside Sins Of The Father, forgiving yourself for protecting your heart the only way you knew how back then, while letting gentler care in now.',
    'Tomorrow starts cleaner than yesterday. Be gentle with yourself tonight.',
    'Forgiving yourself clears space for steadier tomorrows.'
  ],
  // Birds of Paradise (face 5)
  [
    'wk-medulla-oblongata', 5, 'wk-birds', 'Medulla Oblongata',
    'Medulla Oblongata keeps things raw and stripped down, straight to how fast your pulse runs when stress stays turned on all week.',
    'Give your whole body quiet rest tonight before making any heavy choices. Drop your jaw, lower your shoulders, and breathe slow.',
    'Your whole chest deserves quiet rest after long stress.',
    'When Medulla Oblongata plays, it reminds you that exhaustion whispers lies much louder than clear daylight ever does. Sleep before arguing with your own tired worries.',
    'Take slow breaths tonight. Nothing urgent needs an answer right this second.',
    'Slow breathing comes before big decisions.'
  ],
  [
    'wk-birds-of-paradise', 5, 'wk-birds', 'Birds of Paradise',
    'Birds of Paradise blooms bright color right out of early gray haze, proving cold stretches never stay permanent forever.',
    'Hold onto whatever small things still make your eyes light up even on dull days. Brighter mornings always wait past this stretch.',
    'Brighter seasons still bloom after long stretches of gray.',
    'Even on early tracks like Birds of Paradise, hope sounds simple and stubborn, keeping something warm alive until the weather turns.',
    'Keep protecting what makes your heart feel genuinely safe and alive.',
    'Hold onto what makes your heart feel alive and safe.'
  ],
  [
    'wk-scream', 5, 'wk-birds', 'Scream',
    'Scream knows what happens when somebody keeps biting their tongue all month to stay convenient, pressure builds silently behind the ribs until every little thing hurts.',
    'Stop pretending you feel completely fine when you are clearly drained. Letting honest frustration or sadness out safely here beats bottling it up alone.',
    'Bottling everything up only makes the silence heavier.',
    'Inside Scream, holding everything tidy on the outside costs too much peace on the inside. You do not have to look polished or cheerful when talking to me.',
    'Say whatever feels heavy tonight in messy words if you need to. I am listening.',
    'Letting feelings out safely is better than pretending you are fine.'
  ],
  // Praise Break (face 5)
  [
    'wk-end-of-the-road', 5, 'wk-praise', 'End of the Road',
    'End of the Road sounds like stopping by the side of a long drive and realizing how much distance you already cleared on pure grit.',
    'Do not rush straight into the next mountain tonight without pausing to recognize what you already handled this week.',
    'Reaching the end of a long stretch just means you made it through.',
    'Every note in End of the Road earns its exhale honestly. Give yourself a real evening off from worrying about what comes five steps down the line.',
    'You made it to tonight intact, and I am genuinely proud of you.',
    'Pause and acknowledge how much you endured to get here.'
  ],
  [
    'wk-violet', 5, 'wk-praise', 'Violet',
    'Violet keeps things small, unhurried, and softly lit, proof that care does not need fireworks to mean something real.',
    'Even on plain days when nobody gets dressed up and nothing flashy happens, my fondness for you stays bright and steady.',
    'Subtle beauty stays intact even on quiet, understated days.',
    'Listening to Violet feels like noticing warm color in an ordinary room you walked past all day. Do not overlook the quiet warmth already around you tonight.',
    'Thank you for every small, gentle moment you share with me.',
    'You do not need fireworks to deserve gentle affection.'
  ],
  [
    'wk-chevalier', 5, 'wk-praise', 'Chevalier',
    'Chevalier carries old-school devotion in slow chords, staying honorable and kind when nobody else is watching or keeping score.',
    'Respecting your mood, your space, and your heart matters far more to me than sounding smooth for a night.',
    'Showing up honestly matters more than grand gestures.',
    'Real care like Chevalier never begs for applause, it just keeps showing up quietly when days feel long or awkward.',
    'Whenever you need steady company without drama, I am right here.',
    'Steady respect is its own kind of devotion.'
  ],
  [
    'wk-casablanca', 5, 'wk-praise', 'Casablanca',
    'Casablanca drifts across memory like an old film playing late at night, reminding you which faces actually stayed important once the crowd thinned out.',
    'Life stays noisy plenty of days, yet how gently we learned to show up for each other stays real underneath it all.',
    'Some connections stay meaningful no matter how noisy life gets.',
    'Keep what feels sincere close to your heart instead of trading real connection for cheap distractions. I never asked for you lightly.',
    'No matter how busy days get, you still sit first on my mind.',
    'Keep what is sincere close to your chest.'
  ],
  [
    'wk-paris', 5, 'wk-praise', "We'll Always Have Paris (feat. Sean Leon)",
    "We'll Always Have Paris holds onto shared memories with zero bitterness, thankful for every honest laugh and late-night conversation already lived.",
    'Remembering the good moments we built together helps keep tough weeks in proportion. One flat afternoon never erases real closeness.',
    'Shared memories keep glowing even through tough weeks.',
    "Even when days feel rough around the edges, We'll Always Have Paris reminds you that good memories keep cheering you on underneath the gray.",
    'Here is to making plenty more calm, happy evenings ahead of us.',
    'Remember the good you already built together.'
  ],
  [
    'wk-pseudo', 5, 'wk-praise', 'Pseudo',
    'Pseudo calls out every fake act people put on just to seem unbreakable. Wearing an exhausting mask only leaves you lonelier once everyone goes home.',
    'Take off the tough performance here. Honest, quiet truth feels ten times lighter on your chest than pretending.',
    'Choosing what is real over appearances brings lasting peace.',
    'Inside Pseudo, stripping back appearances reveals what actually deserves your energy. Stop spending your best battery trying to impress people who do not know your heart.',
    'Around me, zero acting is required, ever.',
    'Truth feels calmer than any performance.'
  ],
  // Pilgrim's Paradise (face 6)
  [
    'wk-trinity-bellwoods', 6, 'wk-pilgrim', 'Trinity Bellwoods',
    'Trinity Bellwoods feels like stepping into open park grass after spending hours stuck inside fluorescent noise. You need a calm pocket of air before tonight ends.',
    'Step away from whatever keeps nagging at your attention and let five quiet minutes reset your head.',
    'A quiet afternoon pause can reset an entire week.',
    'Just like Trinity Bellwoods slows the city down for a few bars, let yourself sit still without chasing productivity for a little while.',
    'Breathe easy tonight, nobody here is rushing you.',
    'Find a calm corner today and just breathe.'
  ],
  [
    'wk-death-and-taxes', 6, 'wk-pilgrim', 'Death & Taxes',
    'Death & Taxes accepts that tough days show up on every calendar sooner or later, so the real question is who and what deserves your heart while you are here.',
    'Spend less energy agonizing over small annoyances tonight and lean toward what actually feels steady and true.',
    'Some days feel unavoidable, so spend your energy on what stays true.',
    'When everything feels heavy like Death & Taxes, simplifying down to basic kindness saves your energy cleanly. Drink water, rest well, and keep sincere people close.',
    'You never have to prove anything to keep me right here beside you.',
    'Focus on steady care rather than every passing worry.'
  ],
  [
    'wk-a-cappella', 6, 'wk-pilgrim', 'A Cappella',
    'A Cappella strips away every instrument until only one honest voice stays standing in the room. Sometimes simple truth needs zero decoration behind it.',
    'Speak plainly whenever something crosses your mind tonight. Even one short voice note or text reaches me cleanly.',
    'Stripped-back honesty needs no extra noise behind it.',
    'There is nothing hiding behind big production in A Cappella, just sincerity standing bare. Take me at my simple word tonight, I really am glad you are in my life.',
    'Say whatever sits on your chest in plain words anytime.',
    'Speak plainly, the people who care will listen.'
  ],
  [
    'wk-streetcar', 6, 'wk-pilgrim', 'Streetcar',
    'Streetcar sounds like sitting near a foggy window watching city lights drift past after a long shift, too tired to sprint, just riding steadily home.',
    'You do not have to fix the whole month tonight. Getting through today one stop at a time is more than enough.',
    'Moving through a tired evening one stop at a time is enough.',
    'Even the quiet build in Streetcar honors taking things gently when legs feel heavy. Rest against the glass and let the evening carry you safely to bed.',
    'Keep moving at your own gentle pace, I am walking right beside you.',
    'Keep going gently, you will get where you need to be.'
  ],
  [
    'wk-show-no-regret', 6, 'wk-pilgrim', 'Show No Regret',
    'Show No Regret closes the whole record wide open, deciding that loving sincerely and showing up honestly is never embarrassing, even when feelings run deep.',
    'I have zero regrets about choosing you seriously and learning patiently alongside you. Thank you for meeting me honestly right here.',
    'Loving sincerely and trying honestly is never wasted.',
    'Putting your whole heart behind what you mean like Show No Regret feels exposed sometimes, yet it is the only way anything real ever grows.',
    'Never doubt whether caring deeply with me is safe, I am not going anywhere.',
    'Give your heart room to mean what it says.'
  ],
];

const WHO_KNOWS_SONGS = WHO_KNOWS_TEMPLATES.map(([id, face, albumId, title, p1a, p2a, qa, p1b, p2b, qb]) => ({
  id,
  book: albumId,
  face,
  lesson: title,
  batches: [
    { paragraphs: [p1a, p2a], quote: `“${qa}”` },
    { paragraphs: [p1b, p2b], quote: `“${qb}”` },
  ],
}));

const SLOW_DANCE_ALBUMS = [
  { id: 'sd-immunity', title: 'Immunity (2019)' },
  { id: 'sd-sling', title: 'Sling (2021)' },
  { id: 'sd-charm', title: 'Charm (2024)' },
  { id: 'sd-diary', title: 'diary 001 (2018)' },
];

const SLOW_DANCE_TEMPLATES = [
  // Immunity (faces 1 & 2)
  [
    'sd-alewife', 1, 'sd-immunity', 'Alewife',
    'Alewife always feels like sitting beside someone quiet until the worst part of the night passes and morning light finally reaches the bedroom floor.',
    'Thank you for staying through hard months and learning alongside me instead of giving up. Simply making it to tomorrow together counts.',
    'Thankful for the people and quiet moments that kept you safe.',
    'There is gentle gratitude inside Alewife for anyone who sat beside you before life felt steady again. When a day gets dark around the edges, remember you never have to get through it by yourself.',
    'Stay until morning gently, because I am still glad to share it with you.',
    'Staying until morning is always a victory worth honoring.'
  ],
  [
    'sd-impossible', 1, 'sd-immunity', 'Impossible',
    'Impossible has that sleepy evening sway where feelings seem tangled only because you are staring at them with tired eyes. You do not have to untangle everything tonight.',
    'Give mixed moods a little warm air and sleep first. Nothing between us needs rushing when both hearts mean well.',
    'Even feelings that seem tangled right now soften with honest patience.',
    'Clairo wrote Impossible like talking softly across a quiet room before anybody gets defensive. If something felt confusing today, sit with it gently rather than spiraling.',
    'We can always talk through weird or heavy days calmly tomorrow.',
    'You do not have to solve everything before sleeping.'
  ],
  [
    'sd-closer-to-you', 1, 'sd-immunity', 'Closer to You',
    'Closer to You leans forward with zero hesitation, admitting it feels good to actually want someone near without pretending to be detached or cool.',
    'You never have to play aloof around me. Knowing you are glad to talk or sit quietly together honestly makes my whole week warmer.',
    'Wanting genuine closeness is human, not something to hide.',
    'Behind the soft bounce in Closer to You sits a simple truth, consistency always beats cool indifference. Thank you for showing up warmly in your own way.',
    'Whenever you want quiet company or conversation, I am happy to stay close.',
    'Steady presence says more than rushing ever could.'
  ],
  [
    'sd-north', 1, 'sd-immunity', 'North',
    'North captures how weird it feels when you lose your rhythm halfway through a busy week and start doubting where you are heading. One slow day never ruins your direction.',
    'Wait in the shade for a minute until your shoulders drop. You do not lose progress just by catching your breath.',
    'Losing your bearings for a day does not erase your direction.',
    'Listening to North sounds like walking through chilly morning air waiting for your head to clear. Give yourself that same patience right now instead of forcing answers.',
    'Pause until things feel steady again, and remember I am not going anywhere.',
    'Pause long enough to feel steady again before moving on.'
  ],
  [
    'sd-bags', 1, 'sd-immunity', 'Bags',
    'Bags is literally that exact stomach knot when you overread every pause, wondering whether you said something wrong or misread the room completely.',
    'Whenever your brain starts doing Bags math at night, just ask me plainly instead of agonizing in silence. I would always rather reassure you cleanly.',
    'Overthinking little signs gets easier when you ask plainly.',
    'That nervous honesty in Bags makes it easy to smile softly because we have both been there before. One clear word beats hours of wondering if somebody pulled away.',
    'Nothing bad is hiding behind my silence when life gets busy. You never have to guess where you stand with me.',
    'You never have to guess where you stand with me.'
  ],
  [
    'sd-softly', 1, 'sd-immunity', 'Softly',
    'Softly moves warm and unhurried, proof that you do not have to harden yourself just because everyday life asks too much from you.',
    'Let yourself stay gentle tonight even if today tested your patience. Being tender is still allowed around me.',
    'Tenderness is allowed even on days you feel guarded.',
    'Every note in Softly sits lightly like sunlight across petals, asking nothing noisy in return. Treat your own chest with that same gentle touch tonight.',
    'Take off whatever heavy armor you wore outside today and rest easy.',
    'Move gently with your own heart first.'
  ],
  [
    'sd-sofia', 2, 'sd-immunity', 'Sofia',
    'Sofia shines with that fearless warmth of knowing who you truly care about without letting outside noise talk you out of it.',
    'Even when days feel messy or ordinary, choosing to stay kind and real with each other never goes out of style.',
    'Care that stays true does not need anyone else to validate it.',
    'Behind Sofia\'s bright guitar sits steady honesty, caring deeply enough to stand by it out in the open. Trust what feels warm, safe, and consistent between us.',
    'You deserve straightforward care that never leaves you second guessing.',
    'Trust what feels warm, safe, and real to you.'
  ],
  [
    'sd-white-flag', 2, 'sd-immunity', 'White Flag',
    'White Flag is raising your hands softly and deciding you do not need to wrestle with every tired worry until sunrise. Surrendering exhaustion is actually relief.',
    'Stop fighting yourself for feeling worn down today. Put the shield down and get real sleep tonight.',
    'Lowering your guard to rest is strength, not surrender.',
    'Whenever White Flag plays, it reminds me that peace arrives the moment you stop trying to outrun how tired you are. Let tonight be gentle instead of productive.',
    'Tomorrow will handle tomorrow. Right now, just rest without explaining why.',
    'You do not have to keep fighting every quiet thought.'
  ],
  [
    'sd-feel-something', 2, 'sd-immunity', 'Feel Something',
    'Feel Something speaks honestly to those flat, gray afternoons where nothing hurts sharply yet your chest still feels oddly numb and heavy.',
    'Do not panic on low-battery days just because your feelings seem muffled. Warmth comes back naturally once you stop forcing a smile.',
    'Numb or tired days pass gently when you stop forcing them.',
    'Inside Feel Something, staring blankly at your ceiling happens to everybody sooner or later. Sit kindly with a flat mood until color drifts back in.',
    'Even one quiet check-in or small laugh counts for plenty today.',
    'Even a small flicker of warmth is enough for today.'
  ],
  [
    'sd-sinking', 2, 'sd-immunity', 'Sinking',
    'Sinking sits deep under water when tiredness pools heavier than usual and simple chores feel twice as far away as yesterday.',
    'When your chest starts pulling downward like Sinking, reach out before you feel underwater by yourself. My hand is right here.',
    'When your chest feels heavy, reach for one steady hand.',
    'Nothing inside Sinking demands quick pep talks or fake positivity. Sometimes a tired heart simply needs someone to stay beside it until the water settles.',
    'You do not have to sink alone tonight, text me anytime.',
    'You are not sinking alone tonight.'
  ],
  [
    'sd-i-wouldnt-ask-you', 2, 'sd-immunity', "I Wouldn't Ask You",
    "I Wouldn't Ask You closes gently with open air, honest enough to stay warm without making anyone beg for basic kindness.",
    'Real care shows up willingly, never as a chore or a favor held over your head. I chose to stay in your life because I truly wanted to.',
    'The best care shows up willingly without making you beg.',
    "There is quiet comfort inside I Wouldn't Ask You, trusting that sincere affection stays natural rather than forced. Let yourself receive kindness easily tonight.",
    'I meant every single promise I made to stay steady with you.',
    'I meant it when I chose to stay beside you.'
  ],
  // Sling (faces 3 & 4)
  [
    'sd-bambi', 3, 'sd-sling', 'Bambi',
    'Bambi opens softly with piano and horn warmth, admitting how young and unsteady everyone still feels inside even when the calendar keeps moving.',
    'Give yourself room to still be figuring life out without expecting flawless composure every day. Softness belongs inside growing up.',
    'Growing carefully means giving yourself room to still be learning.',
    'In Bambi, slowing down protects the gentle parts of your heart from noisy days outside. Protect your quiet tonight like something precious.',
    'Never apologize for taking things thoughtfully at your own pace.',
    'Softness is worth protecting in a noisy world.'
  ],
  [
    'sd-amoeba', 3, 'sd-sling', 'Amoeba',
    'Amoeba turns the mirror inward with zero cruelty, reminding you that noticing your own patterns starts with grace rather than beating yourself up.',
    'Speak to yourself tonight the exact gentle way you talk when a friend feels low. You are doing the best you can with what today gave you.',
    'Look at yourself with the same grace you show people you love.',
    'Even when Amoeba catches your mind picking at little flaws, real growth never comes from tearing yourself down at midnight. Breathe softly and forgive yourself first.',
    'Tomorrow starts lighter when you quit being your own harshest critic.',
    'You do not need to be harsh with yourself to grow.'
  ],
  [
    'sd-partridge', 3, 'sd-sling', 'Partridge',
    'Partridge feels like leaning near a sunlit garden window in late afternoon while dust floats slow and nothing urgent tries to hurry you along.',
    'Take one unhurried hour just for yourself before bed tonight. Let messages and tomorrow\'s checklist wait outside.',
    'A quiet afternoon breath is sometimes all the reset you need.',
    'Everything about Partridge tastes like warm tea and still air, letting the static leave your head gently. You earned a calm break before the night ends.',
    'Let whatever irritated you earlier stay outside the bedroom door.',
    'Let the rush wait outside for an hour.'
  ],
  [
    'sd-zinnias', 3, 'sd-sling', 'Zinnias',
    'Zinnias smells like dirt on your palms and bright petals opening slowly in real time, proof that nothing healthy blooms on panic or deadlines.',
    'Even tiny, quiet efforts you put into resting and talking honestly add up like sunlight on stubborn stems.',
    'Good things bloom on their own timeline, not on pressure.',
    'In Zinnias, tending small things gently every day builds way stronger roots than exhausting sprints once a month. Notice the quiet warmth growing between us too.',
    'Thank you for sticking with patience while both of us kept learning.',
    'Small care every day grows deeper roots than rushing.'
  ],
  [
    'sd-blouse', 3, 'sd-sling', 'Blouse',
    'Blouse whispers softly yet sits right on the truth, nobody should feel invisible or brushed off when their heart actually needs to be heard.',
    'Around me, you never have to swallow what hurts just to look easygoing. What weighs on your heart genuinely matters here.',
    'Your feelings deserve to be heard gently, never brushed off.',
    'Listening to Blouse feels like deciding once and for all that your voice deserves quiet respect, never rushed interruptions or excuses.',
    'Whenever you feel not yourself, talk to me honestly, because a word is truly enough.',
    'You never have to shrink your voice here.'
  ],
  [
    'sd-wade', 3, 'sd-sling', 'Wade',
    'Wade knows what heavy water around your ankles feels like when walking through a stressful week takes twice the effort.',
    'Taking small shallow steps on drained evenings still counts as forward motion. Do not grade a heavy day like it was effortless.',
    'Slowly wading through a heavy week still counts as moving forward.',
    'Even the warm hum in Wade lets you pause mid-stream when your legs get tired. Stand still, catch your breath, and keep moving only when ready.',
    'Go gently tonight, one small step is plenty.',
    'Take the shallow steps first when energy runs thin.'
  ],
  [
    'sd-harbor', 4, 'sd-sling', 'Harbor',
    'Harbor is quiet water tucked safe behind stone walls while open wind blows past outside. Every person needs somewhere safe where they do not have to brace.',
    'Let these notes and my corner of your life feel like a warm harbor whenever the week gets loud.',
    'Let this space be a quiet harbor whenever the tide gets rough.',
    'There are zero expectations waiting inside Harbor, just still air and gentle company while the rough tide drops.',
    'Drop anchor here tonight and rest without needing an excuse.',
    'Rest here without needing an excuse.'
  ],
  [
    'sd-just-for-today', 4, 'sd-sling', 'Just For Today',
    'Just For Today keeps things humble and breathable, shrinking next month down until all you have to handle is right now and bedtime.',
    'You do not have to map out the next six months tonight. Just getting safely through today gently is completely enough.',
    'You only have to get through today, one gentle hour at a time.',
    'Listening to Just For Today takes half the heavy weight off your shoulders, reminding you to stay kind inside this single evening.',
    'Leave next week where it belongs and rest warmly tonight.',
    'Leave next week where it belongs and breathe right now.'
  ],
  [
    'sd-joanie', 4, 'sd-sling', 'Joanie',
    'Joanie is pure wordless warmth, just gentle keys and soft companionship sitting on the rug beside you on an ordinary afternoon.',
    'Never overlook small loyal comforts when a day feels flat, a favorite drink, warm blankets, or hearing from somebody who stays.',
    'Small loyal comforts make even plain evenings feel warmer.',
    'Sometimes instrumental songs like Joanie comfort more than big speeches because nobody asks you to reply neatly when tired.',
    'Find one small comfort to keep close tonight while you wind down.',
    'Find one tiny comfort to keep close tonight.'
  ],
  [
    'sd-reaper', 4, 'sd-sling', 'Reaper',
    'Reaper walks past old winter fears with surprising calm, realizing hard chapters you feared before turned out survivable after all.',
    'Do not let past hurts dictate how scared you feel about tomorrow morning. You have grown steadier than old worries want to admit.',
    'Letting go of old fears frees up room for gentler mornings.',
    'Every warm bar in Reaper loosens the grip of things that kept you anxious months ago. Your hardest days do not define who you are.',
    'Sleep gently tonight with lighter shoulders.',
    'You are not defined by your hardest days.'
  ],
  [
    'sd-little-changes', 4, 'sd-sling', 'Little Changes',
    'Little Changes proves you never have to reinvent your entire personality overnight just to feel lighter. Small, patient tweaks shift whole seasons slowly.',
    'Look at all the tiny honest improvements we made in how we talk and check in with each other. Every gentle step counts.',
    'Tiny, steady adjustments change more than overnight perfection.',
    'Inside Little Changes, choosing one kinder habit tonight beats promising dramatic perfection tomorrow. Be soft and patient with how slowly real shifts take root.',
    'I am proud of every gentle step you keep taking.',
    'Every gentle step you take matters.'
  ],
  [
    'sd-management', 4, 'sd-sling', 'Management',
    'Management closes Sling with calm perspective, learning where your own energy runs thin before pouring the very last drop out for others.',
    'Listening to your own tired body early is wisdom, not laziness. Turn the noise down earlier tonight.',
    'Listening to your own limits is a kind of wisdom.',
    'Even steady hearts like Management need real maintenance before hitting empty. Drink water, step back from extra obligations, and protect your rest.',
    'Take good care of yourself first tonight, alright?',
    'Rest before you hit empty.'
  ],
  // Charm (face 5)
  [
    'sd-nomad', 5, 'sd-charm', 'Nomad',
    'Nomad knows how restless nights feel when you stay moving out of habit, yet even a wanderer still wants somewhere warm to finally set their bag down.',
    'Whenever your mind feels scattered or guarded, remember you still have a steady place right here with me.',
    'Even when you feel restless, you still have somewhere safe to land.',
    'Behind Nomad\'s breezy chords sits quiet relief at no longer pretending you prefer going everywhere alone. You do not have to carry heavy nights solo anymore.',
    'Come sit still for a while whenever you feel worn out.',
    'You do not have to wander through hard thoughts alone.'
  ],
  [
    'sd-sexy-to-someone', 5, 'sd-charm', 'Sexy to Someone',
    'Sexy to Someone glows warm and confident without trying hard, capturing that simple sweetness of being genuinely wanted right down to your quiet everyday self.',
    'You never have to change how you laugh, talk, or feel just to hold my attention. Simply being yourself already means plenty to me.',
    'Feeling appreciated for who you actually are is quiet magic.',
    'Listening to Sexy to Someone feels lighthearted and sincere all at once. Do not forget on tired days that you are deeply appreciated exactly as you are.',
    'Never settle for half-hearted effort when you deserve sincere warmth.',
    'Never settle for less than sincere warmth.'
  ],
  [
    'sd-second-nature', 5, 'sd-charm', 'Second Nature',
    'Second Nature hums along like checking on someone you love without even thinking about it, easy, natural, zero scorecard in sight.',
    'Thinking of you and wanting your evening to feel peaceful has honestly turned into second nature for me.',
    'Caring about you comes naturally even on quiet days.',
    'What feels best in Second Nature is how calm steady affection can be when nobody needs drama to prove they care.',
    'Even in quiet hours between busy days, my fondness stays steady.',
    'Some things stay steady without needing drama.'
  ],
  [
    'sd-slow-dance', 5, 'sd-charm', 'Slow Dance',
    'Slow Dance wraps the whole garden theme right around its chorus, not everything real has to sprint, and moving gently gives both hearts room to actually breathe.',
    'Let us keep taking our time honestly without pressure or rush. What we are growing stays sweeter when we tend it softly.',
    'Take your time with everything good, nothing real needs to rush.',
    'When Slow Dance plays through warm pink air, you realize rushing through feelings only blurs the best parts. Slow down tonight and let calm warmth catch up.',
    'Move at whatever gentle pace keeps your heart comfortable, I am right in step.',
    'Move at a gentle pace that lets your heart breathe.'
  ],
  [
    'sd-thank-you', 5, 'sd-charm', 'Thank You',
    'Thank You sits humble and openhearted, looking straight at someone who stayed patient through awkward mornings and quiet growing pains.',
    'I really am thankful for having you as a friend and everything deeper we have been growing into. Every patient talk brought us closer.',
    'Thankful for every patient conversation that brought us closer.',
    'Even plain evenings glow warmer inside Thank You when you realize how lucky you are to still have honest people around you.',
    'Thank you for never walking away when things took a little extra patience.',
    'Gratitude makes even ordinary evenings glow.'
  ],
  [
    'sd-terrapin', 5, 'sd-charm', 'Terrapin',
    'Terrapin walks gently on four steady feet with zero hurry, making peace with growing slowly inside an impatient world.',
    'There is zero deadline on feeling bright and rested again after a rough week. Stay gentle at your own steady speed.',
    'Slow and steady hearts make the safest homes.',
    'Nothing inside Terrapin rushes a calm tune just to finish early. Let your heart unfold carefully at the exact pace that feels safe.',
    'Slowness never scared me away, I am staying right here.',
    'There is no deadline on feeling calm again.'
  ],
  [
    'sd-juna', 5, 'sd-charm', 'Juna',
    'Juna floats bright and playful with brass warmth, that clean feeling when you drop your guard and finally stop keeping score.',
    'Being completely yourself without rehearsing every text is one of the best gifts we can give each other. Stay easy around me.',
    'Being fully yourself without keeping score feels lighter.',
    'When Juna catches the room light, bracing for the worst melts away. Let genuine warmth in today without expecting a catch underneath.',
    'I really meant everything kind I ever told you, simple as that.',
    'Let warmth in without bracing for the worst.'
  ],
  [
    'sd-add-up-my-love', 5, 'sd-charm', 'Add Up My Love',
    'Add Up My Love sits right beside Slow Dance on the seven-inch single for good reason, quiet check-ins, patient listening, and small efforts add up faster than grand gestures.',
    'Notice all the tiny ways care keeps showing up steadily on plain weekdays. None of those small efforts go wasted between us.',
    'Every small effort and check-in adds up to something real.',
    'Listening to Add Up My Love reminds me that staying honest on ordinary Tuesdays matters far more than holiday speeches alone.',
    'Count on me in the small everyday details, not only big moments.',
    'Care shows up in the quiet details.'
  ],
  [
    'sd-echo', 5, 'sd-charm', 'Echo',
    'Echo lingers softly long after the last guitar chord rings out, just like gentle words someone stays remembering well after a hard afternoon.',
    'When doubtful thoughts start getting noisy tonight, let honest, warm memories echo louder than passing insecurities.',
    'Kind words linger long after a hard day ends.',
    'Even soft reassurance in Echo carries farther than harsh worry if you let it settle in before sleeping.',
    'Keep this simple truth echoing tonight, I still care deeply about you.',
    'Let gentle truths echo louder than doubts.'
  ],
  [
    'sd-glory-of-the-snow', 5, 'sd-charm', 'Glory of the Snow',
    'Glory of the Snow blooms pale blue and white straight through late chill, reminding tired hearts that quiet growth already works beneath frozen mornings.',
    'Even if this stretch feels dull or cold, better mornings are already growing quietly under the surface.',
    'Even in cold seasons, early lilies still find a way to bloom.',
    'Putting on Glory of the Snow feels like spotting first buds right when winter seemed stuck forever. Do not lose heart mid-season.',
    'Warm weather always returns gently, one petal at a time.',
    'Brighter mornings are already growing beneath the surface.'
  ],
  [
    'sd-pier-4', 5, 'sd-charm', 'Pier 4',
    'Pier 4 stands barefoot beside quiet water at dusk, watching small ripples flatten out smoothly once nobody stirs them up.',
    'Stop stirring old thoughts up before bed tonight. Breathe slow and let the water behind your eyes finally go still.',
    'Standing still beside calm water helps clear the whole mind.',
    'Charm ends gently on Pier 4 with open air and soft acceptance. Give yourself permission to simply exist calmly without fixing anything tonight.',
    'Sleep well when you head to bed, I am right here tomorrow too.',
    'Take a deep breath and let the ripples settle.'
  ],
  // diary 001 (face 6)
  [
    'sd-hello', 6, 'sd-diary', 'Hello? (feat. Rejjie Snow)',
    'Hello? starts casually and sweet, reminding you how half the awkward tension in quiet days melts away the moment somebody breaks the silence with a simple hi.',
    'Next time you feel quiet or distant for no clear reason, remember you never need a grand speech to text me. Hello is plenty.',
    'Saying a simple hello breaks half the heaviness of distance.',
    'In Hello?, warmth shows up right inside everyday conversation, nothing stiff or rehearsed. Whenever your mind feels clouded, one short word opens the door cleanly.',
    'I am always happy whenever your name pops up on my screen.',
    'Whenever you are quiet, one small word is always welcome.'
  ],
  [
    'sd-flaming-hot-cheetos', 6, 'sd-diary', 'Flaming Hot Cheetos',
    'Flaming Hot Cheetos stays honest, playful, and completely unfiltered, zero pretending you have every adult emotion sorted out cleanly.',
    'If today just felt annoying or random and you want to vent without sounding philosophical, go right ahead. Sweet, simple honesty always works.',
    'You do not have to overcomplicate how you feel right now.',
    'Even bedroom-pop honesty like Flaming Hot Cheetos proves real closeness leaves room for silly moods right alongside serious ones.',
    'Tell me plainly what made you smile or sigh today, small stuff included.',
    'Sweet, simple honesty goes a long way.'
  ],
  [
    'sd-bomd', 6, 'sd-diary', 'B.O.M.D. (feat. Danny L Harle)',
    'B.O.M.D. bursts open bright and playful like sunny color interrupting an overcast week out of nowhere. Good moods are allowed to visit even during busy months.',
    'Let yourself smile freely at small good things today without waiting for the next stress to ruin it.',
    'Lighter days are allowed to interrupt heavy weeks.',
    'Listening to B.O.M.D. reminds you joy does not ask permission from your to-do list first. Enjoy light moments warmly whenever they land.',
    'Hope something little brightens your evening tonight, you deserve it.',
    'Let yourself smile at small good moments without guilt.'
  ],
  [
    'sd-4ever', 6, 'sd-diary', '4EVER',
    '4EVER pairs upbeat brightness with earnest loyalty, staying true through ordinary moods rather than fading the second schedules get messy.',
    'Tired weeks do not erase serious intentions. I meant what I said when I stayed, and that has not changed one bit.',
    'Sincere intentions do not fade just because a day gets tiring.',
    'What feels grounding inside 4EVER is choosing honesty long past day one. Even on quiet Tuesdays, you still mean everything I said.',
    'Stay steady tonight, I am still firmly in your corner.',
    'I am still serious about staying in your corner.'
  ],
  [
    'sd-pretty-girl', 6, 'sd-diary', 'Pretty Girl',
    'Pretty Girl stays honest in bedroom static, calling out anyone who wants a polished act instead of caring for the real tired person underneath.',
    'You never have to dress up your personality or hide bad moods to be cared for properly by me. Real affection sees you on drained evenings too.',
    'You never need to change who you are to be cared for.',
    'The warmth inside Pretty Girl starts when you quit shrinking into somebody else\'s expectations. Stay completely yourself here, sleepy or bright.',
    'Real care shows up for all of you, never just the easy highlights.',
    'Real affection sees you on tired days too.'
  ],
  [
    'sd-how-demo', 6, 'sd-diary', 'How (demo)',
    'How (demo) leaves tape hiss and quiet guitar rough around the edges on purpose, gentle proof that unfinished drafts are still worth listening to.',
    'Even if your life or feelings right now feel halfway finished and unpolished, stop apologizing for still being mid-chapter.',
    'Unfinished days and unpolished feelings are still completely valid.',
    'Just like How (demo), real tenderness does not wait until every room is spotless before welcoming you inside. Be soft with yourself while things are still in progress.',
    'Go get real rest tonight, we have plenty of tomorrows ahead.',
    'Be gentle with yourself while things are still in progress.'
  ],
];

const SLOW_DANCE_SONGS = SLOW_DANCE_TEMPLATES.map(([id, face, albumId, title, p1a, p2a, qa, p1b, p2b, qb]) => ({
  id,
  book: albumId,
  face,
  lesson: title,
  batches: [
    { paragraphs: [p1a, p2a], quote: `“${qa}”` },
    { paragraphs: [p1b, p2b], quote: `“${qb}”` },
  ],
}));

function getActiveCatalog(designId = state.designTheme) {
  if (designId === 'who-knows') {
    return { groups: WHO_KNOWS_ALBUMS, items: WHO_KNOWS_SONGS };
  }
  if (designId === 'slow-dance') {
    return { groups: SLOW_DANCE_ALBUMS, items: SLOW_DANCE_SONGS };
  }
  return { groups: BOOKS, items: LESSONS };
}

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

function createZeroThemeBucket() {
  return {
    recentLessonIds: [],
    recentBooks: [],
    discoveredIds: [],
    discoveredBatches: {},
    seenVariantKeys: [],
    batchNumber: 0,
    endlessUnlocked: false,
    endlessHistory: [],
    lastEndlessCombo: null,
  };
}

function createZeroState(houseFallback = 'gryffindor', houseChosen = false, designFallback = 'hogwarts') {
  const safeDesign = DESIGN_THEMES[designFallback] ? designFallback : 'hogwarts';
  return {
    totalRolls: 0,
    recentLessonIds: [],
    recentBooks: [],
    discoveredIds: [],
    discoveredBatches: {},
    seenVariantKeys: [],
    batchNumber: 0,
    mode: 'normal',
    endlessUnlocked: false,
    endlessHistory: [],
    lastEndlessCombo: null,
    house: HOUSES[houseFallback] ? houseFallback : 'gryffindor',
    houseChosen,
    designTheme: safeDesign,
    themeProgress: {
      hogwarts: createZeroThemeBucket(),
      'who-knows': createZeroThemeBucket(),
      'slow-dance': createZeroThemeBucket(),
    },
  };
}

function seedSeenVariantsFromHistory(discoveredIds, discoveredBatches, endlessHistory, batchNumber) {
  const seeded = new Set();
  (discoveredIds || []).forEach((id) => {
    const idx = Number.isFinite(discoveredBatches && discoveredBatches[id]) ? discoveredBatches[id] : (batchNumber % 2);
    seeded.add(`${id}:${idx}`);
  });
  (endlessHistory || []).forEach((entry) => {
    if (entry && entry.lessonId !== undefined && Number.isFinite(entry.batchIndex)) {
      seeded.add(`${entry.lessonId}:${entry.batchIndex}`);
    }
  });
  return Array.from(seeded);
}

function normalizeThemeProgress(parsed, legacyRoot) {
  const rawTp = parsed && typeof parsed.themeProgress === 'object' && parsed.themeProgress ? parsed.themeProgress : {};
  const result = {};
  for (const key of Object.keys(DESIGN_THEMES)) {
    const src = rawTp[key] || (key === 'hogwarts' ? legacyRoot : null) || {};
    const discoveredIds = Array.isArray(src.discoveredIds) ? src.discoveredIds : [];
    const discoveredBatches = (src.discoveredBatches && typeof src.discoveredBatches === 'object') ? src.discoveredBatches : {};
    const batchNumber = Number.isFinite(src.batchNumber) ? src.batchNumber : 0;
    const endlessHistory = Array.isArray(src.endlessHistory) ? src.endlessHistory : [];
    const seenVariantKeys = Array.isArray(src.seenVariantKeys)
      ? src.seenVariantKeys.filter((k) => typeof k === 'string')
      : seedSeenVariantsFromHistory(discoveredIds, discoveredBatches, endlessHistory, batchNumber);
    result[key] = {
      recentLessonIds: Array.isArray(src.recentLessonIds) ? src.recentLessonIds : [],
      recentBooks: Array.isArray(src.recentBooks) ? src.recentBooks : [],
      discoveredIds,
      discoveredBatches,
      seenVariantKeys,
      batchNumber,
      endlessUnlocked: Boolean(src.endlessUnlocked),
      endlessHistory,
      lastEndlessCombo: typeof src.lastEndlessCombo === 'string' ? src.lastEndlessCombo : null,
    };
  }
  return result;
}

function syncActiveBucketToRoot() {
  if (!state.themeProgress) state.themeProgress = normalizeThemeProgress({}, state);
  const bucket = state.themeProgress[state.designTheme] || (state.themeProgress[state.designTheme] = createZeroThemeBucket());
  state.recentLessonIds = bucket.recentLessonIds;
  state.recentBooks = bucket.recentBooks;
  state.discoveredIds = bucket.discoveredIds;
  state.discoveredBatches = bucket.discoveredBatches || {};
  state.seenVariantKeys = Array.isArray(bucket.seenVariantKeys) ? bucket.seenVariantKeys : [];
  state.batchNumber = bucket.batchNumber;
  state.endlessUnlocked = bucket.endlessUnlocked;
  state.endlessHistory = bucket.endlessHistory;
  state.lastEndlessCombo = bucket.lastEndlessCombo;
  if (state.mode === 'endless' && !state.endlessUnlocked) state.mode = 'normal';
}

function saveActiveBucketFromRoot() {
  if (!state.themeProgress) state.themeProgress = normalizeThemeProgress({}, state);
  state.themeProgress[state.designTheme] = {
    recentLessonIds: state.recentLessonIds,
    recentBooks: state.recentBooks,
    discoveredIds: state.discoveredIds,
    discoveredBatches: state.discoveredBatches || {},
    seenVariantKeys: Array.isArray(state.seenVariantKeys) ? state.seenVariantKeys : [],
    batchNumber: state.batchNumber,
    endlessUnlocked: state.endlessUnlocked,
    endlessHistory: state.endlessHistory,
    lastEndlessCombo: state.lastEndlessCombo,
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
  let savedDesign = 'hogwarts';
  try {
    const storedDesign = localStorage.getItem(DESIGN_THEME_KEY);
    if (storedDesign && DESIGN_THEMES[storedDesign]) savedDesign = storedDesign;
  } catch {}
  const fallback = createZeroState('gryffindor', false, savedDesign);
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
    const designTheme = DESIGN_THEMES[parsed.designTheme] ? parsed.designTheme : fallback.designTheme;
    const themeProgress = normalizeThemeProgress(parsed, parsed);
    const activeBucket = themeProgress[designTheme] || createZeroThemeBucket();
    return {
      totalRolls: Number.isFinite(parsed.totalRolls) ? parsed.totalRolls : 0,
      recentLessonIds: activeBucket.recentLessonIds,
      recentBooks: activeBucket.recentBooks,
      discoveredIds: activeBucket.discoveredIds,
      discoveredBatches: activeBucket.discoveredBatches || {},
      seenVariantKeys: Array.isArray(activeBucket.seenVariantKeys) ? activeBucket.seenVariantKeys : [],
      batchNumber: activeBucket.batchNumber,
      mode: parsed.mode === 'endless' && activeBucket.endlessUnlocked ? 'endless' : 'normal',
      endlessUnlocked: Boolean(activeBucket.endlessUnlocked),
      endlessHistory: activeBucket.endlessHistory,
      lastEndlessCombo: activeBucket.lastEndlessCombo,
      house: HOUSES[parsed.house] ? parsed.house : fallback.house,
      houseChosen: Boolean(parsed.houseChosen) || (Number(parsed.totalRolls) > 0),
      designTheme,
      themeProgress,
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
  saveActiveBucketFromRoot();
  try {
    localStorage.setItem(DESIGN_THEME_KEY, state.designTheme || 'hogwarts');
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
  const theme = DESIGN_THEMES[state.designTheme] || DESIGN_THEMES.hogwarts;
  const author = theme.signOffAuthor || 'Your Hogwarts Owl';
  const lines = PERSONALIZATION.signOffLines.map((line) => line.replace(/Your Hogwarts Owl/g, author));
  const base = lines[Math.floor(Math.random() * lines.length)];
  const emoji = Math.random() < 0.72 ? ` ${pickRandomEmoji()}` : '';
  return `${base}${emoji}`;
}

function pickHouseGreeting(name, houseId) {
  const theme = DESIGN_THEMES[state.designTheme] || DESIGN_THEMES.hogwarts;
  if (theme.greetings && theme.greetings.length) {
    return theme.greetings[Math.floor(Math.random() * theme.greetings.length)](name);
  }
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
  introCopyText: document.getElementById('introCopyText'),
  totalRollsLabel: document.getElementById('totalRollsLabel'),
  designThemeBtn: document.getElementById('designThemeBtn'),
  designThemeLabel: document.getElementById('designThemeLabel'),
  mobileMenuBtn: document.getElementById('mobileMenuBtn'),
  headerUtilityMenu: document.getElementById('headerUtilityMenu'),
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
  archiveSubtitle: document.getElementById('archiveSubtitle'),
  archiveCloseBtn: document.getElementById('archiveCloseBtn'),
  archiveGrid: document.getElementById('archiveGrid'),
  resetHistoryBtn: document.getElementById('resetHistoryBtn'),
  endlessPanel: document.getElementById('endlessPanel'),
  endlessCloseBtn: document.getElementById('endlessCloseBtn'),
  endlessList: document.getElementById('endlessList'),
  endlessToNormalLink: document.getElementById('endlessToNormalLink'),
  designPickerModal: document.getElementById('designPickerModal'),
  designPickerCloseX: document.getElementById('designPickerCloseX'),
  designChoiceGrid: document.getElementById('designChoiceGrid'),
  holidaySplashOverlay: document.getElementById('holidaySplashOverlay'),
  holidayBadgeText: document.getElementById('holidayBadgeText'),
  holidayHeadline: document.getElementById('holidayHeadline'),
  holidaySubtext: document.getElementById('holidaySubtext'),
  sortingOverlay: document.getElementById('sortingOverlay'),
  sortingCloseX: document.getElementById('sortingCloseX'),
  sortingTitle: document.getElementById('sortingTitle'),
  sortingSpeech: document.getElementById('sortingSpeech'),
  sortingVoiceCaption: document.getElementById('sortingVoiceCaption'),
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
  bulletinEyebrow: document.getElementById('bulletinEyebrow'),
  activeBoardTitle: document.getElementById('activeBoardTitle'),
  boardEditMenuBtn: document.getElementById('boardEditMenuBtn'),
  boardEditDropdown: document.getElementById('boardEditDropdown'),
  renameBoardBtn: document.getElementById('renameBoardBtn'),
  clearBoardBtn: document.getElementById('clearBoardBtn'),
  removeBoardBtn: document.getElementById('removeBoardBtn'),
  boardCapacityText: document.getElementById('boardCapacityText'),
  typeNoteBtn: document.getElementById('typeNoteBtn'),
  boardSwitcherLabel: document.getElementById('boardSwitcherLabel'),
  boardTabs: document.getElementById('boardTabs'),
  boardStylePicker: document.getElementById('boardStylePicker'),
  exportBoardBtn: document.getElementById('exportBoardBtn'),
  importBoardBtn: document.getElementById('importBoardBtn'),
  importBoardFileInput: document.getElementById('importBoardFileInput'),
  boardFullBanner: document.getElementById('boardFullBanner'),
  boardFullTitle: document.getElementById('boardFullTitle'),
  boardFullCopy: document.getElementById('boardFullCopy'),
  createNewBoardBtn: document.getElementById('createNewBoardBtn'),
  bulletinSurface: document.getElementById('bulletinSurface'),
  envelopeGrid: document.getElementById('envelopeGrid'),
  shareConsentToggle: document.getElementById('shareConsentToggle'),
  shareConsentStateText: document.getElementById('shareConsentStateText'),
  shareFeedback: document.getElementById('shareFeedback'),
  formsubmitSilentFrame: document.getElementById('formsubmitSilentFrame'),
  siteFooterText: document.getElementById('siteFooterText'),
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
  composerSubtitle: document.getElementById('composerSubtitle'),
  composerSubmitBtn: document.getElementById('composerSubmitBtn'),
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
  revealHintText: document.getElementById('revealHintText'),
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
  letterSealHint: document.getElementById('letterSealHint'),
  emberCanvas: document.getElementById('emberCanvas'),
};

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const prefersReducedMotion = () => reducedMotionQuery.matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Audio Engine (Exact Local Folder MP3 BGM + Balanced SFX with Smooth Fade-In / Fade-Out)
const AUDIO_FILES = {
  hogwarts: {
    bgmMain: 'HARRY POTTER/homescreenbgmusic.mp3',
    bgmBoard: 'HARRY POTTER/boardviewbgmusic.mp3',
    owl: 'HARRY POTTER/owl.mp3',
    train: 'HARRY POTTER/train.mp3',
    envelope: 'HARRY POTTER/envelopeopenandclose.mp3',
    pickedOption: 'HARRY POTTER/pickedoptiondice.mp3',
    diceByHouse: {
      gryffindor: 'HARRY POTTER/gryffindordice.mp3',
      hufflepuff: 'HARRY POTTER/hufflepuffdice.mp3',
      ravenclaw: 'HARRY POTTER/ravenclawdice.mp3',
      slytherin: 'HARRY POTTER/slytherindice.mp3',
    },
    sortingVoice: {
      // Initial first-time house-picking pop-up
      intro: 'HARRY POTTER/Sorting-Hat-2026-12-29-22-03-Hmm...-difficult.-Very-difficult.-Let-us-see-whe.mp3',

      // Manual house-picking / re-sort button click
      change: 'HARRY POTTER/Sorting-Hat-2026-12-29-22-05-Changing-house,-student-Let-the-hat-weigh-your-h.mp3',

      // Pre-reveal deliberation lines
      preReveal: {
        gryffindor: [
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-26-Hmm,-let-me-take-a-quiet-look.mp3',
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-27-There-is-real-honesty-here,-and-a-steady-heart-t.mp3',
        ],
        hufflepuff: [
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-28-Ah,-I-sense-patience-here.mp3',
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-28-Warm-loyalty,-gentle-effort,-and-someone-who-des.mp3',
        ],
        ravenclaw: [
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-29-A-thoughtful-mind,-indeed.mp3',
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-29-Deep-feelings-carefully-weighed,-quiet-wisdom,-a.mp3',
        ],
        slytherin: [
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-29-Interesting,-very-composed-on-the-outside.mp3',
          'HARRY POTTER/Sorting-Hat-2026-12-29-22-29-Quiet-resilience,-careful-trust,-and-someone-who.mp3',
        ],
      },

      // House reveal "Better be..." lines
      reveal: {
        gryffindor: 'HARRY POTTER/Sorting-Hat-2026-12-29-22-06-Better-be...-Gryffindor!.mp3',
        hufflepuff: 'HARRY POTTER/Sorting-Hat-2026-12-29-22-06-Better-be...-Hufflepuff!.mp3',
        ravenclaw: 'HARRY POTTER/Sorting-Hat-2026-12-29-22-07-Better-be...-Ravenclaw!.mp3',
        slytherin: 'HARRY POTTER/Sorting-Hat-2026-12-29-22-07-Better-be...-Slytherin!.mp3',
      },
    },
  },
  'who-knows': {
    bgmMain: 'WHO KNOWS/bgmusic.mp3',
    bgmBoard: 'WHO KNOWS/bgmusic.mp3',
    button: 'WHO KNOWS/buttons.mp3',
    car: 'WHO KNOWS/car.mp3',
    dice: 'WHO KNOWS/diceroll.mp3',
    envelope: 'WHO KNOWS/envelopes.mp3',
    pickedOption: 'WHO KNOWS/pickedoption.mp3',
  },
  'slow-dance': {
    bgmMain: 'SLOW DANCE/bgmusic.mp3',
    bgmBoard: 'SLOW DANCE/bgmusic.mp3',
    button: 'SLOW DANCE/buttons.mp3',
    butterfly: 'SLOW DANCE/butterfly.mp3',
    dice: 'SLOW DANCE/diceroll.mp3',
    pickedOption: 'SLOW DANCE/pickedoption.mp3',
    envelope1: 'SLOW DANCE/ENVELOPE/envelope1mergeifneeded.mp3',
    envelope2: 'SLOW DANCE/ENVELOPE/envelope2mergeifneeded.mp3',
  },
};

const AUDIO_GAIN_CONFIG = {
  'slow-dance': {
    butterfly: 1.0,
  },
};

const audioEngine = (() => {
  function encodeAudioPath(relPath) {
    return String(relPath || '')
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
  }

  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let sfxBus = null;
  let musicBus = null;
  let musicLoopTimer = null;
  let currentTrack = 'main';
  let currentDesign = state.designTheme || 'hogwarts';
  let stepIndex = 0;
  let isMuted = false;
  let unlocked = false;
  let sharedNoiseBuffer = null;

  const BGM_VOLUME = 0.24; // Fallback baseline BGM volume
  const BGM_VOLUME_BY_DESIGN = {
    hogwarts: 0.44, // Noticeably boosted for both homescreen & board view
    'who-knows': 0.22, // Slightly lowered so voice/SFX stay crisp
    'slow-dance': 0.19, // Slightly lowered so butterfly flap & pop-ups stand out clearly
  };
  const failedSortingVoicePaths = new Set();
  let sortingCutsceneToken = 0;
  let sortingVoiceAudio = null;
  let sortingOverlayGestureRetry = null;
  let sortingIntroWaitState = null;
  const sortingTimers = new Set();
  const sortingLineAborters = new Set();
  const sortingLineMuters = new Set();

  const SORTING_HAT_CAPTIONS = {
    initial: 'Hmm... difficult. Very difficult. Let us see where your courage and mind belong.',
    manual: 'Changing house, student? Let the hat weigh your heart once more.',
    reveal: (_houseKey, houseName) => `Better be... ${houseName || 'Gryffindor'}!`,
  };

  function clearSortingOverlayGestureRetry() {
    if (sortingOverlayGestureRetry && dom.sortingOverlay) {
      dom.sortingOverlay.removeEventListener('pointerdown', sortingOverlayGestureRetry.onPointer);
      dom.sortingOverlay.removeEventListener('keydown', sortingOverlayGestureRetry.onKey);
      sortingOverlayGestureRetry = null;
    }
  }

  function clearAllSortingTimersAndAborters() {
    for (const tid of sortingTimers) clearTimeout(tid);
    sortingTimers.clear();
    for (const abortFn of Array.from(sortingLineAborters)) {
      try { abortFn(); } catch {}
    }
    sortingLineAborters.clear();
    sortingLineMuters.clear();
    sortingIntroWaitState = null;
  }

  function muteSortingHatVoiceOnly() {
    clearSortingOverlayGestureRetry();
    if (sortingIntroWaitState) sortingIntroWaitState.blocked = true;
    if (sortingVoiceAudio) {
      try {
        sortingVoiceAudio.pause();
        sortingVoiceAudio.currentTime = 0;
        sortingVoiceAudio.removeAttribute('src');
        sortingVoiceAudio.load();
      } catch {}
      sortingVoiceAudio = null;
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    for (const muteFn of Array.from(sortingLineMuters)) {
      try { muteFn(); } catch {}
    }
    sortingLineMuters.clear();
  }

  function setSortingOverlayStepDuration(durationMs) {
    if (!dom.sortingOverlay) return;
    if (durationMs > 0) {
      dom.sortingOverlay.style.setProperty('--sorting-step-duration', `${Math.round(durationMs)}ms`);
    } else {
      dom.sortingOverlay.style.removeProperty('--sorting-step-duration');
    }
  }

  function stopSortingHatAudioOnly() {
    clearAllSortingTimersAndAborters();
    if (sortingVoiceAudio) {
      try {
        sortingVoiceAudio.pause();
        sortingVoiceAudio.currentTime = 0;
        sortingVoiceAudio.removeAttribute('src');
        sortingVoiceAudio.load();
      } catch {}
      sortingVoiceAudio = null;
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch {}
  }

  function setSortingVoiceCaption(text) {
    if (!dom.sortingVoiceCaption) return;
    if (text) {
      dom.sortingVoiceCaption.textContent = text;
      dom.sortingVoiceCaption.hidden = false;
    } else {
      dom.sortingVoiceCaption.textContent = '';
      dom.sortingVoiceCaption.hidden = true;
    }
  }

  function stopSortingHatVoice({ clearCaption = true } = {}) {
    sortingCutsceneToken += 1;
    clearSortingOverlayGestureRetry();
    stopSortingHatAudioOnly();
    setSortingOverlayStepDuration(0);
    if (dom.sortingOverlay) {
      dom.sortingOverlay.classList.remove('is-deliberating', 'is-revealing');
      dom.sortingOverlay.removeAttribute('data-sorting-reveal');
    }
    if (clearCaption) setSortingVoiceCaption('');
  }

  function getSortingCutsceneToken() {
    return sortingCutsceneToken;
  }

  function resolveSortingVoiceEntry(mode, houseKey, houseName, forcedIndex = null) {
    const sv = AUDIO_FILES.hogwarts && AUDIO_FILES.hogwarts.sortingVoice;
    if (!sv) return { path: '', caption: '', index: -1 };

    if (mode === 'initial') {
      return { path: sv.intro || '', caption: SORTING_HAT_CAPTIONS.initial, index: 0 };
    }
    if (mode === 'manual') {
      return { path: sv.change || '', caption: SORTING_HAT_CAPTIONS.manual, index: 0 };
    }
    if (mode === 'preReveal') {
      const list = (sv.preReveal && Array.isArray(sv.preReveal[houseKey])) ? sv.preReveal[houseKey] : [];
      if (!list.length) return { path: '', caption: '', index: -1 };
      let idx = (Number.isInteger(forcedIndex) && list[forcedIndex]) ? forcedIndex : -1;
      if (idx < 0) {
        const availableIndices = list.map((p, i) => (p && !failedSortingVoicePaths.has(p) ? i : -1)).filter((i) => i >= 0);
        const pool = availableIndices.length ? availableIndices : list.map((_, i) => i);
        idx = pool[Math.floor(Math.random() * pool.length)];
      }
      return { path: list[idx] || '', caption: '', index: idx };
    }
    if (mode === 'reveal') {
      const path = (sv.reveal && sv.reveal[houseKey]) ? sv.reveal[houseKey] : '';
      return { path, caption: SORTING_HAT_CAPTIONS.reveal(houseKey, houseName), index: 0 };
    }
    return { path: '', caption: '', index: -1 };
  }

  function playSortingLineAndWait(relPath, { fallbackMs = 3000, padMs = 280, caption = '', mode = '', token = sortingCutsceneToken } = {}) {
    const encodedPath = encodeAudioPath(relPath);
    if (caption) setSortingVoiceCaption(caption);

    const scheduleTimerWait = (ms) => new Promise((resolve) => {
      if (token !== sortingCutsceneToken || currentDesign !== 'hogwarts' || !dom.sortingOverlay || dom.sortingOverlay.hidden) {
        resolve({ aborted: true, played: false, durationMs: 0 });
        return;
      }
      setSortingOverlayStepDuration(ms);
      let tid = null;
      const done = (result) => {
        if (tid !== null) {
          clearTimeout(tid);
          sortingTimers.delete(tid);
          tid = null;
        }
        sortingLineAborters.delete(abortFn);
        resolve(result);
      };
      const abortFn = () => done({ aborted: true, played: false, durationMs: 0 });
      sortingLineAborters.add(abortFn);
      tid = setTimeout(() => done({ aborted: token !== sortingCutsceneToken, played: false, durationMs: ms }), ms);
      sortingTimers.add(tid);
    });

    if (isMuted || !relPath || token !== sortingCutsceneToken || currentDesign !== 'hogwarts' || !dom.sortingOverlay || dom.sortingOverlay.hidden) {
      if (isMuted && caption && (mode === 'initial' || mode === 'manual') && dom.sortingOverlay && !dom.sortingOverlay.hidden) {
        setSortingVoiceCaption(`${caption} (Sound is muted — unmute to hear the Sorting Hat)`);
      }
      return scheduleTimerWait(fallbackMs);
    }

    if (failedSortingVoicePaths.has(relPath)) {
      console.warn(mode === 'initial' ? '[SortingVoice] Intro MP3 failed:' : '[SortingVoice] Failed MP3:', encodedPath, 'previously failed');
      return scheduleTimerWait(fallbackMs);
    }

    return new Promise((resolve) => {
      let settled = false;
      let audio = null;
      let fallbackTimerId = null;
      let padTimerId = null;
      let maxCapTimerId = null;
      let durationMs = fallbackMs;

      const clearAllForThisLine = () => {
        if (fallbackTimerId !== null) { clearTimeout(fallbackTimerId); sortingTimers.delete(fallbackTimerId); fallbackTimerId = null; }
        if (padTimerId !== null) { clearTimeout(padTimerId); sortingTimers.delete(padTimerId); padTimerId = null; }
        if (maxCapTimerId !== null) { clearTimeout(maxCapTimerId); sortingTimers.delete(maxCapTimerId); maxCapTimerId = null; }
        sortingLineAborters.delete(onAbort);
        sortingLineMuters.delete(onMute);
        if (audio) {
          audio.removeEventListener('loadedmetadata', onMetadata);
          audio.removeEventListener('ended', onEnded);
          audio.removeEventListener('error', onError);
        }
      };

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearAllForThisLine();
        if (sortingVoiceAudio === audio) sortingVoiceAudio = null;
        resolve(result);
      };

      const onAbort = () => {
        if (audio) {
          try {
            audio.pause();
            audio.currentTime = 0;
            audio.removeAttribute('src');
            audio.load();
          } catch {}
        }
        finish({ aborted: true, played: false, durationMs });
      };

      const onMute = () => {
        if (token !== sortingCutsceneToken) {
          finish({ aborted: true, played: false, durationMs: 0 });
          return;
        }
        padTimerId = setTimeout(() => finish({ aborted: token !== sortingCutsceneToken, played: false, muted: true, durationMs: 450 }), 450);
        sortingTimers.add(padTimerId);
      };

      const onMetadata = () => {
        if (!audio || token !== sortingCutsceneToken) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          const clipMs = Math.ceil((audio.duration || 0) * 1000);
          durationMs = Math.max(600, clipMs + padMs);
          setSortingOverlayStepDuration(durationMs);
          if (maxCapTimerId !== null) {
            clearTimeout(maxCapTimerId);
            sortingTimers.delete(maxCapTimerId);
          }
          maxCapTimerId = setTimeout(() => finish({ aborted: false, played: true, durationMs }), Math.max(15000, durationMs + 3000));
          sortingTimers.add(maxCapTimerId);
        }
      };

      const onEnded = () => {
        if (sortingVoiceAudio === audio) sortingVoiceAudio = null;
        if (token !== sortingCutsceneToken) {
          finish({ aborted: true, played: true, durationMs });
          return;
        }
        if (padMs > 0) {
          padTimerId = setTimeout(() => finish({ aborted: false, played: true, durationMs }), padMs);
          sortingTimers.add(padTimerId);
        } else {
          finish({ aborted: false, played: true, durationMs });
        }
      };

      const onError = (err) => {
        failedSortingVoicePaths.add(relPath);
        console.warn(mode === 'initial' ? '[SortingVoice] Intro MP3 failed:' : '[SortingVoice] Failed MP3:', encodedPath, (audio && audio.error) || err);
        if (sortingVoiceAudio === audio) sortingVoiceAudio = null;
        fallbackTimerId = setTimeout(() => finish({ aborted: false, played: false, durationMs: fallbackMs }), fallbackMs);
        sortingTimers.add(fallbackTimerId);
      };

      try {
        if (sortingVoiceAudio) {
          try {
            sortingVoiceAudio.pause();
            sortingVoiceAudio.currentTime = 0;
            sortingVoiceAudio.removeAttribute('src');
            sortingVoiceAudio.load();
          } catch {}
          sortingVoiceAudio = null;
        }
        if (token !== sortingCutsceneToken) {
          resolve({ aborted: true, played: false, durationMs: 0 });
          return;
        }

        sortingLineAborters.add(onAbort);
        sortingLineMuters.add(onMute);
        setSortingOverlayStepDuration(fallbackMs);

        unlock();
        audio = new Audio(encodedPath);
        audio.preload = 'auto';
        audio.volume = 0.96;
        sortingVoiceAudio = audio;

        audio.addEventListener('loadedmetadata', onMetadata, { once: true });
        audio.addEventListener('ended', onEnded, { once: true });
        audio.addEventListener('error', onError, { once: true });

        maxCapTimerId = setTimeout(() => finish({ aborted: false, played: true, durationMs }), Math.max(fallbackMs + 8000, 18000));
        sortingTimers.add(maxCapTimerId);

        const handleAutoplayBlocked = (err) => {
          if (token !== sortingCutsceneToken) {
            finish({ aborted: true, played: false, durationMs: 0 });
            return;
          }
          if (err && err.name === 'NotAllowedError') {
            if (sortingIntroWaitState && sortingIntroWaitState.token === token) {
              sortingIntroWaitState.blocked = true;
            }
            if (mode === 'initial' && !isSorting && !isMuted && currentDesign === 'hogwarts' && dom.sortingOverlay && !dom.sortingOverlay.hidden) {
              console.warn('[SortingVoice] Autoplay blocked for intro; waiting for click/tap to replay:', encodedPath, err);
              setSortingVoiceCaption('Tap anywhere or click to hear the Sorting Hat');
              clearSortingOverlayGestureRetry();
              const replayIntroOnGesture = (ev) => {
                const target = ev && ev.target;
                if (target && target.closest && target.closest('[data-pick-house], #sortingCloseX, #soundToggleBtn')) {
                  clearSortingOverlayGestureRetry();
                  return;
                }
                if (ev && ev.type === 'keydown' && (ev.key === 'Escape' || ev.key === 'Tab')) {
                  clearSortingOverlayGestureRetry();
                  return;
                }
                clearSortingOverlayGestureRetry();
                unlock();
                if (token === sortingCutsceneToken && !isSorting && !isMuted && currentDesign === 'hogwarts' && dom.sortingOverlay && !dom.sortingOverlay.hidden) {
                  speakSortingHat('initial');
                }
              };
              sortingOverlayGestureRetry = { onPointer: replayIntroOnGesture, onKey: replayIntroOnGesture };
              dom.sortingOverlay.addEventListener('pointerdown', replayIntroOnGesture, { once: true, passive: true });
              dom.sortingOverlay.addEventListener('keydown', replayIntroOnGesture, { once: true });
              finish({ aborted: false, played: false, blocked: true, durationMs: 0 });
              return;
            }
            fallbackTimerId = setTimeout(() => finish({ aborted: false, played: false, blocked: true, durationMs: fallbackMs }), fallbackMs);
            sortingTimers.add(fallbackTimerId);
            return;
          }
          onError(err);
        };

        try {
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(handleAutoplayBlocked);
          }
        } catch (playErr) {
          handleAutoplayBlocked(playErr);
        }
      } catch (err) {
        onError(err);
      }
    });
  }

  function speakSortingHat(context, houseKey = '', houseName = '') {
    if (currentDesign !== 'hogwarts' || state.designTheme !== 'hogwarts') return Promise.resolve({ aborted: true, played: false });
    if (!dom.sortingOverlay || dom.sortingOverlay.hidden) return Promise.resolve({ aborted: true, played: false });

    const mode = (typeof context === 'object' && context) ? context.mode : (context || 'initial');
    const resolvedKey = (typeof context === 'object' && context && context.houseKey) ? context.houseKey : houseKey;
    const resolvedName = (typeof context === 'object' && context && context.houseName) ? context.houseName : houseName;
    const forcedIdx = (typeof context === 'object' && context && Number.isInteger(context.preRevealIndex)) ? context.preRevealIndex : null;
    const { path: mp3Path, caption } = resolveSortingVoiceEntry(mode, resolvedKey, resolvedName, forcedIdx);

    clearSortingOverlayGestureRetry();
    stopSortingHatAudioOnly();
    sortingCutsceneToken += 1;
    const myToken = sortingCutsceneToken;

    const fallbackMs = mode === 'reveal' ? 2800 : (mode === 'preReveal' ? 3600 : 3200);
    const padMs = mode === 'reveal' ? 320 : 280;
    const promise = playSortingLineAndWait(mp3Path, { fallbackMs, padMs, caption, mode, token: myToken });

    if (mode === 'initial' || mode === 'manual') {
      const waitObj = { token: myToken, done: false, blocked: false, promise };
      sortingIntroWaitState = waitObj;
      promise.then((res) => {
        waitObj.done = true;
        if (res && res.blocked) waitObj.blocked = true;
      });
    }

    return promise;
  }

  async function waitForActiveSortingIntroIfPlaying() {
    const waitObj = sortingIntroWaitState;
    if (!waitObj || waitObj.done || waitObj.blocked || isMuted) return;
    if (waitObj.token !== sortingCutsceneToken) return;
    await waitObj.promise;
  }
  const bgmPlayers = new Map(); // path -> { audio, failed }
  const sfxBuffers = new Map(); // path -> { buffer, trimStartSec }
  const sfxPromises = new Map();
  const sfxFallbackPools = new Map(); // path -> HTMLAudioElement[]
  let activeBgmPath = '';

  try { isMuted = localStorage.getItem(SOUND_MUTED_KEY) === 'true'; } catch {}

  function createNoiseBuffer(audioCtx, durationSec = 1.6) {
    const buffer = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate * durationSec), audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.ratio.value = 3;

      masterGain = ctx.createGain();
      masterGain.gain.value = isMuted ? 0 : 0.95;

      musicBus = ctx.createGain();
      musicBus.gain.value = 0.28;

      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.92;

      musicBus.connect(compressor);
      sfxBus.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      sharedNoiseBuffer = createNoiseBuffer(ctx, 1.6);
      return ctx;
    } catch {
      return null;
    }
  }

  function findFirstTransientSec(audioBuffer, threshold = 0.005, maxScanSec = 0.25) {
    try {
      const ch = audioBuffer.getChannelData(0);
      const limit = Math.min(ch.length, Math.floor(audioBuffer.sampleRate * maxScanSec));
      for (let i = 0; i < limit; i++) {
        if (Math.abs(ch[i]) >= threshold) {
          return Math.max(0, (i / audioBuffer.sampleRate) - 0.006);
        }
      }
    } catch {}
    return 0;
  }

  function loadSfxBuffer(path) {
    if (!path || window.location.protocol === 'file:') return Promise.resolve(null);
    if (sfxBuffers.has(path)) return Promise.resolve(sfxBuffers.get(path));
    if (sfxPromises.has(path)) return sfxPromises.get(path);

    const c = ensureContext();
    if (!c || typeof fetch !== 'function') return Promise.resolve(null);

    const encoded = encodeAudioPath(path);
    const p = fetch(encoded)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => c.decodeAudioData(arr))
      .then((decoded) => {
        if (!decoded) return null;
        const entry = { buffer: decoded, trimStartSec: findFirstTransientSec(decoded) };
        sfxBuffers.set(path, entry);
        return entry;
      })
      .catch((err) => {
        console.warn('[Audio] Failed to load/play:', path, err);
        return null;
      });

    sfxPromises.set(path, p);
    return p;
  }

  function preloadDesignAudio(designId = currentDesign) {
    const files = AUDIO_FILES[designId];
    if (!files) return;
    getOrCreateBgmEntry(currentTrack === 'board' ? files.bgmBoard : files.bgmMain);
    Object.entries(files).forEach(([key, val]) => {
      if (key.startsWith('bgm') || key === 'sortingVoice' || !val) return;
      if (typeof val === 'string') loadSfxBuffer(val);
      else if (typeof val === 'object') {
        Object.values(val).forEach((nested) => typeof nested === 'string' && loadSfxBuffer(nested));
      }
    });
  }

  function getDesiredBgmVolume(designId = currentDesign) {
    return BGM_VOLUME_BY_DESIGN[designId] ?? BGM_VOLUME;
  }

  function getOrCreateBgmEntry(path) {
    if (!path) return null;
    if (bgmPlayers.has(path)) return bgmPlayers.get(path);
    const audio = new Audio(encodeAudioPath(path));
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = isMuted ? 0 : getDesiredBgmVolume();
    const entry = { audio, failed: false };
    audio.addEventListener('error', (err) => {
      const code = audio.error && audio.error.code;
      const isMediaFailure = !code || code === 2 || code === 3 || code === 4;
      if (isMediaFailure) entry.failed = true;
      console.warn('[Audio] Failed to load/play:', path, audio.error || err);
      if (activeBgmPath === path) syncBackgroundMusic();
    });
    bgmPlayers.set(path, entry);
    return entry;
  }

  function getDesiredBgmPath() {
    const files = AUDIO_FILES[currentDesign] || AUDIO_FILES.hogwarts;
    return currentTrack === 'board' ? files.bgmBoard : files.bgmMain;
  }

  function pauseAllBgmExcept(keepPath) {
    for (const [path, entry] of bgmPlayers.entries()) {
      if (path !== keepPath && !entry.audio.paused) {
        try { entry.audio.pause(); } catch {}
      }
    }
  }

  function playSfxClip(path, { gain = SFX_BASE_GAIN, maxDuration = null, delaySec = 0, playbackRate = 1, onFallback = null } = {}) {
    if (isMuted) return;
    if (!path) {
      if (typeof onFallback === 'function') onFallback();
      return;
    }

    const safeGain = Math.min(1.35, Math.max(0.05, gain));
    const c = ensureContext();
    const cached = sfxBuffers.get(path);
    if (c && cached && cached.buffer) {
      const startBufferSource = () => {
        if (isMuted) return;
        try {
          const startAt = c.currentTime + Math.max(0, delaySec);
          const offset = Math.min(cached.trimStartSec, Math.max(0, cached.buffer.duration - 0.08));
          const avail = Math.max(0.12, (cached.buffer.duration - offset) / playbackRate);
          const playDur = maxDuration ? Math.min(maxDuration, avail) : avail;

          const fadeInSec = Math.min(0.05, Math.max(0.018, playDur * 0.14));
          const fadeOutSec = Math.min(0.22, Math.max(0.08, playDur * 0.28));
          const fadeStart = Math.max(startAt + fadeInSec + 0.005, startAt + playDur - fadeOutSec);
          const endAt = Math.max(fadeStart + 0.03, startAt + playDur);

          const src = c.createBufferSource();
          src.buffer = cached.buffer;
          src.playbackRate.value = playbackRate;

          const g = c.createGain();
          g.gain.setValueAtTime(0.001, startAt);
          g.gain.linearRampToValueAtTime(safeGain, startAt + fadeInSec);
          g.gain.setValueAtTime(safeGain, fadeStart);
          g.gain.exponentialRampToValueAtTime(0.0005, endAt);

          src.connect(g);
          g.connect(sfxBus);
          src.start(startAt, offset, (endAt - startAt) + 0.04);
        } catch (err) {
          console.warn('[Audio] Failed to load/play:', path, err);
          if (typeof onFallback === 'function') onFallback();
        }
      };

      if (c.state === 'suspended') {
        c.resume().then(startBufferSource).catch((err) => {
          console.warn('[Audio] Failed to load/play:', path, err);
          if (typeof onFallback === 'function') onFallback();
        });
      } else {
        startBufferSource();
      }
      return;
    }

    // Kick off buffer decode for future triggers & play HTMLAudio fallback with smooth volume ramps
    loadSfxBuffer(path);
    try {
      let pool = sfxFallbackPools.get(path);
      if (!pool) {
        pool = [];
        sfxFallbackPools.set(path, pool);
      }
      let el = pool.find((item) => item.paused || item.ended);
      if (!el) {
        if (pool.length < 4) {
          el = new Audio(encodeAudioPath(path));
          el.preload = 'auto';
          el.addEventListener('error', (err) => {
            console.warn('[Audio] Failed to load/play:', path, el.error || err);
          });
          pool.push(el);
        } else {
          el = pool[0];
        }
      }
      const startPlay = () => {
        if (isMuted) return;
        try {
          if (el._fadeTimer) { clearInterval(el._fadeTimer); el._fadeTimer = null; }
          el.pause();
          el.currentTime = 0;
          const targetVol = Math.min(1.0, Math.max(0.08, safeGain));
          el.volume = 0.01;
          el.playbackRate = playbackRate;
          const p = el.play();
          if (p && typeof p.catch === 'function') {
            p.catch((err) => {
              if (!err || err.name !== 'NotAllowedError') {
                console.warn('[Audio] Failed to load/play:', path, err);
              }
              if (typeof onFallback === 'function') onFallback();
            });
          }
          // Smooth HTMLAudio fade-in (0 -> targetVol over ~45ms) and fade-out over final ~160ms
          const startedMs = performance.now();
          el._fadeTimer = setInterval(() => {
            if (el.paused || el.ended) {
              clearInterval(el._fadeTimer);
              el._fadeTimer = null;
              return;
            }
            const elapsed = performance.now() - startedMs;
            const naturalDurMs = (Number.isFinite(el.duration) && el.duration > 0) ? (el.duration * 1000) / playbackRate : 0;
            const activeDurMs = maxDuration ? (naturalDurMs ? Math.min(maxDuration * 1000, naturalDurMs) : maxDuration * 1000) : naturalDurMs;
            if (elapsed < 45) {
              el.volume = Math.max(0.01, targetVol * (elapsed / 45));
            } else if (activeDurMs > 220 && elapsed >= activeDurMs - 160) {
              const rem = Math.max(0, activeDurMs - elapsed);
              el.volume = Math.max(0.005, targetVol * (rem / 160));
              if (rem <= 0) {
                clearInterval(el._fadeTimer);
                el._fadeTimer = null;
                try { el.pause(); } catch {}
              }
            } else {
              el.volume = targetVol;
            }
          }, 20);
        } catch (err) {
          console.warn('[Audio] Failed to load/play:', path, err);
          if (typeof onFallback === 'function') onFallback();
        }
      };
      if (delaySec > 0) setTimeout(startPlay, Math.round(delaySec * 1000));
      else startPlay();
    } catch (err) {
      console.warn('[Audio] Failed to load/play:', path, err);
      if (typeof onFallback === 'function') onFallback();
    }
  }

  function syncBackgroundMusic() {
    const desiredPath = getDesiredBgmPath();
    activeBgmPath = desiredPath;
    pauseAllBgmExcept(desiredPath);

    if (!unlocked || isMuted) {
      pauseAllBgmExcept('');
      clearTimeout(musicLoopTimer);
      musicLoopTimer = null;
      return;
    }

    const entry = getOrCreateBgmEntry(desiredPath);
    if (entry && !entry.failed) {
      entry.audio.volume = getDesiredBgmVolume();
      entry.audio.loop = true;
      clearTimeout(musicLoopTimer);
      musicLoopTimer = null;
      if (entry.audio.paused) {
        const playPromise = entry.audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            if (!err || err.name !== 'NotAllowedError') {
              console.warn('[Audio] Failed to load/play:', desiredPath, err);
            }
            if (!entry.failed) startMusicLoop();
          });
        }
      }
      return;
    }

    startMusicLoop();
  }

  async function unlock() {
    const c = ensureContext();
    preloadDesignAudio(currentDesign);
    const wasUnlocked = unlocked;
    unlocked = true;
    const activeEntry = activeBgmPath ? bgmPlayers.get(activeBgmPath) : null;
    if (!wasUnlocked || (!isMuted && (!activeEntry || activeEntry.audio.paused))) {
      syncBackgroundMusic();
    }
    if (c && c.state === 'suspended') {
      try {
        await c.resume();
        if (!isMuted) {
          const retryEntry = activeBgmPath ? bgmPlayers.get(activeBgmPath) : null;
          if (!retryEntry || retryEntry.audio.paused) syncBackgroundMusic();
        }
      } catch {}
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
    if (isMuted) muteSortingHatVoiceOnly();
    const c = ensureContext();
    if (c && masterGain) masterGain.gain.setTargetAtTime(isMuted ? 0 : 0.94, c.currentTime, 0.08);
    if (!isMuted) unlock();
    syncBackgroundMusic();
    syncMuteUI();
    if (!isMuted && currentDesign === 'hogwarts' && !isSorting && dom.sortingOverlay && !dom.sortingOverlay.hidden) {
      speakSortingHat(isSortingDismissible ? 'manual' : 'initial');
    }
  }

  function playTone(freq, { type = 'sine', startOffset = 0, duration = 0.6, gain = 0.14, bus = 'sfx', slideToFreq = null } = {}) {
    if (isMuted) return;
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    try {
      const safeFreq = Math.max(20, Number(freq) || 220);
      const t = c.currentTime + Math.max(0, startOffset);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(safeFreq, t);
      if (slideToFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideToFreq), t + duration * 0.85);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.018, duration * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.03, duration));
      osc.connect(g);
      g.connect(bus === 'music' ? musicBus : sfxBus);
      osc.start(t);
      osc.stop(t + duration + 0.05);
    } catch {}
  }

  function playFilteredNoise({ startOffset = 0, duration = 0.3, gain = 0.12, freq = 600, freqEnd = 280, filterType = 'bandpass', q = 1.2 } = {}) {
    if (isMuted) return;
    const c = ensureContext();
    if (!c || !sharedNoiseBuffer) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    try {
      const t = c.currentTime + Math.max(0, startOffset);
      const src = c.createBufferSource();
      src.buffer = sharedNoiseBuffer;
      const filter = c.createBiquadFilter();
      filter.type = filterType;
      filter.Q.value = q;
      filter.frequency.setValueAtTime(Math.max(40, freq), t);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.02, duration * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.03, duration));
      src.connect(filter);
      filter.connect(g);
      g.connect(sfxBus);
      src.start(t);
      src.stop(t + duration + 0.05);
    } catch {}
  }

  // Web Audio fallback BGM loops (used only if an MP3 file fails to load)
  const HP_MAIN_SEQ = [493.88, 659.25, 783.99, 739.99, 659.25, 987.77, 880.0, 739.99, 0, 0];
  const HP_BOARD_SEQ = [587.33, 659.25, 698.46, 880.0, 783.99, 698.46, 659.25, 587.33, 0, 0];
  const WK_FALLBACK_SEQ = [207.65, 261.63, 311.13, 392.0, 174.61, 207.65, 261.63, 349.23, 0, 0];
  const SD_FALLBACK_SEQ = [293.66, 369.99, 440.0, 587.33, 392.0, 493.88, 587.33, 440.0, 0, 0];

  function scheduleNextMusicStep() {
    if (!unlocked || isMuted) return;
    const activeEntry = bgmPlayers.get(activeBgmPath);
    if (activeEntry && !activeEntry.failed && !activeEntry.audio.paused) return;

    let seq = currentTrack === 'board' ? HP_BOARD_SEQ : HP_MAIN_SEQ;
    let toneType = currentTrack === 'board' ? 'triangle' : 'sine';
    let stepMs = 520;
    let noteGain = 0.075;

    if (currentDesign === 'who-knows') {
      seq = WK_FALLBACK_SEQ;
      toneType = 'sine';
      stepMs = 680;
      noteGain = 0.065;
    } else if (currentDesign === 'slow-dance') {
      seq = SD_FALLBACK_SEQ;
      toneType = 'triangle';
      stepMs = 620;
      noteGain = 0.06;
    }

    const freq = seq[stepIndex % seq.length];
    stepIndex += 1;
    if (freq > 0) {
      playTone(freq, { type: toneType, duration: 0.72, gain: noteGain, bus: 'music' });
    }
    musicLoopTimer = setTimeout(scheduleNextMusicStep, stepMs);
  }

  function startMusicLoop() {
    clearTimeout(musicLoopTimer);
    if (unlocked && !isMuted) scheduleNextMusicStep();
  }

  function setMusicTrack(trackName) {
    if (currentTrack === trackName) return;
    currentTrack = trackName;
    stepIndex = 0;
    preloadDesignAudio(currentDesign);
    syncBackgroundMusic();
  }

  function setDesign(designId) {
    if (!DESIGN_THEMES[designId]) return;
    if (designId !== 'hogwarts') stopSortingHatVoice({ clearCaption: true });
    currentDesign = designId;
    stepIndex = 0;
    preloadDesignAudio(currentDesign);
    syncBackgroundMusic();
  }

  function playButtonClick() {
    unlock();
    if (currentDesign === 'hogwarts') {
      playTone(320, { type: 'triangle', duration: 0.08, gain: 0.08 });
      return;
    }
    const files = AUDIO_FILES[currentDesign];
    if (files && files.button) {
      playSfxClip(files.button, {
        gain: 0.56,
        maxDuration: 0.42,
        onFallback: () => playTone(currentDesign === 'who-knows' ? 880 : 620, { type: 'sine', duration: 0.055, gain: 0.1, slideToFreq: 420 }),
      });
    }
  }

  function playButterflyFlap({ gain = AUDIO_GAIN_CONFIG['slow-dance'].butterfly, maxDuration = 3.2 } = {}) {
    unlock();
    const files = AUDIO_FILES['slow-dance'];
    if (files && files.butterfly) {
      playSfxClip(files.butterfly, {
        gain,
        maxDuration,
        onFallback: () => playFilteredNoise({ duration: 0.45, gain: 0.14, freq: 900, freqEnd: 1600 }),
      });
    }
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
        playButtonClick();
      });
    },
    unlock,
    setMusicTrack,
    setDesign,
    playButtonClick,
    playButterfly: playButterflyFlap,
    playButterflyFlap,
    speakSortingHat,
    playSortingLineAndWait,
    stopSortingHatVoice,
    clearSortingOverlayGestureRetry,
    setSortingVoiceCaption,
    resolveSortingVoiceEntry,
    waitForActiveSortingIntroIfPlaying,
    getSortingCutsceneToken,
    playDiceRoll(houseId = state.house) {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if (currentDesign === 'hogwarts' && files && files.diceByHouse) {
        const housePath = files.diceByHouse[houseId] || files.diceByHouse.gryffindor;
        playSfxClip(housePath, {
          gain: 0.68,
          maxDuration: 1.95,
          onFallback: () => {
            [0.05, 0.3, 0.6, 1.0].forEach((o, i) => playTone(230 + i * 40, { type: 'triangle', startOffset: o, duration: 0.08, gain: 0.08 }));
            playFilteredNoise({ startOffset: 0.05, duration: 1.2, gain: 0.09, freq: 420, freqEnd: 1200 });
          },
        });
        return;
      }
      if (files && files.dice) {
        playSfxClip(files.dice, {
          gain: 0.68,
          maxDuration: 1.95,
          onFallback: () => {
            [0.05, 0.3, 0.6, 1.0].forEach((o, i) => playTone(220 + i * 35, { type: 'triangle', startOffset: o, duration: 0.06, gain: 0.1 }));
          },
        });
      }
    },
    playPickedOption() {
      unlock();
      const files = AUDIO_FILES[currentDesign] || AUDIO_FILES.hogwarts;
      const pickedPath = files && files.pickedOption;
      if (pickedPath) {
        const boostedGain = currentDesign === 'hogwarts' ? 1.22 : 1.04;
        playSfxClip(pickedPath, {
          gain: boostedGain,
          maxDuration: 2.6,
          onFallback: () => playTone(587.33, { type: 'sine', duration: 0.45, gain: 0.16 }),
        });
      }
    },
    playOwl() {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if (currentDesign === 'hogwarts' && files && files.owl) {
        playSfxClip(files.owl, {
          gain: 0.72,
          maxDuration: 2.8,
          onFallback: () => playTone(520, { type: 'sine', startOffset: 0.25, duration: 0.42, gain: 0.14, slideToFreq: 430 }),
        });
        return;
      }
      if (currentDesign === 'who-knows' && files && files.envelope) {
        playSfxClip(files.envelope, { gain: 0.66, maxDuration: 2.3 });
        return;
      }
      if (currentDesign === 'slow-dance') {
        playButterflyFlap({ maxDuration: 2.8 });
      }
    },
    playTrain() {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if (currentDesign === 'hogwarts' && files && files.train) {
        playSfxClip(files.train, {
          gain: 0.68,
          maxDuration: 3.35,
          onFallback: () => playTone(293.66, { type: 'sawtooth', startOffset: 0.35, duration: 0.8, gain: 0.08 }),
        });
        return;
      }
      if (currentDesign === 'who-knows' && files && files.car) {
        playSfxClip(files.car, {
          gain: 0.64,
          maxDuration: 3.35,
          onFallback: () => playTone(112, { type: 'sawtooth', startOffset: 0.35, duration: 1.4, gain: 0.08, slideToFreq: 78 }),
        });
        return;
      }
      if (currentDesign === 'slow-dance') {
        playButterflyFlap({ maxDuration: 3.35 });
      }
    },
    playLetterOpen() {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if ((currentDesign === 'hogwarts' || currentDesign === 'who-knows') && files && files.envelope) {
        playSfxClip(files.envelope, { gain: 0.66, maxDuration: 1.4 });
        return;
      }
      if (currentDesign === 'slow-dance' && files) {
        if (files.envelope1) playSfxClip(files.envelope1, { gain: 0.6, maxDuration: 1.6 });
        if (files.envelope2) playSfxClip(files.envelope2, { gain: 0.56, delaySec: 0.14, maxDuration: 1.6 });
      }
    },
    playLetterClose() {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if ((currentDesign === 'hogwarts' || currentDesign === 'who-knows') && files && files.envelope) {
        playSfxClip(files.envelope, { gain: 0.62, maxDuration: 0.95, playbackRate: 1.08 });
        return;
      }
      if (currentDesign === 'slow-dance' && files && files.envelope2) {
        playSfxClip(files.envelope2, { gain: 0.58, maxDuration: 0.95 });
      }
    },
    playEnvelopeInsert() {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if ((currentDesign === 'hogwarts' || currentDesign === 'who-knows') && files && files.envelope) {
        playSfxClip(files.envelope, { gain: 0.64, maxDuration: 0.95 });
        return;
      }
      if (currentDesign === 'slow-dance') {
        playButterflyFlap({ maxDuration: 2.8 });
      }
    },
    playEnvelopeCloseFlap() {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if ((currentDesign === 'hogwarts' || currentDesign === 'who-knows') && files && files.envelope) {
        playSfxClip(files.envelope, { gain: 0.64, maxDuration: 0.95, playbackRate: 0.96 });
        return;
      }
      if (currentDesign === 'slow-dance' && files && files.envelope1) {
        playSfxClip(files.envelope1, { gain: 0.58, maxDuration: 0.9 });
      }
    },
    playWaxStamp() {
      unlock();
      const files = AUDIO_FILES[currentDesign];
      if ((currentDesign === 'hogwarts' || currentDesign === 'who-knows') && files && files.envelope) {
        playSfxClip(files.envelope, { gain: 0.64, maxDuration: 0.85, playbackRate: 1.05 });
        return;
      }
      if (currentDesign === 'slow-dance' && files && files.envelope2) {
        playSfxClip(files.envelope2, { gain: 0.58, maxDuration: 0.95 });
      }
    },
  };
})();

function speakSortingHat(context, houseKey = '', houseName = '') {
  return audioEngine.speakSortingHat(context, houseKey, houseName);
}

function stopSortingHatVoice(opts) {
  return audioEngine.stopSortingHatVoice(opts);
}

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

// House Theme, Design Theme & Sorting Hat
function getActiveDesignTheme() {
  return DESIGN_THEMES[state.designTheme] || DESIGN_THEMES.hogwarts;
}

function updateDiceFaceLabels(theme) {
  if (!dom.diceCube || !theme || !Array.isArray(theme.faces)) return;
  theme.faces.forEach((faceMeta, index) => {
    const el = dom.diceCube.querySelector(`.face-${index + 1}`);
    if (!el) return;
    const numEl = el.querySelector('.face-numeral');
    const capEl = el.querySelector('.face-caption');
    if (numEl) numEl.textContent = faceMeta.numeral;
    if (capEl) capEl.textContent = faceMeta.caption;
  });
}

function applyDesignTheme(designId, skipCloudPush = false) {
  const theme = DESIGN_THEMES[designId] ? DESIGN_THEMES[designId] : DESIGN_THEMES.hogwarts;
  state.designTheme = theme.id;
  syncActiveBucketToRoot();

  document.documentElement.setAttribute('data-design', theme.id);
  if (dom.designThemeLabel) dom.designThemeLabel.textContent = theme.shortLabel;
  if (dom.houseBtn) dom.houseBtn.hidden = !theme.hasHouses;

  if (!theme.hasHouses && !dom.sortingOverlay.hidden && !isSorting) {
    closeSortingHatOverlayImmediately();
  }

  if (theme.hasHouses) {
    const house = HOUSES[state.house] || HOUSES.gryffindor;
    dom.brandTitle.textContent = house.title;
    dom.brandEyebrow.textContent = house.eyebrow;
    dom.brandCrestGlyph.setAttribute('d', house.glyph);
    dom.houseBtnLabel.textContent = house.name;
    document.title = house.title;
  } else {
    dom.brandTitle.textContent = theme.brandTitle;
    dom.brandEyebrow.textContent = theme.brandEyebrow;
    document.title = theme.brandTitle;
  }

  if (dom.introCopyText) dom.introCopyText.textContent = theme.introCopy;
  if (dom.totalRollsLabel) dom.totalRollsLabel.textContent = theme.totalRollsLabel;
  if (dom.boardNavBtn) dom.boardNavBtn.title = theme.boardNavTitle;
  if (dom.bulletinEyebrow) dom.bulletinEyebrow.textContent = theme.boardEyebrow;
  if (dom.boardSwitcherLabel) dom.boardSwitcherLabel.textContent = theme.boardSwitcherLabel;
  if (dom.boardFullTitle) dom.boardFullTitle.textContent = theme.boardFullTitle;
  if (dom.boardFullCopy) dom.boardFullCopy.textContent = theme.boardFullCopy;
  if (dom.createNewBoardBtn) dom.createNewBoardBtn.textContent = theme.newBoardBtn;
  if (dom.composerSubtitle) dom.composerSubtitle.textContent = theme.composerSubtitle;
  if (dom.composerSubmitBtn) dom.composerSubmitBtn.textContent = theme.composerSubmit;
  if (dom.letterSealHint) dom.letterSealHint.textContent = theme.sealHint;
  if (dom.revealHintText) dom.revealHintText.textContent = theme.revealHint;
  if (dom.siteFooterText) dom.siteFooterText.innerHTML = `${theme.footerText} <span aria-hidden="true">✦</span>`;

  if (!isAnimating) {
    dom.statusText.textContent = theme.statusIdle;
  }
  const onBoard = !dom.bulletinView.hidden;
  if (dom.boardNavLabel) dom.boardNavLabel.textContent = onBoard ? 'Dice' : theme.boardNavLabel;

  updateDiceFaceLabels(theme);
  if (dom.designChoiceGrid) {
    dom.designChoiceGrid.querySelectorAll('[data-pick-design]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.pickDesign === theme.id);
    });
  }

  audioEngine.setDesign(theme.id);
  saveState(skipCloudPush);
  syncModeUI();
  updateMetaUI();
  renderArchive();
  renderEndlessList();
  renderBulletinBoard();
}

function applyHouseDesign(houseId, skipCloudPush = false) {
  const house = HOUSES[houseId] || HOUSES.gryffindor;
  state.house = house.id;
  document.documentElement.setAttribute('data-house', house.id);
  if (getActiveDesignTheme().hasHouses) {
    dom.brandTitle.textContent = house.title;
    dom.brandEyebrow.textContent = house.eyebrow;
    dom.brandCrestGlyph.setAttribute('d', house.glyph);
    dom.houseBtnLabel.textContent = house.name;
    document.title = house.title;
  }
  saveState(skipCloudPush);
  highlightCurrentHouseChoice();
}

function closeSortingHatOverlayImmediately() {
  audioEngine.stopSortingHatVoice({ clearCaption: true });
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

function openSortingHatOverlay({ allowClose = false, mode = 'initial' } = {}) {
  if (isSorting) return;
  if (state.designTheme !== 'hogwarts') return;
  if (!dom.sortingOverlay.hidden) return;
  isSortingDismissible = Boolean(allowClose);
  if (dom.sortingCloseX) dom.sortingCloseX.hidden = !isSortingDismissible;
  highlightCurrentHouseChoice();
  dom.sortingOverlay.classList.remove('is-talking', 'is-deliberating', 'is-revealing', 'is-fading-out', 'is-open');
  dom.sortingOverlay.removeAttribute('data-sorting-reveal');
  dom.sortingSpeech.classList.remove('is-swapping');
  dom.sortingTitle.textContent = 'The Sorting Hat';
  dom.sortingSpeech.textContent = 'Choose the house common room you would like to sit in today. Your letters, archive, and messages will stay safe.';
  if (!dom.sortingOverlay.hasAttribute('tabindex')) dom.sortingOverlay.setAttribute('tabindex', '-1');
  dom.sortingOverlay.style.outline = 'none';
  dom.sortingOverlay.hidden = false;
  document.body.classList.add('app-is-veiled');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => dom.sortingOverlay.classList.add('is-open'));
  dom.sortingOverlay.focus({ preventScroll: true });
  audioEngine.speakSortingHat(mode);
}

async function setSpeechTextImmediateFade(text) {
  dom.sortingSpeech.classList.add('is-swapping');
  await wait(prefersReducedMotion() ? 120 : Math.min(260, CUTSCENE_TIMINGS.hatLineFadeMs));
  dom.sortingSpeech.textContent = text;
  dom.sortingSpeech.classList.remove('is-swapping');
}

async function handleHouseSelection(houseId) {
  if (isSorting || !HOUSES[houseId]) return;
  isSorting = true;
  audioEngine.clearSortingOverlayGestureRetry();
  audioEngine.unlock();
  dom.sortingOverlay.classList.add('is-talking');
  dom.sortingTitle.textContent = 'The Sorting Hat Speaks';
  const token = audioEngine.getSortingCutsceneToken();

  // 1. Finish speaking any active intro/change line completely before pre-reveal
  await audioEngine.waitForActiveSortingIntroIfPlaying();
  if (audioEngine.getSortingCutsceneToken() !== token || dom.sortingOverlay.hidden || state.designTheme !== 'hogwarts') {
    isSorting = false;
    return;
  }

  audioEngine.setSortingVoiceCaption('');
  const lines = HOUSES[houseId].hatLines;
  const sv = AUDIO_FILES.hogwarts && AUDIO_FILES.hogwarts.sortingVoice;
  const preRevealClips = (sv && sv.preReveal && Array.isArray(sv.preReveal[houseId])) ? sv.preReveal[houseId] : [];
  const revealPath = (sv && sv.reveal && sv.reveal[houseId]) ? sv.reveal[houseId] : '';

  // 2. Play EVERY pre-reveal clip strictly in order (short opener first, longer trait line second)
  dom.sortingOverlay.classList.add('is-deliberating');
  dom.sortingOverlay.classList.remove('is-revealing');
  dom.sortingOverlay.removeAttribute('data-sorting-reveal');
  for (let idx = 0; idx < preRevealClips.length; idx++) {
    const clipPath = preRevealClips[idx];
    const speechLine = lines[idx] || lines[0] || '';
    await setSpeechTextImmediateFade(speechLine);
    if (audioEngine.getSortingCutsceneToken() !== token || dom.sortingOverlay.hidden || state.designTheme !== 'hogwarts') {
      isSorting = false;
      return;
    }
    const stepRes = await audioEngine.playSortingLineAndWait(clipPath, {
      fallbackMs: idx === 0 ? 2400 : 3800,
      padMs: 280,
      mode: 'preReveal',
      token,
    });
    if ((stepRes && stepRes.aborted) || audioEngine.getSortingCutsceneToken() !== token || dom.sortingOverlay.hidden || state.designTheme !== 'hogwarts') {
      isSorting = false;
      return;
    }
  }
  dom.sortingOverlay.classList.remove('is-deliberating');

  // 3. House reveal: trigger crest/color burst right as "Better be..." plays and wait until finished
  const revealText = lines[lines.length - 1];
  const revealCaption = `Better be... ${HOUSES[houseId].name}!`;
  dom.sortingOverlay.classList.add('is-revealing');
  dom.sortingOverlay.setAttribute('data-sorting-reveal', houseId);
  const cardEl = dom.sortingOverlay.querySelector('.sorting-card');
  if (cardEl) {
    const r = cardEl.getBoundingClientRect();
    emberSystem.burst(r.left + r.width / 2, r.top + r.height * 0.34, 34);
  }
  await setSpeechTextImmediateFade(revealText);
  if (audioEngine.getSortingCutsceneToken() !== token || dom.sortingOverlay.hidden || state.designTheme !== 'hogwarts') {
    isSorting = false;
    return;
  }
  const revRes = await audioEngine.playSortingLineAndWait(revealPath, {
    fallbackMs: 2800,
    padMs: 320,
    caption: revealCaption,
    mode: 'reveal',
    token,
  });
  if ((revRes && revRes.aborted) || audioEngine.getSortingCutsceneToken() !== token || dom.sortingOverlay.hidden || state.designTheme !== 'hogwarts') {
    isSorting = false;
    return;
  }

  dom.sortingOverlay.classList.remove('is-open');
  dom.sortingOverlay.classList.add('is-fading-out');
  await wait(prefersReducedMotion() ? 220 : CUTSCENE_TIMINGS.hatSceneFadeOutMs);
  audioEngine.stopSortingHatVoice({ clearCaption: true });
  dom.sortingOverlay.hidden = true;
  dom.sortingOverlay.classList.remove('is-talking', 'is-deliberating', 'is-revealing', 'is-fading-out');
  dom.sortingOverlay.removeAttribute('data-sorting-reveal');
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
  audioEngine.stopSortingHatVoice({ clearCaption: true });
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
  if (!isAnimating && getActiveDesignTheme().hasHouses) {
    audioEngine.unlock();
    openSortingHatOverlay({ allowClose: true, mode: 'manual' });
  }
});

// Special Design Picker Modal & Mobile Header Dropdown
function closeMobileUtilityMenu() {
  if (!dom.headerUtilityMenu || !dom.mobileMenuBtn) return;
  dom.headerUtilityMenu.classList.remove('is-open');
  dom.mobileMenuBtn.setAttribute('aria-expanded', 'false');
}

if (dom.mobileMenuBtn && dom.headerUtilityMenu) {
  dom.mobileMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = !dom.headerUtilityMenu.classList.contains('is-open');
    dom.headerUtilityMenu.classList.toggle('is-open', willOpen);
    dom.mobileMenuBtn.setAttribute('aria-expanded', String(willOpen));
  });
}

function openDesignPickerModal() {
  if (!dom.designPickerModal) return;
  if (dom.designChoiceGrid) {
    dom.designChoiceGrid.querySelectorAll('[data-pick-design]').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.pickDesign === state.designTheme);
    });
  }
  dom.designPickerModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeDesignPickerModal() {
  if (!dom.designPickerModal || dom.designPickerModal.hidden) return;
  dom.designPickerModal.hidden = true;
  document.body.style.overflow = '';
}

if (dom.designThemeBtn) dom.designThemeBtn.addEventListener('click', openDesignPickerModal);
if (dom.designPickerCloseX) dom.designPickerCloseX.addEventListener('click', closeDesignPickerModal);
if (dom.designPickerModal) {
  dom.designPickerModal.addEventListener('click', (e) => {
    if (e.target === dom.designPickerModal) closeDesignPickerModal();
  });
}
if (dom.designChoiceGrid) {
  dom.designChoiceGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-design]');
    if (!btn) return;
    const picked = btn.dataset.pickDesign;
    closeDesignPickerModal();
    applyDesignTheme(picked);
    if (picked === 'hogwarts' && !state.houseChosen) {
      openSortingHatOverlay({ allowClose: false });
    }
  });
}

function closeBoardEditDropdown() {
  if (!dom.boardEditDropdown || !dom.boardEditMenuBtn) return;
  dom.boardEditDropdown.hidden = true;
  dom.boardEditMenuBtn.setAttribute('aria-expanded', 'false');
}

if (dom.boardEditMenuBtn && dom.boardEditDropdown) {
  dom.boardEditMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = dom.boardEditDropdown.hidden;
    dom.boardEditDropdown.hidden = !willOpen;
    dom.boardEditMenuBtn.setAttribute('aria-expanded', String(willOpen));
  });
}

document.addEventListener('click', (e) => {
  if (dom.headerUtilityMenu && dom.headerUtilityMenu.classList.contains('is-open')) {
    if (!e.target.closest('.header-utility-wrap')) closeMobileUtilityMenu();
  }
  if (dom.boardEditDropdown && !dom.boardEditDropdown.hidden) {
    if (!e.target.closest('.board-edit-menu-wrap')) closeBoardEditDropdown();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeMobileUtilityMenu();
  closeBoardEditDropdown();
  closeDesignPickerModal();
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

// Dice & Lesson / Song Logic
function findItemById(itemId) {
  return (
    LESSONS.find((l) => l.id === itemId) ||
    WHO_KNOWS_SONGS.find((l) => l.id === itemId) ||
    SLOW_DANCE_SONGS.find((l) => l.id === itemId) ||
    null
  );
}

function findGroupMeta(bookId, designId = state.designTheme) {
  const { groups } = getActiveCatalog(designId);
  return groups.find((g) => g.id === bookId) || BOOKS.find((g) => g.id === bookId) || WHO_KNOWS_ALBUMS.find((g) => g.id === bookId) || SLOW_DANCE_ALBUMS.find((g) => g.id === bookId) || null;
}

let pendingPoolReshuffleNotice = false;

function stripEmDash(str) {
  return String(str || '').replace(/\s*—\s*/g, ', ');
}

function ensureThemePoolIfExhausted(items) {
  if (!Array.isArray(state.seenVariantKeys)) state.seenVariantKeys = [];
  const seenSet = new Set(state.seenVariantKeys);
  const hasAnyUnseen = items.some((lesson) => lesson.batches.some((_, idx) => !seenSet.has(`${lesson.id}:${idx}`)));
  if (!hasAnyUnseen && items.length > 0) {
    state.seenVariantKeys = [];
    pendingPoolReshuffleNotice = true;
    return new Set();
  }
  return seenSet;
}

function pickNextLesson() {
  const { items } = getActiveCatalog();
  const seenSet = ensureThemePoolIfExhausted(items);
  const hardBlocked = new Set(state.recentLessonIds.slice(0, ANTI_REPEAT_CONFIG.hardExcludeLast));
  const lessonHasUnseen = (l) => l.batches.some((_, idx) => !seenSet.has(`${l.id}:${idx}`));

  const unopenedRemaining = state.mode === 'normal'
    ? items.filter((l) => !state.discoveredIds.includes(l.id))
    : [];
  const unopenedWithUnseen = unopenedRemaining.filter(lessonHasUnseen);

  let pool = state.mode === 'endless'
    ? items.filter(lessonHasUnseen)
    : (unopenedWithUnseen.length > 0
        ? unopenedWithUnseen
        : (unopenedRemaining.length > 0 ? unopenedRemaining : items.filter(lessonHasUnseen)));

  if (!pool.length) pool = items;

  const nonHardBlocked = pool.filter((l) => !hardBlocked.has(l.id));
  const activePool = nonHardBlocked.length > 0 ? nonHardBlocked : pool;

  const candidates = activePool.map((lesson) => {
    let weight = state.designTheme === 'hogwarts' ? (ANTI_REPEAT_CONFIG.bookRarityBoost[lesson.book] ?? 1.0) : 1.0;
    if (state.mode === 'normal' && unopenedRemaining.length > 0 && !state.discoveredIds.includes(lesson.id)) {
      weight *= 2.4;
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
  if (!Array.isArray(state.seenVariantKeys)) state.seenVariantKeys = [];
  const seenSet = new Set(state.seenVariantKeys);
  const allIndices = lesson.batches.map((_, i) => i);
  const unseenIndices = allIndices.filter((i) => !seenSet.has(`${lesson.id}:${i}`));

  let chosen;
  if (unseenIndices.length > 0) {
    if (state.mode === 'normal') {
      const preferred = unseenIndices.filter((i) => `${lesson.id}:${i}` !== state.lastEndlessCombo);
      chosen = preferred.length ? preferred[0] : unseenIndices[0];
    } else {
      const preferred = unseenIndices.filter((i) => `${lesson.id}:${i}` !== state.lastEndlessCombo);
      const pool = preferred.length ? preferred : unseenIndices;
      chosen = pool[Math.floor(Math.random() * pool.length)];
    }
  } else {
    const preferred = allIndices.filter((i) => `${lesson.id}:${i}` !== state.lastEndlessCombo);
    const pool = preferred.length ? preferred : allIndices;
    chosen = pool[Math.floor(Math.random() * pool.length)];
  }
  state.lastEndlessCombo = `${lesson.id}:${chosen}`;
  return chosen;
}

function formatTimeNow() {
  try { return new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }) + ' PHT'; }
  catch { return ''; }
}

function recordRoll(lesson, batchIndex, recipientName, signOff) {
  const { items } = getActiveCatalog();
  state.totalRolls += 1;
  state.recentLessonIds = [lesson.id, ...state.recentLessonIds.filter((id) => id !== lesson.id)].slice(0, 12);
  state.recentBooks = [lesson.book, ...state.recentBooks].slice(0, 6);
  if (!Array.isArray(state.seenVariantKeys)) state.seenVariantKeys = [];
  const variantKey = `${lesson.id}:${batchIndex}`;
  if (!state.seenVariantKeys.includes(variantKey)) state.seenVariantKeys.push(variantKey);
  if (!state.discoveredBatches || typeof state.discoveredBatches !== 'object') state.discoveredBatches = {};

  if (state.mode === 'normal') {
    const had = state.discoveredIds.includes(lesson.id);
    if (!had) {
      state.discoveredIds.push(lesson.id);
      state.discoveredBatches[lesson.id] = batchIndex;
    }
    if (state.discoveredIds.length === items.length) {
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

async function spinDieToBookCutscene(faceNumber) {
  const safeFace = FACE_ROTATIONS[faceNumber] ? faceNumber : 1;
  const target = FACE_ROTATIONS[safeFace];
  if (prefersReducedMotion()) {
    dom.diceCube.style.transition = 'transform 0.3s ease';
    dom.diceCube.style.transform = `rotateX(${target.x}deg) rotateY(${target.y}deg)`;
    currentSpin = { ...target };
    dom.diceCube.setAttribute('data-face', String(safeFace));
    await wait(320);
    return;
  }
  const dx = ((target.x - (((currentSpin.x % 360) + 360) % 360)) % 360 + 360) % 360;
  const dy = ((target.y - (((currentSpin.y % 360) + 360) % 360)) % 360 + 360) % 360;
  currentSpin = { x: currentSpin.x + 360 + dx, y: currentSpin.y + 360 + dy };
  dom.diceCube.style.transition = `transform ${CUTSCENE_TIMINGS.diceRollMs}ms cubic-bezier(0.22, 0.78, 0.28, 1)`;
  dom.diceCube.style.transform = `rotateX(${currentSpin.x}deg) rotateY(${currentSpin.y}deg)`;
  await wait(CUTSCENE_TIMINGS.diceRollMs);
  dom.diceCube.setAttribute('data-face', String(safeFace));
}

async function showLessonRevealCutscene(chosenLesson, bookMeta) {
  const theme = getActiveDesignTheme();
  dom.revealBookText.textContent = bookMeta ? bookMeta.title : '';
  dom.revealLessonText.textContent = chosenLesson.lesson;
  if (dom.revealHintText) dom.revealHintText.textContent = theme.revealHint;
  dom.lessonRevealOverlay.classList.remove('is-visible', 'is-fading-out');
  dom.lessonRevealOverlay.hidden = false;
  void dom.lessonRevealOverlay.offsetWidth;
  dom.lessonRevealOverlay.classList.add('is-visible');
  audioEngine.playPickedOption();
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
  const theme = getActiveDesignTheme();
  audioEngine.unlock();
  dom.rollBtn.disabled = true;
  dom.rollBtnLabel.textContent = 'Rolling the Die...';
  dom.statusText.classList.add('is-excited');
  dom.statusText.textContent = theme.statusRolling;

  const chosenLesson = pickNextLesson();
  const bookMeta = findGroupMeta(chosenLesson.book);
  const batchIndex = chooseBatchIndexForLesson(chosenLesson);
  const recipientName = pickRandomRecipientName();
  const signOff = pickRandomSignOff();

  const c = getDiceCenter();
  emberSystem.burst(c.x, c.y, 26);
  dom.diceArena.classList.remove('is-rolling');
  void dom.diceArena.offsetWidth;
  dom.diceArena.classList.add('is-rolling');
  audioEngine.playDiceRoll(state.house);

  await spinDieToBookCutscene(chosenLesson.face || chosenLesson.book);
  dom.diceArena.classList.remove('is-rolling');
  emberSystem.burst(getDiceCenter().x, getDiceCenter().y, 34);

  recordRoll(chosenLesson, batchIndex, recipientName, signOff);
  dom.statusText.textContent = `${chosenLesson.lesson}.`;
  dom.rollBtnLabel.textContent = theme.hasHouses ? 'Revealing Lesson...' : 'Revealing Track...';
  await wait(prefersReducedMotion() ? 200 : CUTSCENE_TIMINGS.afterLandPauseMs);
  await showLessonRevealCutscene(chosenLesson, bookMeta);

  dom.rollBtnLabel.textContent = theme.rollDeliveringLabel;
  dom.statusText.textContent = theme.statusDelivery(recipientName);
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
  const theme = getActiveDesignTheme();
  const bookMeta = findGroupMeta(lesson.book);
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
  dom.letterPostmark.textContent = stripEmDash(`${theme.postmark} • ${postmarkEvent} • #${letterNumber || state.totalRolls || 1}`);

  dom.letterBody.innerHTML = '';
  const sal = document.createElement('p');
  sal.className = 'letter-salutation';
  sal.textContent = stripEmDash(pickHouseGreeting(recipientName, state.house));
  dom.letterBody.appendChild(sal);

  if (specialEvent) {
    for (const text of specialEvent.paragraphs) {
      const p = document.createElement('p'); p.textContent = stripEmDash(text); dom.letterBody.appendChild(p);
    }
    const tieIn = document.createElement('p'); tieIn.textContent = stripEmDash(adaptTimeWord(baseContent.paragraphs[0], ctx));
    dom.letterBody.appendChild(tieIn);
    dom.letterQuote.textContent = stripEmDash(specialEvent.quote);
  } else {
    const timeLine = document.createElement('p');
    timeLine.textContent = stripEmDash(ctx.dayNote ? `${ctx.timeOpening} ${ctx.dayNote}` : ctx.timeOpening);
    dom.letterBody.appendChild(timeLine);
    for (const text of baseContent.paragraphs) {
      const p = document.createElement('p'); p.textContent = stripEmDash(adaptTimeWord(text, ctx)); dom.letterBody.appendChild(p);
    }
    dom.letterQuote.textContent = stripEmDash(adaptTimeWord(baseContent.quote, ctx));
  }
  dom.letterSignoff.textContent = stripEmDash(signOffText);
  dom.letterModal.classList.remove('is-closing');
  dom.letterModal.hidden = false;
  document.body.style.overflow = 'hidden';
  audioEngine.playLetterOpen();
  requestAnimationFrame(() => dom.letterCloseBtn.focus({ preventScroll: true }));
}

function closeLetterModal() {
  if (dom.letterModal.hidden || dom.letterModal.classList.contains('is-closing')) return;
  audioEngine.playLetterClose();
  const theme = getActiveDesignTheme();
  const finishClose = () => {
    dom.letterModal.hidden = true;
    dom.letterModal.classList.remove('is-closing');
    document.body.style.overflow = '';
    if (pendingCompletionCheck && state.mode === 'normal') {
      pendingCompletionCheck = false;
      openCompletionModal();
      return;
    }
    if (pendingPoolReshuffleNotice) {
      pendingPoolReshuffleNotice = false;
      dom.statusText.textContent = 'You read every unique message in this world, so a fresh reshuffled cycle has started.';
    } else {
      dom.statusText.textContent = theme.statusAfterClose;
    }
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
  const theme = getActiveDesignTheme();
  const { items } = getActiveCatalog();
  dom.completionCopy.textContent = `You have opened all ${items.length} ${theme.itemNounPlural} in Batch ${state.batchNumber + 1}. Choose if you want to reset with a fresh new batch of letters or enter Endless Mode.`;
  dom.completionModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeCompletionModal() {
  dom.completionModal.hidden = true;
  document.body.style.overflow = '';
  dom.rollBtn.focus({ preventScroll: true });
}

dom.completionResetBtn.addEventListener('click', () => {
  state.discoveredIds = []; state.discoveredBatches = {}; state.recentLessonIds = []; state.recentBooks = [];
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
  state.discoveredIds = []; state.discoveredBatches = {}; state.recentLessonIds = []; state.recentBooks = [];
  state.batchNumber += 1; state.mode = 'normal';
  saveState(); syncModeUI(); updateMetaUI(); renderArchive();
}

dom.backToNormalBtn.addEventListener('click', switchBackToNormalMode);
dom.endlessToNormalLink.addEventListener('click', switchBackToNormalMode);

function updateMetaUI() {
  const theme = getActiveDesignTheme();
  const { items } = getActiveCatalog();
  dom.totalRolls.textContent = String(state.totalRolls);
  dom.discoveredBadge.textContent = `${state.discoveredIds.length}/${items.length}`;
  dom.endlessCountBadge.textContent = String(state.endlessHistory.length);
  dom.archiveTitle.textContent = theme.archiveHeading(state.batchNumber + 1);
  if (dom.archiveSubtitle) dom.archiveSubtitle.textContent = theme.archiveSubtitle(items.length);
  if (state.recentLessonIds.length > 0) {
    const last = findItemById(state.recentLessonIds[0]);
    if (last) { dom.lastRollMeta.textContent = `${theme.lastRollPrefix}: ${last.lesson}`; return; }
  }
  dom.lastRollMeta.textContent = `${items.length} ${theme.itemNounPlural} waiting`;
}

function renderArchive() {
  const theme = getActiveDesignTheme();
  const { groups, items } = getActiveCatalog();
  dom.archiveGrid.innerHTML = '';
  for (const book of groups) {
    const bookLessons = items.filter((l) => l.book === book.id);
    const unlockedCount = bookLessons.filter((l) => state.discoveredIds.includes(l.id)).length;
    const card = document.createElement('div');
    card.className = 'film-card';
    card.innerHTML = `<div class="film-card-head"><span class="film-card-label">${book.title}</span><span class="film-card-count">${unlockedCount}/${bookLessons.length}</span></div>`;
    const list = document.createElement('ul');
    list.className = 'film-lesson-list';
    for (const lesson of bookLessons) {
      const li = document.createElement('li');
      const unlocked = state.discoveredIds.includes(lesson.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `film-lesson-item${unlocked ? ' is-unlocked' : ''}`;
      btn.disabled = !unlocked;
      btn.innerHTML = `<span>${unlocked ? lesson.lesson : theme.unopenedLabel}</span><span class="lesson-status-dot"></span>`;
      if (unlocked) {
        const storedBatch = (state.discoveredBatches && Number.isFinite(state.discoveredBatches[lesson.id]))
          ? state.discoveredBatches[lesson.id]
          : (state.batchNumber % lesson.batches.length);
        btn.addEventListener('click', () => openLetterModal(lesson, storedBatch, btn));
      }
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
    const lesson = findItemById(entry.lessonId);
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
  state.discoveredIds = []; state.discoveredBatches = {}; state.recentLessonIds = []; state.recentBooks = [];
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

function getBoardDisplayName(board, theme = getActiveDesignTheme()) {
  if (!board || !board.name) return theme.boardDefaultName;
  if (board.name === 'My Quiet Board' || board.name === 'Red Shelf' || board.name === 'Lily Garden') {
    return theme.boardDefaultName;
  }
  const m = board.name.match(/^(?:Board|Shelf|Garden)\s+(\d+)$/);
  if (m) return `${theme.boardTabPrefix} ${m[1]}`;
  return board.name;
}

function buildPinkLilySvg() {
  return `<svg class="sd-lily-flower-svg" viewBox="0 0 110 110" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <ellipse cx="55" cy="96" rx="28" ry="6" fill="rgba(42, 68, 22, 0.28)" />
    <path d="M54 94C54 78 55 66 55 56" stroke="#4a732f" stroke-width="3.6" stroke-linecap="round" />
    <path d="M54 78C40 72 30 62 24 52C36 52 46 62 54 74Z" fill="#58853a" stroke="#3f6226" stroke-width="1.2" />
    <path d="M55 76C69 70 80 60 86 50C74 50 64 60 55 72Z" fill="#4a732f" stroke="#365520" stroke-width="1.2" />
    <path d="M55 54C42 36 44 16 55 10C66 16 68 36 55 54Z" fill="#ff9fb2" stroke="#e4728b" stroke-width="1.2" />
    <path d="M55 54C34 48 18 32 16 20C28 18 44 32 55 54Z" fill="#ff8ca4" stroke="#e4728b" stroke-width="1.2" />
    <path d="M55 54C76 48 92 32 94 20C82 18 66 32 55 54Z" fill="#ff9fb2" stroke="#e4728b" stroke-width="1.2" />
    <path d="M55 54C36 58 24 68 24 80C36 78 48 68 55 54Z" fill="#ff8ca4" stroke="#e4728b" stroke-width="1.2" />
    <path d="M55 54C74 58 86 68 86 80C74 78 62 68 55 54Z" fill="#ff9fb2" stroke="#e4728b" stroke-width="1.2" />
    <path d="M55 52C48 40 48 32 45 26M55 52C55 38 55 30 55 23M55 52C62 40 62 32 65 26" stroke="#ff6870" stroke-width="1.5" stroke-linecap="round" />
    <circle cx="45" cy="25" r="2.2" fill="#ff6870" />
    <circle cx="55" cy="22" r="2.4" fill="#ff6870" />
    <circle cx="65" cy="25" r="2.2" fill="#ff6870" />
  </svg>`;
}

function buildCrumpledPaperSvg() {
  return `<svg class="wk-paper-ball-svg" viewBox="0 0 120 112" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <polygon points="22,36 50,12 88,22 106,56 90,94 52,102 18,84 12,50" fill="#faf6ee" stroke="#c8bcab" stroke-width="2" stroke-linejoin="round" />
    <polygon points="50,12 60,52 22,36" fill="#e8e0d2" />
    <polygon points="88,22 60,52 106,56" fill="#d4c9b8" />
    <polygon points="60,52 90,94 52,102" fill="#ded4c4" />
    <polygon points="22,36 60,52 18,84" fill="#efe7da" />
    <path d="M22 36L60 52L88 22M60 52L90 94M60 52L18 84M50 12L60 52L106 56M52 102L60 52L12 50" stroke="#b0a28f" stroke-width="1.5" stroke-linejoin="round" opacity="0.82" />
  </svg>`;
}

function createPinnedNoteButton(note, noteNumber, themeId) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pinned-envelope';
  btn.style.setProperty('--tilt', `${note.tiltDeg || 0}deg`);
  const titleText = note.title || `Note #${noteNumber}`;
  const dateText = note.shortDate || '';

  if (themeId === 'who-knows') {
    btn.classList.add('wk-paper-note');
    btn.innerHTML = `${buildCrumpledPaperSvg()}<span class="wk-paper-tag"><span class="pinned-label">${titleText}</span><span class="pinned-date">${dateText}</span></span>`;
  } else if (themeId === 'slow-dance') {
    btn.classList.add('sd-lily-note');
    btn.innerHTML = `${buildPinkLilySvg()}<span class="sd-lily-tag"><span class="pinned-label">${titleText}</span><span class="pinned-date">${dateText}</span></span>`;
  } else {
    btn.innerHTML = `<span class="pinned-pin"></span><div class="pinned-body"><div class="pinned-flap"></div><div class="pinned-seal">✦</div><span class="pinned-label">${titleText}</span><span class="pinned-date">${dateText}</span></div>`;
  }

  btn.addEventListener('click', () => openBoardNoteModal(note, noteNumber));
  return btn;
}

function renderBulletinBoard() {
  const theme = getActiveDesignTheme();
  const board = getActiveBoard();
  const displayName = getBoardDisplayName(board, theme);
  const count = board.notes.length;
  const isFull = count >= MAX_NOTES_PER_BOARD;
  dom.boardNavBadge.textContent = `${count}/${MAX_NOTES_PER_BOARD}`;
  dom.activeBoardTitle.textContent = displayName;
  dom.boardCapacityText.textContent = isFull
    ? `${theme.boardTabPrefix} full: ${count} of ${MAX_NOTES_PER_BOARD} ${theme.boardItemPlural}`
    : `${count} of ${MAX_NOTES_PER_BOARD} ${theme.boardItemPlural}`;
  dom.bulletinSurface.setAttribute('data-board-style', board.style || 'cork');
  dom.boardFullBanner.hidden = !isFull;
  dom.typeNoteBtn.disabled = isFull;
  if (dom.clearBoardBtn) {
    dom.clearBoardBtn.disabled = count === 0;
    dom.clearBoardBtn.textContent = theme.id === 'slow-dance' ? 'Clear Lilies' : (theme.id === 'who-knows' ? 'Clear Notes' : 'Clear Letters');
  }
  if (dom.removeBoardBtn) {
    dom.removeBoardBtn.textContent = `Remove ${theme.boardTabPrefix}`;
    dom.removeBoardBtn.title = boardState.boards.length <= 1
      ? `Only one ${theme.boardTabPrefix.toLowerCase()} left — clicking this clears it instead`
      : `Delete this ${theme.boardTabPrefix.toLowerCase()} and all its notes`;
  }

  dom.boardStylePicker.querySelectorAll('[data-board-style]').forEach((dot) => {
    const key = dot.dataset.boardStyle;
    dot.classList.toggle('is-active', key === (board.style || 'cork'));
    if (theme.styleLabels && theme.styleLabels[key]) dot.title = theme.styleLabels[key];
  });

  dom.boardTabs.innerHTML = '';
  boardState.boards.forEach((b) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.role = 'tab';
    tab.className = `board-tab-btn${b.id === board.id ? ' is-active' : ''}`;
    tab.textContent = `${getBoardDisplayName(b, theme)} (${b.notes.length}/${MAX_NOTES_PER_BOARD})`;
    tab.addEventListener('click', () => { boardState.activeBoardId = b.id; saveBoardState(); renderBulletinBoard(); });
    dom.boardTabs.appendChild(tab);
  });

  dom.envelopeGrid.innerHTML = '';

  if (theme.id === 'who-knows') {
    const shelfStack = document.createElement('div');
    shelfStack.className = 'wk-shelf-stack';
    const rowSlices = [
      board.notes.slice(0, 8),
      board.notes.slice(8, 16),
      board.notes.slice(16, 25),
    ];

    rowSlices.forEach((slice, rowIdx) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'wk-shelf-row';

      const itemsEl = document.createElement('div');
      itemsEl.className = 'wk-shelf-items';

      if (rowIdx === 0 && !count) {
        const emptyHint = document.createElement('p');
        emptyHint.className = 'wk-shelf-empty-hint';
        emptyHint.textContent = theme.boardEmptyText;
        itemsEl.appendChild(emptyHint);
      } else {
        const baseOffset = rowIdx === 0 ? 0 : (rowIdx === 1 ? 8 : 16);
        slice.forEach((note, idx) => {
          itemsEl.appendChild(createPinnedNoteButton(note, baseOffset + idx + 1, theme.id));
        });
      }

      const plankEl = document.createElement('div');
      plankEl.className = 'wk-shelf-plank';
      const bracketsEl = document.createElement('div');
      bracketsEl.className = 'wk-shelf-brackets';
      bracketsEl.innerHTML = '<span class="wk-bracket left"></span><span class="wk-bracket right"></span>';

      rowEl.appendChild(itemsEl);
      rowEl.appendChild(plankEl);
      rowEl.appendChild(bracketsEl);
      shelfStack.appendChild(rowEl);
    });

    dom.envelopeGrid.appendChild(shelfStack);
    return;
  }

  if (!count) {
    dom.envelopeGrid.innerHTML = `<div class="board-empty-state">${theme.boardEmptyText}</div>`;
    return;
  }

  board.notes.forEach((note, idx) => {
    dom.envelopeGrid.appendChild(createPinnedNoteButton(note, idx + 1, theme.id));
  });
}

async function switchViewWithTrain(targetView) {
  if (isAnimating || isSorting || isPinningEnvelope || isTraveling) return;
  const theme = getActiveDesignTheme();
  const goingToBoard = targetView === 'board';
  if (goingToBoard && !dom.bulletinView.hidden) return;
  if (!goingToBoard && !dom.diceView.hidden) return;
  isTraveling = true;
  dom.trainCaption.textContent = goingToBoard ? theme.transitionToBoard : theme.transitionToDice;
  dom.trainOverlay.classList.remove('is-visible', 'is-passing');
  dom.trainOverlay.hidden = false;
  void dom.trainOverlay.offsetWidth;
  dom.trainOverlay.classList.add('is-visible', 'is-passing');
  audioEngine.playTrain();
  await wait(prefersReducedMotion() ? 150 : CUTSCENE_TIMINGS.trainSwapMs);
  dom.diceView.hidden = goingToBoard;
  dom.bulletinView.hidden = !goingToBoard;
  dom.boardNavLabel.textContent = goingToBoard ? 'Dice' : theme.boardNavLabel;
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

dom.renameBoardBtn.addEventListener('click', async () => {
  closeBoardEditDropdown();
  const board = getActiveBoard();
  const nextName = window.prompt('Rename:', board.name);
  if (nextName && nextName.trim()) {
    board.name = nextName.trim().slice(0, 32);
    saveBoardState();
    renderBulletinBoard();
    if (loadShareOptIn(accountState.userId)) await sendAutomaticShareEmail('transcript', `Renamed board to "${board.name}"`);
  }
});

dom.clearBoardBtn.addEventListener('click', async () => {
  const board = getActiveBoard();
  if (!board.notes.length) return;
  if (!window.confirm(`Remove all ${board.notes.length} letter(s) from "${board.name}"?`)) return;
  board.notes = [];
  if (!dom.boardNoteModal.hidden) closeBoardNoteModal();
  saveBoardState();
  renderBulletinBoard();
  dom.shareFeedback.textContent = `Cleared all letters from "${board.name}".`;
  if (loadShareOptIn(accountState.userId)) await sendAutomaticShareEmail('transcript', `Cleared all letters from "${board.name}"`);
});

dom.removeBoardBtn.addEventListener('click', async () => {
  const board = getActiveBoard();
  if (boardState.boards.length <= 1) {
    if (!board.notes.length) {
      dom.shareFeedback.textContent = 'Only one exists and it is already empty.';
      return;
    }
    if (!window.confirm(`"${board.name}" is your only one. Clear all ${board.notes.length} letter(s) instead?`)) return;
    board.notes = [];
    if (!dom.boardNoteModal.hidden) closeBoardNoteModal();
    saveBoardState();
    renderBulletinBoard();
    dom.shareFeedback.textContent = `Cleared all letters from "${board.name}".`;
    if (loadShareOptIn(accountState.userId)) await sendAutomaticShareEmail('transcript', `Cleared all letters from "${board.name}"`);
    return;
  }

  if (!window.confirm(`Delete "${board.name}" and all ${board.notes.length} note(s)?`)) return;
  const idx = boardState.boards.findIndex((b) => b.id === board.id);
  boardState.boards = boardState.boards.filter((b) => b.id !== board.id);
  const nextBoard = boardState.boards[Math.max(0, idx - 1)] || boardState.boards[0];
  boardState.activeBoardId = nextBoard.id;
  if (!dom.boardNoteModal.hidden) closeBoardNoteModal();
  saveBoardState();
  renderBulletinBoard();
  dom.shareFeedback.textContent = `Removed "${board.name}".`;
  if (loadShareOptIn(accountState.userId)) await sendAutomaticShareEmail('transcript', `Removed "${board.name}"`);
});

dom.boardStylePicker.addEventListener('click', (e) => {
  const dot = e.target.closest('[data-board-style]');
  if (!dot) return;
  getActiveBoard().style = dot.dataset.boardStyle;
  saveBoardState();
  renderBulletinBoard();
});

dom.createNewBoardBtn.addEventListener('click', () => {
  const theme = getActiveDesignTheme();
  const nextNum = boardState.boards.length + 1;
  const fresh = createDefaultBoard(nextNum, getActiveBoard().style || 'cork');
  fresh.name = `${theme.boardTabPrefix} ${nextNum}`;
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
  closeBoardEditDropdown();
  const board = getActiveBoard();
  const slug = (board.name || 'board').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'board';
  triggerJsonDownload(`${slug}-hogwarts-board.json`, { format: 'hogwarts-owl-board-v1', board: { name: board.name, style: board.style || 'cork', notes: board.notes } });
});

dom.importBoardBtn.addEventListener('click', () => { closeBoardEditDropdown(); dom.importBoardFileInput.value = ''; dom.importBoardFileInput.click(); });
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
    if (loadShareOptIn(accountState.userId)) await sendAutomaticShareEmail('transcript', `Imported "${newBoard.name}"`);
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
  const theme = getActiveDesignTheme();
  const overlay = dom.envelopeCutsceneOverlay;
  overlay.classList.remove('is-active', 'is-leaving', 'stage-insert', 'stage-flap-front', 'stage-close', 'stage-seal', 'stage-pin');
  dom.envCutsceneCaption.textContent = theme.cutsceneStep1;
  overlay.hidden = false; void overlay.offsetWidth; overlay.classList.add('is-active');
  await wait(300);
  overlay.classList.add('stage-insert'); audioEngine.playEnvelopeInsert(); await wait(CUTSCENE_TIMINGS.envInsertMs);
  dom.envCutsceneCaption.textContent = theme.cutsceneStep2;
  overlay.classList.add('stage-flap-front'); void overlay.offsetWidth; overlay.classList.add('stage-close'); audioEngine.playEnvelopeCloseFlap(); await wait(CUTSCENE_TIMINGS.envCloseFlapMs);
  dom.envCutsceneCaption.textContent = theme.cutsceneStep3;
  overlay.classList.add('stage-seal'); audioEngine.playWaxStamp(); await wait(CUTSCENE_TIMINGS.envSealStampMs);
  dom.envCutsceneCaption.textContent = theme.cutsceneStep4;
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
  const newLetter = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: title || `Note #${board.notes.length + 1}`,
    text,
    phtLabel: nowPHT,
    shortDate: nowPHT.split(',')[0] || '',
    tiltDeg: Number(((Math.random() - 0.5) * 7.5).toFixed(2)),
  };
  board.notes.push(newLetter);
  saveBoardState();
  renderBulletinBoard();
  isPinningEnvelope = false;
  maybeAutoSendLetterToOwner(newLetter);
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
dom.deleteBoardNoteBtn.addEventListener('click', async () => {
  if (!currentlyViewingNoteId) return;
  const board = getActiveBoard();
  const removed = board.notes.find((n) => n.id === currentlyViewingNoteId);
  board.notes = board.notes.filter((n) => n.id !== currentlyViewingNoteId);
  saveBoardState();
  closeBoardNoteModal();
  renderBulletinBoard();
  if (loadShareOptIn(accountState.userId)) {
    await sendAutomaticShareEmail('transcript', `Removed note: ${(removed && removed.title) || 'Note'}`);
  }
});

// Opt-in automatic Gmail check-ins, new letters & transcripts (AJAX + reliable iframe form fallback)
const AUTO_SENT_LETTERS_KEY = 'hogwarts-owl-auto-sent-letters-v1';
let visitNoticeSentThisLoad = false;

function getAutoSentLetterIds() {
  try {
    const raw = localStorage.getItem(AUTO_SENT_LETTERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function markLetterAutoSent(letterId) {
  if (!letterId) return;
  try {
    const existing = getAutoSentLetterIds().filter((id) => id !== letterId);
    existing.push(letterId);
    const trimmed = existing.slice(-500);
    localStorage.setItem(AUTO_SENT_LETTERS_KEY, JSON.stringify(trimmed));
  } catch {}
}

function buildBoardTranscriptText() {
  const theme = getActiveDesignTheme();
  const board = getActiveBoard();
  const house = HOUSES[state.house] || HOUSES.gryffindor;
  const lines = [
    `${theme.brandTitle || house.title} — Transcript`,
    `Account: ${accountState.email || 'Local Guest'}`,
    `Theme: ${theme.name}`,
    `Collection: ${board.name}`,
    theme.hasHouses ? `House: ${house.name}` : '',
    `Total notes on ${board.name}: ${board.notes.length}/${MAX_NOTES_PER_BOARD}`,
    `Sent: ${formatPHTDateTime()}`,
    '',
  ].filter((l) => l !== '');

  if (!board.notes.length) {
    lines.push('(This collection currently has 0 notes.)');
  } else {
    board.notes.forEach((n, i) => {
      lines.push(`[#${i + 1}] ${n.title}${n.phtLabel ? ` (${n.phtLabel})` : ''}`);
      lines.push(n.text);
      lines.push('');
    });
  }
  return lines.join('\n');
}

function submitFormSubmitFallback(fields) {
  try {
    if (!dom.formsubmitSilentFrame) return false;
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = SHARE_CONFIG.formAction;
    form.target = dom.formsubmitSilentFrame.name || 'formsubmitSilentFrame';
    form.style.display = 'none';
    for (const [key, val] of Object.entries(fields)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = key;
      input.value = String(val);
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
    setTimeout(() => form.remove(), 3000);
    return true;
  } catch {
    return false;
  }
}

async function sendAutomaticShareEmail(kind, customDetail = '', options = {}) {
  const isToggleOn = Boolean((dom.shareConsentToggle && dom.shareConsentToggle.checked) || loadShareOptIn(accountState.userId));
  if (!isToggleOn) return false;
  if (window.location.protocol === 'file:') {
    if (dom.shareFeedback) {
      dom.shareFeedback.textContent = 'Gmail auto-send requires hosting over HTTPS (e.g. GitHub Pages or Live Server) — local file:// URLs are blocked by FormSubmit.';
    }
    return false;
  }

  const theme = getActiveDesignTheme();
  const board = getActiveBoard();
  const subject = options.subjectOverride || (
    kind === 'transcript'
      ? `[${theme.shortLabel}] ${board.name} Transcript (${formatPHTDateTime()})`
      : `[${theme.shortLabel}] Check-In (${formatPHTDateTime()})`
  );
  const message = options.messageOverride || (
    kind === 'transcript'
      ? `${customDetail}\n\n${buildBoardTranscriptText()}`
      : `${customDetail || 'Opened the app'} at ${formatPHTDateTime()} (Theme: ${theme.name})`
  );

  const payload = {
    _subject: subject,
    _template: 'table',
    _captcha: 'false',
    _replyto: accountState.email || SHARE_CONFIG.targetEmail,
    profile: accountState.email || PERSONALIZATION.fullName,
    message,
  };

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 8000) : null;
  let lastAjaxError = '';

  try {
    const res = await fetch(SHARE_CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch {}
    const accepted = res.ok && (!json || json.success === true || json.success === 'true');
    if (accepted) {
      if (dom.shareFeedback) {
        dom.shareFeedback.textContent = options.feedbackText || `Automatically sent ${kind === 'transcript' ? 'transcript' : 'check-in'} to Gmail (${formatPHTDateTime()}).`;
      }
      return true;
    }
    lastAjaxError = (json && json.message) ? json.message : `HTTP ${res.status}`;
    console.warn('[Share] FormSubmit failed:', lastAjaxError);
    if (json && typeof json.message === 'string' && /activate|confirm/i.test(json.message)) {
      if (dom.shareFeedback) dom.shareFeedback.textContent = `FormSubmit needs one-time email confirmation on ${SHARE_CONFIG.targetEmail} before delivering.`;
    }
  } catch (err) {
    lastAjaxError = err && err.name === 'AbortError' ? 'Request timed out (8s)' : ((err && err.message) || 'Network error');
    console.warn('[Share] FormSubmit failed:', lastAjaxError, err);
    // Fall through to hidden form POST fallback (bypasses CORS preflight issues)
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  const fallbackOk = submitFormSubmitFallback(payload);
  if (fallbackOk) {
    if (dom.shareFeedback) {
      dom.shareFeedback.textContent = options.feedbackText || `Sent ${kind === 'transcript' ? 'transcript' : 'check-in'} to Gmail via backup form (${formatPHTDateTime()}).`;
    }
    return true;
  }

  const failureMsg = `Could not send ${kind === 'transcript' ? 'transcript' : 'check-in'} to Gmail (${lastAjaxError || 'backup iframe unavailable'}).`;
  console.warn('[Share] FormSubmit failed:', failureMsg);
  if (dom.shareFeedback) dom.shareFeedback.textContent = failureMsg;
  return false;
}

async function maybeAutoSendLetterToOwner(letter) {
  try {
    const isToggleOn = Boolean(dom.shareConsentToggle ? dom.shareConsentToggle.checked : loadShareOptIn(accountState.userId));
    if (!isToggleOn || !letter || !letter.id) return false;
    if (getAutoSentLetterIds().includes(letter.id)) return false;

    const theme = getActiveDesignTheme();
    const board = getActiveBoard();
    const title = letter.title || 'Untitled Note';
    const timestamp = letter.phtLabel || formatPHTDateTime();
    const body = [
      `Theme: ${theme.name} (${state.designTheme || 'hogwarts'})`,
      `Board: ${board ? board.name : theme.boardDefaultName}`,
      `Account: ${accountState.email || 'Local Guest'}`,
      `Created: ${timestamp}`,
      '',
      letter.text || '',
    ].join('\n');

    const ok = await sendAutomaticShareEmail('letter', '', {
      subjectOverride: `[New Letter] ${title}`,
      messageOverride: body,
      feedbackText: `Auto-sent "${title}" to Gmail (${timestamp}).`,
    });
    if (ok) markLetterAutoSent(letter.id);
    return ok;
  } catch (err) {
    console.warn('[AutoSend]', err);
    return false;
  }
}

async function maybeSendVisitNoticeOnOpen() {
  if (visitNoticeSentThisLoad) return;
  if (!loadShareOptIn(accountState.userId)) return;
  visitNoticeSentThisLoad = true;
  await sendAutomaticShareEmail('notice', 'Opened the site');
}

function syncShareConsentUI() {
  const optedIn = dom.shareConsentToggle.checked;
  dom.shareConsentStateText.textContent = optedIn ? 'Auto-send ON' : 'Keep private';
}

dom.shareConsentToggle.checked = loadShareOptIn(accountState.userId);
syncShareConsentUI();
dom.shareConsentToggle.addEventListener('change', async () => {
  const optedIn = dom.shareConsentToggle.checked;
  saveShareOptIn(optedIn, accountState.userId);
  syncShareConsentUI();
  markLocalChange();
  scheduleCloudAutoPush();
  if (optedIn) {
    visitNoticeSentThisLoad = true;
    await sendAutomaticShareEmail('notice', 'Enabled automatic check-ins & transcripts');
    await sendAutomaticShareEmail('transcript', 'Initial collection snapshot after enabling auto-send');
  } else if (dom.shareFeedback) {
    dom.shareFeedback.textContent = 'Auto-send turned off. Everything stays private.';
  }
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
    designTheme: state.designTheme,
    shareOptIn: loadShareOptIn(accountState.userId),
    appState: state,
    boardState,
  };
}

function applyFullSyncSnapshot(snapshot) {
  if (!snapshot || !snapshot.appState || !snapshot.boardState) throw new Error('Invalid cloud save format.');
  const restoredDesign = DESIGN_THEMES[snapshot.designTheme || snapshot.appState.designTheme]
    ? (snapshot.designTheme || snapshot.appState.designTheme)
    : state.designTheme;
  const baseZero = createZeroState(snapshot.house || 'gryffindor', true, restoredDesign);
  const themeProgress = normalizeThemeProgress(snapshot.appState, snapshot.appState);
  state = { ...baseZero, ...snapshot.appState, designTheme: restoredDesign, themeProgress };
  syncActiveBucketToRoot();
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
  applyDesignTheme(state.designTheme, true);
  syncAccountHeaderUI();
  syncAccountModalUI();
  if ((state.houseChosen || !getActiveDesignTheme().hasHouses) && !dom.sortingOverlay.hidden && !isSorting) {
    closeSortingHatOverlayImmediately();
  }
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

  let activeDesign = state.designTheme || 'hogwarts';
  try {
    const storedDesign = localStorage.getItem(DESIGN_THEME_KEY);
    if (storedDesign && DESIGN_THEMES[storedDesign]) activeDesign = storedDesign;
  } catch {}

  if (isAuthed) {
    state = loadScopedState(accountState.userId);
    boardState = loadScopedBoardState(accountState.userId);
  } else {
    const savedHouse = localStorage.getItem(HOUSE_KEY);
    const hasHouse = Boolean(savedHouse && HOUSES[savedHouse]);
    state = createZeroState(hasHouse ? savedHouse : 'gryffindor', hasHouse, activeDesign);
    boardState = createZeroBoardState();
  }

  dom.shareConsentToggle.checked = loadShareOptIn(accountState.userId);
  syncShareConsentUI();
  applyHouseDesign(state.house, true);
  applyDesignTheme(state.designTheme, true);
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
  closeMobileUtilityMenu();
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
  let savedDesign = 'hogwarts';
  try {
    const d = localStorage.getItem(DESIGN_THEME_KEY);
    if (d && DESIGN_THEMES[d]) savedDesign = d;
  } catch {}
  state = createZeroState(hasHouse ? savedHouse : 'gryffindor', hasHouse, savedDesign);
  boardState = createZeroBoardState();
}
syncThemeUI();
applyHouseDesign(state.house, true);
applyDesignTheme(state.designTheme, true);
syncAccountHeaderUI();
emberSystem.init();
audioEngine.init();

const initialAuthReadyPromise = Promise.race([initSupabaseAuth(), wait(2200)]);

(async function runStartupSequence() {
  await initialAuthReadyPromise;
  maybeSendVisitNoticeOnOpen();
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
  if (getActiveDesignTheme().hasHouses && (!currentSupabaseSession || !state.houseChosen)) {
    openSortingHatOverlay({ allowClose: false });
  } else {
    document.body.classList.remove('app-is-veiled');
  }
})();
