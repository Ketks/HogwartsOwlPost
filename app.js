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
    'Hope this brings a small smile back to your face.\nYour Hogwarts Owl',
    'Take it slow today, I am cheering for you right here.\nYour Hogwarts Owl',
    'Always glad to help lighten a long day.\nYour Hogwarts Owl',
    'Whenever you need another little boost, just roll again.\nYour Hogwarts Owl',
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
  '01-01': { name: "New Year's Day", category: 'Regular Holiday', headline: 'Happy New Year! 🎉✨', subtext: 'Thankful to step into a fresh year with you and plenty of bright days ahead.', eventKey: 'newyear' },
  '02-14': { name: "Valentine's Day", category: 'Special Day', headline: "Happy Valentine's Day ❤️", subtext: 'Wishing you a cozy, sweet day filled with warmth, comfort, and easy smiles.', eventKey: 'valentines' },
  '04-09': { name: 'Araw ng Kagitingan', category: 'Regular Holiday', headline: 'Araw ng Kagitingan', subtext: 'Quiet courage still counts, especially on days that keep you busy.', eventKey: null },
  '05-01': { name: 'Labor Day', category: 'Regular Holiday', headline: 'Happy Labor Day!', subtext: 'You have been working hard. Give yourself real rest and something sweet today.', eventKey: null },
  '06-12': { name: 'Independence Day', category: 'Regular Holiday', headline: 'Happy Independence Day!', subtext: 'Wishing you peace of mind and a lighter, brighter day today.', eventKey: null },
  '08-21': { name: 'Ninoy Aquino Day', category: 'Special Non-Working Day', headline: 'Ninoy Aquino Day', subtext: 'Hope you get a quiet pause to reset and catch your breath.', eventKey: null },
  '11-01': { name: "All Saints' Day", category: 'Special Non-Working Day', headline: "All Saints' Day", subtext: 'Sending quiet warmth to you and everyone you hold dear.', eventKey: null },
  '11-02': { name: "All Souls' Day", category: 'Special Non-Working Day', headline: "All Souls' Day", subtext: 'Thinking of you on this quiet day. Take things gently.', eventKey: null },
  '11-27': {
    name: 'Her Birthday',
    category: 'November 27 • Special Birthday',
    headline: 'Happy Birthday! 🎂🎉❤️',
    subtext: 'Wishing the warmest, happiest birthday to someone who makes ordinary days brighter just by being around.',
    eventKey: 'birthday',
    isBirthday: true,
    followUp: {
      badge: 'A Little Birthday Note',
      headline: 'You Are Deeply Appreciated 💌',
      subtext: 'You deserve all the warmth and kindness in the world today. Whenever you want a little lift, every message inside the envelopes you are about to open is right here to cheer you up.',
    },
  },
  '11-30': { name: 'Bonifacio Day', category: 'Regular Holiday', headline: 'Happy Bonifacio Day!', subtext: 'Stay steady and give yourself time to relax and smile today.', eventKey: null },
  '12-08': { name: 'Feast of the Immaculate Conception of Mary', category: 'Special Non-Working Day', headline: 'A Blessed Feast Day', subtext: 'Wishing you calm thoughts and gentle peace throughout the day.', eventKey: null },
  '12-24': { name: 'Christmas Eve', category: 'Special Non-Working Day', headline: 'Merry Christmas Eve! 🎄✨', subtext: 'Wishing you a cozy evening full of good food, warm company, and light spirits.', eventKey: 'christmas' },
  '12-25': { name: 'Christmas Day', category: 'Regular Holiday', headline: 'Merry Christmas! 🎄❤️', subtext: 'Grateful to share another joyful Christmas season cheering you on.', eventKey: 'christmas' },
  '12-30': { name: 'Rizal Day', category: 'Regular Holiday', headline: 'Rizal Day', subtext: 'A calm day near the end of the year. Pause and treat yourself gently.', eventKey: null },
  '12-31': { name: 'Last Day of the Year', category: 'Special Non-Working Day', headline: "Happy New Year's Eve! ✨🎆", subtext: 'Leaving tired days behind and stepping into a cheerful, bright year ahead.', eventKey: 'newyear' },
};

const SPECIAL_EVENT_LETTERS = {
  birthday: {
    paragraphs: [
      'Happy Birthday again! Today is all about celebrating you, your kindness, your laugh, and every bright little detail you bring into the lives of people around you.',
      'I hope today gives you good food, zero stress, and plenty of reasons to grin. If the day ever feels busy or tiring for a minute, let these little notes remind you how deeply you are appreciated.',
    ],
    quote: '“You make ordinary days feel brighter simply by being yourself.”',
  },
  valentines: {
    paragraphs: [
      'Happy Valentine\'s Day! Whether your day has been sunny, busy, or a little sleepy, I hope this note adds an easy smile to your afternoon.',
      'You deserve warm surprises, patient kindness, and comfort food on days you feel worn out. Keep shining gently at your own pace, because having you around honestly makes days much sweeter.',
    ],
    quote: '“You deserve warm smiles and gentle comfort on bright and tired days alike.”',
  },
  christmas: {
    paragraphs: [
      'Merry Christmas! I hope your holidays feel cozy, restful, and full of little things that make you genuinely happy after working hard all year.',
      'Even if the season gets loud or hectic, take time to unwind, grab something warm to eat or drink, and soak up how much people care for you.',
    ],
    quote: '“Warm company, good rest, and small joys are what make the season bright.”',
  },
  newyear: {
    paragraphs: [
      'Happy New Year! Here is to brighter mornings, softer afternoons, and lots of unhurried days filled with laughter ahead of you.',
      'Leave last year\'s exhausting checklists behind. Take one relaxed step at a time into the coming months, and remember someone is always cheering loudly in your corner.',
    ],
    quote: '“A fresh year only asks you to take good care of your smile along the way.”',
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
    'In Transfiguration, nobody turns a teacup into a songbird on their very first flick, so do not scold yourself if your mood feels stuck on gray today. You do not need to magically snap into high energy all at once.',
    'One tiny shift, like grabbing cold water or putting on a comfort playlist, counts as real magic on a tiring day. Take your time brightening up, I am cheering for you right here.',
    'Tiny gentle shifts still turn a long day around.',
    'Transfiguration proves that big improvements always start with small patience. If today felt exhausting or heavy from the moment you woke up, give yourself permission to move in low gear.',
    'Even an ordinary evening can soften up with a warm snack, cozy clothes, and zero pressure on your shoulders. Hope this little note adds a spark to your night.',
    'An inch of gentle effort on a tired day still shines.'
  ],
  [
    'f1-potions', 1, 'Potions',
    'Rule number one in Potions is simple: when your energy feels overboiled from too much stress, turning the burner down beats forcing yourself through three more chores. Step away from whatever crowded your day.',
    'Give your mind a cozy breather with something sweet or calming before deciding how the whole week is going. Better yet, text me something random or funny whenever you want a distraction.',
    'Turn the rush down first; calm warmth always follows.',
    'Even textbook Potions only come together after a patient simmer. Maybe today threw a pile of annoying errands at you all at once, leaving your battery sitting near empty.',
    'Leave tomorrow\'s to-do list on the shelf until morning light. Wrap up in something soft, rest your eyes, and let a rough day dissolve cleanly.',
    'Let the day settle gently while you catch a real breather.'
  ],
  [
    'f1-flying', 1, 'Flying',
    'Nobody looks graceful on their first Flying lesson, so wobbling through a stressful week definitely does not mean you are failing anything. Even confident flyers hit bumpy gusts sometimes.',
    'You are handling far more than your tired brain gives you credit for right now. Coast gently near the grass for a bit until your smile catches up with you again.',
    'Wobbly afternoons happen to the steadiest flyers too.',
    'In Flying class, good flyers check the sky first instead of pretending rainstorms feel sunny. If your battery feels low today, you never have to put on a bright face just for company.',
    'Whenever life feels noisy or windy on your end, lean on easy distractions, good comfort snacks, and people who genuinely adore having you around.',
    'A smooth landing matters way more than rushing the sky.'
  ],
  [
    'f1-dada', 1, 'Defense Against the Dark Arts',
    'Defense Against the Dark Arts gets much easier once you stop treating gloom like a solo homework assignment. Nobody expects you to brush off an overwhelming day with zero backup.',
    'Even sharing one silly rant or tired sigh takes half the sting out of feeling drained. Whenever your mood dips low, I am always happy to listen or send funny nonsense until you grin.',
    'A rough day feels lighter the moment you share the load.',
    'Half the confidence in Defense Against the Dark Arts comes simply from remembering who stands in your corner. You give so much warmth to everyone else while asking very little in return.',
    'Put the cape down for a bit tonight and let yourself be cared for instead. Someone right here is quietly proud of how hard you keep shining.',
    'You never have to carry a stressful week all by yourself.'
  ],
  [
    'f1-charms', 1, 'Charms',
    'Every Charms teacher notices the exact same mistake: squeezing the wand with white knuckles makes simple spells wobble. You have been trying so hard to get everything right lately that resting probably feels strange.',
    'Drop your shoulders tonight and let a light touch lift your spirits instead. Good music, warm snacks, and a soft laugh do way more than forcing productivity.',
    'A gentle lift works much better than forcing perfection.',
    'The sweetest parts of Charms are tiny everyday wonders that brighten a dim hallway without showing off. Simple check-ins, playful jokes, and small comforts quietly carry whole weeks.',
    'Never doubt how much brighter a room feels just because you walked in or texted back. Treat yourself kindly tonight, because you earned every ounce of ease.',
    'Little everyday warmth quietly makes heavy weeks brighter.'
  ],
  [
    'f2-herbology', 2, 'Herbology',
    'In Herbology, cheering on a stubborn sprout never works by pulling on the leaves to make it grow faster. Give your tired heart the same kind patience you would offer a favorite flower.',
    'Good days take warm light, quiet sleep, and soft encouragement rather than strict schedules. Even if today felt plain or draining, bright petals are already forming for tomorrow.',
    'Be just as patient with your own mood as a growing bloom.',
    'Every Herbology greenhouse runs on steady warmth rather than panic. Talk kindly to yourself tonight, especially if today tested every ounce of patience you had.',
    'I am always cheering softly in your corner, whether today gave you endless giggles or took every spoon of energy just to wrap up.',
    'Gentle light grows far stronger blooms than constant pressure.'
  ],
  [
    'f2-dada', 2, 'Defense Against the Dark Arts',
    'In second year Defense Against the Dark Arts, noise and chaos make small daily setbacks look ten times scarier than they actually are. Take a slow breath and mute the noisy worries playing in the background.',
    'One annoying afternoon cannot erase all the bright days waiting right ahead on your calendar. Grab something yummy, relax your jaw, and let tonight stay lighthearted.',
    'Quiet the noise first; tomorrow already looks brighter.',
    'Real calm in Defense Against the Dark Arts starts when you refuse to let five stressful minutes ruin your entire evening. Filter out the petty irritations that tired brain loves exaggerating.',
    'Nothing bad is chasing you tonight. Take this small pause to smile, cozy up, and remember how genuinely valued you are.',
    'Do not let a stressful hour steal the peace of your whole night.'
  ],
  [
    'f2-transfiguration', 2, 'Transfiguration',
    'Even clever Transfiguration students end up with crooked results halfway through before things look neat. Feeling clumsy, exhausted, or unmotivated today does not dull how wonderful you are.',
    'Celebrate small wins tonight, like simply showing up and surviving a packed schedule. Half-finished days still deserve warmth and zero self-criticism.',
    'An imperfect day still leaves plenty of room to be proud of you.',
    'You would never scold a friend in Transfiguration just because their practice took an extra minute to land smoothly. Offer your own heart that same easy grace tonight.',
    'Put away the harsh inner scorecard and enjoy a gentle, lazy evening. You are doing far better than you think.',
    'Give yourself the same sweetness you give everyone around you.'
  ],
  [
    'f2-dueling-club', 2, 'Dueling Club',
    'Remember the first lesson in Dueling Club: learning a bright protective shield comes before everything else, because guarding your cozy peace is smart, not selfish.',
    'Whenever errands, noise, or stressful schedules crowd your day, wrap a soft shield around your evening, silence notifications for an hour, and enjoy your favorite comfort show.',
    'Protecting your peace makes room for your brightest smile.',
    'The best trick in Dueling Club is stepping cleanly out of stress\'s way instead of absorbing every heavy vibe tossed around you. Keep your calm protected tonight with zero guilt.',
    'Treat yourself to easy joy tonight, whatever helps your shoulders drop and makes you feel cared for.',
    'Your cozy quiet is always worth protecting gently.'
  ],
  [
    'f3-divination', 3, 'Divination',
    'Divination proves how unreliable tea-leaf doom really is when someone stares with sleepy eyes. Half the worries swirling in your head right now are just tiredness making weird guesses.',
    'Skip the gloomy predictions tonight and look at what is real right here: you are safe, deeply appreciated, and completely allowed to have a soft, restful night.',
    'Tired guesses are not real forecasts; better days are close.',
    'If Divination teaches anything funny, it is how fast grumpy moods invent dramatic skies when you simply need food and a nap. Feed yourself well and let gloomy thoughts fizzle out.',
    'Tomorrow has way nicer surprises in store than tired midnight brainstorming. Text me anytime you want company or a silly distraction.',
    'A warm meal and real rest beat guessing what tomorrow brings.'
  ],
  [
    'f3-care-magical-creatures', 3, 'Care of Magical Creatures',
    'In Care of Magical Creatures, gentle trust always works better than loud commands or hurried rushing. Treat your own worn-out spirit with that exact warm gentleness today.',
    'You do not owe the world high energy twenty-four hours a day. Curl up comfortably tonight and let yourself recharge cleanly.',
    'Gentle care always restores a tired heart faster than rushing.',
    'Even the proudest creature in Care of Magical Creatures enjoys calm naps and kind voices after a noisy week. You work thoughtfully for everyone else, so treat yourself gently too.',
    'You never have to prove anything or rush through fatigue here. Take all the cozy rest you need tonight.',
    'Even the strongest hearts deserve an unhurried, cozy night.'
  ],
  [
    'f3-dada', 3, 'Defense Against the Dark Arts',
    'Never underestimate Lupin\'s classic Defense Against the Dark Arts cure: warm chocolate might not rewrite the calendar, yet it brings comfort straight back into cold hands right away.',
    'Do not skip the small treats waiting near you today. Sip something warm, grab a favorite snack, and let an overwhelming afternoon soften around the edges.',
    'Small sweet comforts still brighten up the chilliest days.',
    'When Defense Against the Dark Arts leaves you worn out, fixing everything at once is overrated. Start with cozy basics: water, good food, warm blankets, and zero pressure.',
    'Tomorrow will feel ten times lighter once you stop pushing through low battery tonight. Send a quick message whenever you want a laugh.',
    'Start with warm basics whenever your energy runs low.'
  ],
  [
    'f3-boggart-defense', 3, 'Boggart Defense (Riddikulus)',
    'Boggart Defense literally beats fear by turning dramatic shadows into something goofy enough to laugh at. Half the stress weighing down your afternoon shrinks the moment you bring light into the room.',
    'Think of something ridiculously funny or text me about the wildest tiny annoyance in your day. Laughing softly breaks gray moods faster than overthinking ever could.',
    'One soft laugh shrinks even the tallest shadows in the room.',
    'In Boggart Defense, cramped cupboards make tiny worries echo ten times louder. Open the window, stretch your arms, and shake off whatever gloomy mood stuck around too long.',
    'Even if you do not feel like joking yet, I am happily smiling on standby until your mood feels lighter again.',
    'Let light and a small smile shrink heavy worries down.'
  ],
  [
    'f3-patronus-practice', 3, 'Patronus Practice',
    'Patronus Practice never demands a spotless week, just one real, warm memory glowing bright enough to push chill out of the hallway. Think of one hilarious joke or cozy moment you loved.',
    'Keep that warm spark close in your pocket tonight. Even a quiet flicker of joy pushes gray clouds far back behind the curtains.',
    'One bright memory is plenty to warm up a tired evening.',
    'Even wizards need extra warmth during Patronus Practice on sleepy days. Feeling faint does not mean your joy disappeared, it just means your mind earned proper rest.',
    'Remember someone right here is genuinely smiling just thinking of you today. Sweet mornings wait right around the corner.',
    'A soft spark of warmth still brightens the whole room.'
  ],
  [
    'f4-moody-dada', 4, "Moody's Defense Against the Dark Arts",
    'Moody kept everyone bracing on high alert, which honestly sounds exhausting for daily life. Around me, you can let your shoulders drop completely and take a real break from staying tough.',
    'Grounded peace means leaning into what is steady today, and what is steady is how genuinely appreciated and cared for you are.',
    'You can set the guard down here and just breathe easy.',
    'In Moody\'s Defense Against the Dark Arts, noise tries to convince you everything is urgent. Tune out the frantic clock and notice how sweet slow, sincere moments actually feel.',
    'I am always cheering steadily for your happiness, loud or quiet days alike.',
    'Slow down beside what feels steady, warm, and real.'
  ],
  [
    'f5-dada', 5, 'Defense Against the Dark Arts',
    'In fifth year Defense Against the Dark Arts, finding a cozy secret room full of friends changed gloomy weeks completely. Think of this little corner as your bright breather away from daily pressure.',
    'Whenever schedules feel noisy or demanding, duck in here, read a soft word, and remember you have someone rooting warmly for your smile.',
    'A cozy safe corner makes busy weeks feel light again.',
    'Standing together in Defense Against the Dark Arts reminded everybody they never had to grin through exhaustion alone. Weeks get much friendlier when somebody steady cheers you on.',
    'Bring even a sleepy half-smile tonight and kick your feet up. You deserve gentle comfort.',
    'Steady cheering turns tiring weeks into brighter ones.'
  ],
  [
    'f5-divination', 5, 'Divination',
    'Even in Divination, tired eyes misread simple shapes until everything looks gloomy. Be gentle when an awkward day catches you off balance, because nothing temporary changes how lovely you are.',
    'Shake off any weird stress from earlier today and lean into softer evening energy. Tomorrow is fresh paper with zero smudges on it yet.',
    'A gloomy afternoon never changes how much you brighten things.',
    'When fifth year Divination gets hazy, clearing the air starts with taking good care of your heart first. Listen to cozy music, hydrate, and ignore grumpy self-doubt.',
    'You bring way more warmth to the world than you notice on tired nights.',
    'Fresh air and kind thoughts clear away gloomy fog fast.'
  ],
  [
    'f5-potions', 5, 'Potions',
    'Late-night Potions cramming on empty energy only smudges ink across your notes. Put tonight\'s heavy errands aside and let your mind soak up deep, easy sleep first.',
    'Everything looks cleaner, friendlier, and far less dramatic after morning sunlight and breakfast. I will still be right here cheering tomorrow morning too.',
    'Good rest tonight turns mountains back into small pebbles.',
    'Better Potions always come from relaxed, unhurried hands rather than running yourself flat just to please everybody else. Take tonight off completely with a clean conscience.',
    'Smile softly, forgive yourself for anything left unfinished today, and enjoy cozy sleep.',
    'Unhurried rest beats exhausting perfection every single time.'
  ],
  [
    'f5-choir', 5, 'Choir',
    'Even one gentle harmony note in Hogwarts Choir transforms the mood of the entire Great Hall. On days you feel quiet or invisible, never forget how sweetly your presence colors a room.',
    'Do not tuck your joy away just to fit into a busy schedule. Your laughter and lightness belong right up front in the melody.',
    'Your gentle warmth adds sweetness to the whole room.',
    'Hogwarts Choir only glows when every voice stays bright instead of hiding behind shyness. Sing along softly to something upbeat tonight just because it feels good.',
    'Whether days feel loud or calm, sharing the same season with you always feels bright.',
    'Even your softest smile lifts the entire room.'
  ],
  [
    'f5-occlumency', 5, 'Occlumency',
    'Occlumency should never mean wrestling noisy thoughts in the dark at midnight. When sleepy overthinking knocks on the door, leave it waiting outside on the porch until sunrise.',
    'Nothing urgent needs fixing past bedtime. Let good dreams and soft quiet take over your mind tonight.',
    'Leave heavy thoughts on the porch until sunny daylight.',
    'Trying to over-manage tired feelings like an Occlumency quiz only leaves your head buzzing. Shut your eyes gently, put down tomorrow\'s checklist, and sink into comfortable blankets.',
    'Everything good is still waiting warmly for you tomorrow. Rest sweet and easy tonight.',
    'Quiet nights belong to comfort, not to tomorrow\'s chores.'
  ],
  [
    'f6-potions', 6, "Potions (Slughorn's Felix Felicis & Draught of Living Death)",
    'Even Slughorn noticed that cheerful margin notes beat grinding blindly through rigid rules. Pushing harder when you already feel drained never brings luck as fast as easing up gently.',
    'Treat tonight like a tiny sip of Felix Felicis: pick whatever feels cozy, warm, and unforced, and let good luck find you naturally.',
    'A lighter spirit leaves room for good surprises to land.',
    'From liquid luck to peaceful draughts in Slughorn\'s class, a calm, open mood always tips the odds toward happy turns. Give yourself breathing space tonight without rushing.',
    'Bright days are already lining up nicely for you. Keep smiling softly through this stretch.',
    'Gentle calm leaves plenty of room for lucky turns.'
  ],
  [
    'f6-apparition', 6, 'Apparition (Nonverbal Precision)',
    'Apparition teaches you to bring your whole relaxed focus cleanly instead of scattering energy into ten stressed directions at once. Slow your steps down if today felt like a blur.',
    'Look kindly at where you are standing right this second: safe, cherished, and deserving of an easy, smiling night.',
    'Slow down enough to bring your whole cozy spirit with you.',
    'Knowing what actually makes you happy beats rushing through Apparition practice at top speed. Pause, laugh at one silly detail from today, and savor calm company.',
    'Take life one cheerful step at a time tonight. There is zero hurry, only steady warmth.',
    'Comfort and direction always matter more than hurrying.'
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
    'Get You sounds like midnight without any pretending, when someone slows down enough to enjoy your exact mood and still think you are glowing even in oversized pajamas.',
    'Whenever you feel like you need extra energy before texting me, stop. Show up sleepy or worn out, because talking to you is still my favorite part of the night.',
    'You do not have to dress up a tired mood to feel appreciated here.',
    'What feels best about Get You is how soft and effortless real warmth sounds. Even through busy days when everything feels noisy outside, having you in my corner brightens everything effortlessly.',
    'Kick your shoes off, grab cold water, and smile a little tonight just because you are genuinely adored.',
    'Real warmth never asks you to put on endless energy.'
  ],
  [
    'wk-best-part', 1, 'wk-freudian', 'Best Part (feat. H.E.R.)',
    'Best Part proves ordinary evenings always beat flashy plans, just quiet light, cozy music, and easy comfort knowing someone is smiling on the other end of your screen.',
    'Even after a completely dull or tiring day where nothing exciting happened, hearing your laugh or seeing your message still makes my whole evening better.',
    'Quiet ordinary evenings with you are already the highlight.',
    'What makes Best Part feel sweet is zero pressure to entertain anybody. On low-battery nights when your brain feels foggy, your simple company is already more than enough.',
    'Stop keeping score on whether today felt productive. Rest cozy tonight and soak up a gentle compliment or two.',
    'You never have to exhaust yourself just to brighten someone\'s day.'
  ],
  [
    'wk-hold-me-down', 1, 'wk-freudian', 'Hold Me Down',
    'Hold Me Down plays like warm steady bass under a long week, reminding you that when schedules get stressful, you do not have to carry every worry solo.',
    'Consider this your cozy checkpoint tonight: take a deep breath, roll your shoulders back, and let yourself lean on people cheering quietly for your happiness.',
    'Steady support stays loud even when the day feels draining.',
    'Letting someone cheer for you when you feel tired feels weirdly hard when you are used to handling everything yourself like Hold Me Down talks about. Give yourself a break tonight.',
    'Whatever weighed on your mood earlier can wait outside while you recharge cleanly.',
    'Letting good company hold space for you is completely okay.'
  ],
  [
    'wk-loose', 1, 'wk-freudian', 'Loose',
    'Loose is the exact sigh your shoulders make once you finally drop ten small errands you were squeezing way too tightly all afternoon.',
    'Shaking off petty daily annoyances before dinner makes your whole evening taste better. Let grumpy thoughts slide off smoothly tonight while you enjoy quiet time.',
    'Dropping extra tension leaves way more room to breathe.',
    'Whenever Loose starts drifting across the room, it feels like loosening stiff knots along your neck after hours staring at screens. Stretch out, sip something good, and smile softly.',
    'Tomorrow deserves a rested, cheerful you rather than leftover exhaustion from tonight.',
    'Loosen your grip on stress and let tonight stay light.'
  ],
  [
    'wk-we-find-love', 1, 'wk-freudian', 'We Find Love',
    'We Find Love carries that comforting glow after a busy stretch, reminding you that good moments and small joys always find their way back right when you need them most.',
    'Even after weeks full of hectic routines and zero free mornings, lighthearted laughter still sneaks right back in whenever we catch up properly.',
    'Little pockets of joy always find you even on messy weeks.',
    'Putting on We Find Love feels like noticing warm sunlight spill across your floor after three overcast days in a row. Good things are honestly cheering to meet you halfway.',
    'Keep holding space for soft smiles tonight, because brighter afternoons are right around the corner.',
    'Warmth always finds its way back cleanly when you slow down.'
  ],
  [
    'wk-blessed', 1, 'wk-freudian', 'Blessed',
    'Blessed strips everything down to warm organ chords and quiet gratitude for surviving a packed week with your kind heart still intact.',
    'Even if today felt messy, chaotic, or sleepy, stop for two seconds and feel proud of how gracefully you kept going without losing your sweetness.',
    'Quiet gratitude softens even the longest weekday.',
    'Listening to Blessed at night makes all the small good things glow louder than petty stress. Your laugh, your patience, and your thoughtful little habits mean plenty to people around you.',
    'Treat yourself to something cozy tonight just to say thank you to yourself for making it through today.',
    'Small wins on tiring days still deserve quiet celebration.'
  ],
  [
    'wk-transform', 1, 'wk-freudian', 'Transform (feat. Charlotte Day Wilson)',
    'Transform takes its smooth, unhurried time shifting from solo worry into wide bright harmony, just like watching a low mood turn warm after decent snacks and a real laugh.',
    'Give yourself tonight to transition gently from stressed mode into sleepy cozy mode without rushing every thought.',
    'Even heavy afternoons transform softly once you catch a breather.',
    'Every slow layer in Transform reminds you that nothing good has to rush overnight. Outgrowing stressful habits lets far happier days settle comfortably in.',
    'Enjoy quiet music and zero obligations for the rest of tonight. Tomorrow looks lighter already.',
    'Good shifts happen softly when you give yourself time.'
  ],
  // Case Study 01 (face 2)
  [
    'wk-entropy', 2, 'wk-case-study', 'Entropy',
    'Entropy jokes about how easily everyday plans scatter into clutter unless something warm keeps anchoring the room. On chaotic days, stop blaming yourself if your desk and brain feel messy.',
    'Come take five quiet minutes right here while the static fades down. One calming pause slows everything cleanly back into focus.',
    'Even on scattered days, one warm pause steadies the room.',
    'When your afternoon feels like Entropy, twenty reminders flashing at once, tackle zero big life mysteries past nine PM. Grab water, put on comfy clothes, and smile lightly.',
    'You handled plenty for one single day already. Let the rest wait cheerfully until morning.',
    'Static fades quickly once you stop rushing every detail at once.'
  ],
  [
    'wk-love-again', 2, 'wk-case-study', 'Love Again (with Brandy)',
    'Love Again sounds light, breezy, and effortlessly cheerful, like trading easy smiles over afternoon coffee when neither of you wants to look at a clock.',
    'Whenever schedules pull you dry, let tiny affectionate check-ins remind you how nice simple warmth feels in the middle of an ordinary week.',
    'Easy warmth feels brighter than noisy routines every time.',
    'Listening to Love Again makes even dull errands feel smoother around the edges. Keep leaning into lighthearted conversations and little jokes that brighten your day quickly.',
    'Here is your gentle reminder tonight: you deserve easy joy, zero stress, and warm company.',
    'Lighthearted moments turn plain weekdays into sweet memories.'
  ],
  [
    'wk-complexities', 2, 'wk-case-study', 'Complexities',
    'Complexities accepts out loud that feelings come in mixed weather sometimes, sleepy and cheerful and stressed all in the exact same afternoon, and that is completely normal.',
    'You never have to summarize your whole mood into one neat emoji just to chat with me. Come rambling, quiet, or giggly whenever you feel like talking.',
    'Mixed moods are human; take your time finding your smile.',
    'Some evenings match Complexities down to the last synth note, thoughtful, low-energy, and just needing soft understanding without twenty follow-up questions.',
    'Tell me anytime whether you want silly memes, chill company, or cozy quiet tonight.',
    'You never have to oversimplify how you feel to be welcome here.'
  ],
  // Never Enough (face 3)
  [
    'wk-ocho-rios', 3, 'wk-never-enough', 'Ocho Rios',
    'Ocho Rios feels like open coastal air hitting your face after spending too many hours indoors staring at busy tasks. Even during stacked weeks, you are allowed to enjoy tonight.',
    'Rest is not a prize reserved only for finished checklists. Breathe out slowly and treat yourself nicely right now.',
    'You earned a warm breather long before every chore reaches zero.',
    'Every note of Ocho Rios nudges you to step outside stale routines and savor small pleasant things sitting right in front of you tonight.',
    'Eat something tasty, stretch your arms, and give yourself one relaxed evening completely stress-free.',
    'Step out into fresh air for five minutes; you earned the calm.'
  ],
  [
    'wk-valentina', 3, 'wk-never-enough', 'Valentina',
    'Valentina is straight-up affectionate with zero overthinking, just pure warmth reminding somebody special how much they stand out effortlessly.',
    'In case today kept you busy enough to forget: having you around, hearing your voice, and sharing random updates honestly lifts my mood right away.',
    'Simple warmth and clear affection beat guessing every time.',
    'Listening to Valentina brings an automatic little grin because sweetness never needs complicated riddles behind it. Expect cheerful check-ins and lots of rooting for you.',
    'Hope reading this puts at least a tiny smile right across your face tonight.',
    'Sweet, clear appreciation always brightens up tired nights.'
  ],
  [
    'wk-toronto-2014', 3, 'wk-never-enough', 'Toronto 2014 (feat. Mustafa)',
    'Toronto 2014 looks gently back on older seasons with zero bitterness, honoring every version of you that kept growing patiently to arrive smoothly at tonight.',
    'Never sell yourself short just because today felt slow or draining. Think of how many tough mornings past you already conquered calmly.',
    'Look back kindly and notice how strong and graceful you grew.',
    'Even nostalgic memories feel warm inside Toronto 2014 when wrapped in gratitude rather than worry. Be extra kind toward yourself tonight for coming this far.',
    'I am genuinely proud of every bright step you take forward.',
    'Honoring how far you came brings instant quiet confidence.'
  ],
  [
    'wk-let-me-go', 3, 'wk-never-enough', 'Let Me Go',
    'Let Me Go feels great right after kicking off heavy expectations you carried all afternoon just to stay helpful for everybody else. Tonight belongs strictly to your comfort.',
    'Drop whatever stressed your shoulders today right by the hallway mat. Your peace comes first before sorting out tomorrow.',
    'Set down today\'s busy noise before climbing into cozy rest.',
    'Those smooth guitars in Let Me Go sound like finally admitting you deserve real downtime instead of non-stop hustle. Release tired tension cleanly before sleeping.',
    'Let tomorrow take care of tomorrow; right now simply breathe easy and smile lightly.',
    'Let tonight belong completely to comfort and zero rushing.'
  ],
  [
    'wk-buyers-remorse', 3, 'wk-never-enough', "Buyer's Remorse (feat. Omar Apollo)",
    "Buyer's Remorse gently calls out our late-night habit of replaying tiny awkward moments from two days ago that nobody else even remembered past lunch.",
    'Put the mental replay button cleanly away tonight. Everyone has goofy slips or sluggish afternoons, and you are still wonderful anyway.',
    'Stop replaying small slips; give yourself easy warmth instead.',
    "When Buyer's Remorse catches your mind over-analyzing silly details, zoom back out with kindness. One imperfect afternoon never changes how bright your spirit really is.",
    'Forgive small bloopers fast, grab something cold or sweet, and laugh it off.',
    'Kindness toward yourself clears out midnight doubts immediately.'
  ],
  [
    'wk-superpowers', 3, 'wk-never-enough', 'Superpowers',
    'Superpowers walks like brass warmth wrapped around steady encouragement, reminding someone brilliant that they already shine brightly without needing constant applause.',
    'Even when today feels plain or frustrating, watching how naturally you brighten spaces around you proves how special your heart is.',
    'You carry way more quiet light than you realize on tired days.',
    'On afternoons when self-doubt whispers loudly, let Superpowers turn the volume right back up on your real strengths. One sleepy day never dims who you are.',
    'Walk into tomorrow smiling lightly, knowing someone right here thinks very highly of you.',
    'One tired evening can never dim the warmth you bring.'
  ],
  [
    'wk-please-do-not-lean', 3, 'wk-never-enough', 'Please Do Not Lean (feat. BADBADNOTGOOD) (Bonus)',
    'Please Do Not Lean gets how draining it feels when ten people ask favors in a row while nobody stops to ask if you had lunch or time to breathe yet.',
    'Saying let me rest tonight is healthy wisdom, never rude. Guard your cozy evenings without feeling one ounce of guilt.',
    'Save plenty of good energy for your own joy first.',
    'Inside Please Do Not Lean, protecting your quiet keeps your smile real rather than running yourself flat. Keep boundaries gentle and firm so you stay rested.',
    'Around me, zero energy performance is ever asked from you, just comfy honesty.',
    'Healthy boundaries keep your warmth bright and joyful.'
  ],
  [
    'wk-valentina-rick-ross', 3, 'wk-never-enough', 'Valentina (feat. Rick Ross) (Bonus)',
    'This lush edition of Valentina glides smoothly into the room relaxed and beaming, zero frantic stress, purely appreciating bright company right beside you.',
    'Trust in cheerful, solid energy around you tonight instead of sweating small background chatter.',
    'Warm confidence feels easy, unhurried, and genuinely sweet.',
    'Sometimes Valentina (Bonus) sounds like stepping into your favorite cafe table knowing nobody is rushing your order. Savor good moments slowly tonight.',
    'Sending easy smiles and steady encouragement straight across your screen right now.',
    'Savor good warmth slowly with zero rush on the clock.'
  ],
  // Son of Spergy (face 4)
  [
    'wk-rain-down', 4, 'wk-spergy', 'Rain Down (feat. Sampha)',
    'Rain Down turns heavy pouring weather into soothing background hush, letting tired eyes cool down naturally until fresh bright air replaces afternoon stress.',
    'If tears, yawns, or a big sigh want out after holding everything together today, let them go easily while wrapped under warm blankets.',
    'Even soft evening rain washes the air cleanly bright for tomorrow.',
    'Sampha and Daniel on Rain Down sound like listening to raindrops hit glass with hot soup nearby. Feeling drained does not mean failure, it means you worked hard.',
    'Rest softly right here until the gloomy sky rolls clearly past.',
    'Warm rest turns even heavy rain into peaceful sleep.'
  ],
  [
    'wk-have-a-baby', 4, 'wk-spergy', 'Have A Baby (With Me)',
    'Have A Baby (With Me) dreams cheerfully about cozy future afternoons and steady affection worth building slowly rather than rushing past everyday joys.',
    'Even during plain weekdays now, remember how sweet unhurried company feels when somebody genuinely cares about seeing you happy long term.',
    'Little dreams feel warm when paired with patient everyday kindness.',
    'What stands out inside Have A Baby (With Me) is pure, sunny tenderness underneath ordinary routines. Smiling together over simple snacks counts for plenty.',
    'Take tonight slowly and keep good wishes cozy around your heart.',
    'Steady kindness turns small dreams into comfortable days.'
  ],
  [
    'wk-call-on-me', 4, 'wk-spergy', 'Call On Me',
    'Call On Me offers instant open arms whenever your battery drops mid-afternoon, cheering you out of quiet gloom the moment you feel like talking.',
    'Never hesitate to reach out when days turn dull or stressful. Even dropping a funny reel or one tired word brings company straight to your phone.',
    'Whenever your mood dips low, you never have to stay gloomy solo.',
    'Listening to Call On Me feels like opening curtains to warm afternoon sunlight for a sleepy friend. Nobody expects polished updates when you simply need a lift.',
    'Text anytime you want easy banter, silly jokes, or gentle cheering up.',
    'Reach out whenever you want a laugh or cozy company.'
  ],
  [
    'wk-baby-blue', 4, 'wk-spergy', 'Baby Blue (feat. Norwill Simmonds)',
    'Baby Blue sits gentle and homey, blending warm family affection with soft strength so you remember every good hand cheering behind you.',
    'Wrap yourself inside fond thoughts from people who adore you tonight instead of letting one stressful day talk too loud.',
    'Warm memories from people who love you brighten even sleepy nights.',
    'Baby Blue plays like comfortable voice messages checking if you ate well and got home safe. Carry that tender comfort straight into your pillow tonight.',
    'Speak kindly to yourself tonight, because you deserve every gentle ounce of warmth.',
    'Keep the care of those who cheer for you close tonight.'
  ],
  [
    'wk-root-of-all-evil', 4, 'wk-spergy', 'Root of all Evil',
    'Root of all Evil looks curiously past loud clutter to spot whatever small pebble actually spoiled your shoe today so you can shake it right out and smile again.',
    'Stop blaming the whole month just because one annoying hour caught you hungry or sleepy. Fix the cozy basics first and watch your mood bounce right back.',
    'Spotting the tiny real stressor makes shaking it off easy.',
    'Instead of carrying vague afternoon grumpiness past bedtime, name what tired you out, grab comfort food, and drop the rest cleanly.',
    'Whenever you want someone to vent silly daily frustrations to, I am all ears.',
    'Shake the small stress out of your evening and smile easily.'
  ],
  [
    'wk-who-knows', 4, 'wk-spergy', 'Who Knows',
    'Who Knows floats inside crimson light with an easy shrug toward next year\'s unknowns, reminding you that happy surprises turn up far more often than worries predict.',
    'You do not need every calendar box mapped out tonight before enjoying calm dinner and laughter. Keep enjoying steady bright moments right in front of you.',
    'Nobody knows every tomorrow yet, so enjoy warm brightness right now.',
    'The real charm in Who Knows sits in smiling honestly through open chapters while trusting good energy ahead. Walk softly and cheerfully into tomorrow.',
    'Whenever future worries poke up, remember lots of warm good days are already waiting for you.',
    'Let tomorrow stay curious while tonight stays warm and cozy.'
  ],
  [
    'wk-moon', 4, 'wk-spergy', 'Moon (feat. Bon Iver)',
    'Moon feels like stepping onto a quiet breezy porch under clean silver light while daytime rush shrinks into distant background hum.',
    'Use midnight stillness only to exhale smoothly and admire quiet skies rather than worrying about morning checklists.',
    'Moonlit quiet is made for easy breathing and soft smiles.',
    'Bon Iver and Daniel make Moon sound like soft pillows after twelve busy hours. Remembering how big and calm the night sky is makes small weekday stress feel lighter fast.',
    'Step back from bright screens soon, stretch cleanly, and sleep deeply tonight.',
    'Look up at quiet evening light and let your shoulders rest.'
  ],
  [
    'wk-touching-god', 4, 'wk-spergy', 'Touching God (feat. Yebba & Blood Orange)',
    'Touching God glows like golden hour breaking unexpectedly through gray afternoon clouds, reminding tired hearts how fast sweet surprises flip a long day around.',
    'Stay gently open to tiny delights waiting tomorrow, tasty coffee, a funny joke, or an effortless calm hour where everything clicks.',
    'Bright little surprises show up right when you give yourself room to smile.',
    'Yebba\'s voice on Touching God sparkles with pure uplift and open warmth. Even dull weeks suddenly hand you unexpected bright mornings.',
    'Thank you for bringing your sweet warmth into everyday spaces.',
    'Keep expecting small bright sparks even after busy afternoons.'
  ],
  [
    'wk-sins-of-the-father', 4, 'wk-spergy', 'Sins Of The Father (feat. Bon Iver)',
    'Sins Of The Father breathes wide and freeing, letting old past worries fall behind you so tomorrow opens lighter, warmer, and completely fresh.',
    'Leave outdated pressure right where it sits in yesterday\'s calendar. You are allowed fresh bright habits built purely around peace and joy.',
    'Lighter habits make room for far happier mornings ahead.',
    'The quiet lift inside Sins Of The Father feels like throwing open dusty curtains to let fresh morning breeze straight into the room.',
    'Greet tomorrow gently knowing old heavy expectations do not own your smile.',
    'Step into fresh calm mornings with zero heavy baggage.'
  ],
  // Birds of Paradise (face 5)
  [
    'wk-medulla-oblongata', 5, 'wk-birds', 'Medulla Oblongata',
    'Medulla Oblongata strips away extra noise down to steady pulse and slow breaths, exactly what your body appreciates after racing around all day.',
    'Set your alarm comfortably, dim harsh room lights, and let gentle warmth replace daytime hustle cleanly.',
    'Slow calming breaths bring sunshine straight back to tired nerves.',
    'When Medulla Oblongata softens the room, you notice how much better everything sounds once your pulse slows down to cozy evening speed.',
    'Nothing urgent needs answering tonight. Rest easy and smile softly.',
    'Breathe smoothly first; everything looks brighter rested.'
  ],
  [
    'wk-birds-of-paradise', 5, 'wk-birds', 'Birds of Paradise',
    'Birds of Paradise bursts with bright tropical color right out of early gray haze, proof that cheerful energy always survives dull mornings.',
    'Keep protecting tiny playful hobbies and sweet snacks that light your eyes right up whenever schedules get gray.',
    'Bright vivid joy always blooms right past dreary weather.',
    'Listening to Birds of Paradise feels like catching vibrant orange petals along an ordinary street corner, an effortless mood booster out of nowhere.',
    'Hope this little note hands you vibrant cheerful color tonight too.',
    'Hold onto the small sparks that light your eyes right up.'
  ],
  [
    'wk-scream', 5, 'wk-birds', 'Scream',
    'Scream understands how silly and draining it gets keeping every daily annoyance tucked neatly behind polite smiles until your shoulders feel tight as wire.',
    'Go ahead and laugh out loud, rant dramatically for five minutes, or shake off stress with good upbeat songs instead of bottling up boredom and fatigue.',
    'Shaking off stress playfully makes your chest feel light right away.',
    'Inside Scream, letting stale stress escape beats carrying gloomy tightness into bed. Tell me whenever a day feels mildly ridiculous and we can laugh over it together.',
    'Zero fake politeness needed here; send messy vents anytime you want cheering up.',
    'Laughing off a hectic afternoon lifts weight off your ribs immediately.'
  ],
  // Praise Break (face 5)
  [
    'wk-end-of-the-road', 5, 'wk-praise', 'End of the Road',
    'End of the Road plays like pulling nicely into your cozy driveway after hours in traffic, celebrating every single kilometer you already cleared calmly.',
    'Take two seconds tonight to celebrate finishing another busy stretch without rushing straight into next week\'s checklist.',
    'Give yourself proper cheers for reaching tonight intact.',
    'Every warm bar in End of the Road earns an easy exhale. Put your feet up comfortably knowing you gave today plenty of effort already.',
    'Proud of how steadily you keep showing up even on long days.',
    'Celebrate crossing today\'s finish line and relax gently.'
  ],
  [
    'wk-violet', 5, 'wk-praise', 'Violet',
    'Violet feels soft, intimate, and sunlit with warm floral calm, reminding you that quiet beauty needs zero flashy speeches to lift your evening.',
    'Even on sleepy sweatpants nights when nothing dramatic happens, you are appreciated warmly simply for being you.',
    'Warm gentle affection shines clearly even on quiet plain evenings.',
    'Putting on Violet feels like catching soft lavender light across cozy sheets, instant instant calm without trying hard.',
    'Thank you for bringing so much easy sweetness into ordinary conversations.',
    'Quiet affection wraps plain weekdays in warm color.'
  ],
  [
    'wk-chevalier', 5, 'wk-praise', 'Chevalier',
    'Chevalier moves with gentle old-school courtesy and easy warmth, honoring quiet kindness shown thoughtfully when nobody else is clamouring for credit.',
    'Your thoughtfulness and subtle caring touches never go unnoticed. Somebody right here appreciates every warm little detail about you.',
    'Gentle loyalty and small warm details always shine brightest.',
    'Listening to Chevalier puts an easy smile on busy evenings because genuine sweetness stays timeless.',
    'Whenever you need cheerful calm company without drama, knock right here anytime.',
    'Genuine kindness shines quietly on every single day.'
  ],
  [
    'wk-casablanca', 5, 'wk-praise', 'Casablanca',
    'Casablanca glows like a classic late-night film reel flickering warmly over tea, calling back the fondest moments that make you grin effortlessly.',
    'Between busy commutes and stacked schedules, joyful little inside jokes and warm memories stay bright underneath everything.',
    'Fond moments stay warm no matter how noisy the calendar gets.',
    'Let Casablanca remind you tonight how rich your story already feels with good laughs, real warmth, and bright tomorrows lined up nicely.',
    'No matter how hectic your week gets, you still brighten up my day cleanly.',
    'Keep cheerful memories close whenever today feels repetitive.'
  ],
  [
    'wk-paris', 5, 'wk-praise', "We'll Always Have Paris (feat. Sean Leon)",
    "We'll Always Have Paris holds bright shared moments like golden snapshots on the fridge, cheering you up immediately whenever today looks bland.",
    'Thinking back on our easiest laughs puts flat afternoons neatly back in scale. Plenty more joyful hangouts and sweet days wait ahead too.',
    'Warm shared laughter cheers up even the sleepiest weekday.',
    "Whenever We'll Always Have Paris floats through headphones, happy highlights pop effortlessly into mind, warming cold evenings fast.",
    'Here is to stacks of fresh cozy laughs and happy evenings ahead of us.',
    'Good laughs stay glowing underneath gray schedules.'
  ],
  [
    'wk-pseudo', 5, 'wk-praise', 'Pseudo',
    'Pseudo tosses away stuffy fake polish in favor of relaxed realness, reminding you how refreshing simple laughter feels once nobody tries to seem cool.',
    'Drop stiff perfection tonight and enjoy being delightfully goofy, tired, or casual while unwinding properly.',
    'Being effortlessly genuine feels ten times lighter than trying too hard.',
    'Listening to Pseudo reminds you to pour zero battery into impressing stressful crowds. Spend your sparkle strictly on cozy joys and people who value real you.',
    'Zero performance ever required around me, just cozy good vibes.',
    'Real warmth beats fancy polish on any evening.'
  ],
  // Pilgrim's Paradise (face 6)
  [
    'wk-trinity-bellwoods', 6, 'wk-pilgrim', 'Trinity Bellwoods',
    'Trinity Bellwoods tastes like sunny afternoon breeze across open park grass right after finishing stubborn errands indoors.',
    'Step away from bright monitors for ten cozy minutes tonight and let your thoughts wander happily like warm park sunshine.',
    'One sunny pause resets a cluttered afternoon cleanly.',
    'Let Trinity Bellwoods slow your clock gently down right now. Stretch out, play an easy jam, and watch afternoon stiffness melt smoothly away.',
    'Breathe easy tonight; nobody is rushing your relaxation.',
    'Find a cozy corner right now and soak up fresh quiet.'
  ],
  [
    'wk-death-and-taxes', 6, 'wk-pilgrim', 'Death & Taxes',
    'Death & Taxes shrugs lightly at annoying chores everyone runs into on Tuesdays, nudging you to spend good moods strictly on things that make you grin.',
    'Do not let boring errands or awkward schedules hog tonight\'s spotlight. Lean straight toward comfort treats, cozy shows, and warm company.',
    'Spend your bright energy strictly on things that warm your heart.',
    'When busy days pile up like Death & Taxes, keeping life delightfully simple helps fast: good rest, cold water, fun laughs, and zero nagging stress.',
    'You never have to earn relaxation tonight, kick your feet up cleanly.',
    'Keep good energy tucked around sweet comforts and warm people.'
  ],
  [
    'wk-a-cappella', 6, 'wk-pilgrim', 'A Cappella',
    'A Cappella leaves zero flashy distractions around one crystal-clear human voice, sweet proof that heartfelt warmth needs no fancy wrapping paper.',
    'Just hearing a crisp, simple hope you feel bright tonight already lifts a heavy mood right away.',
    'Simple heartfelt warmth speaks louder than grand productions.',
    'Putting A Cappella on feels like hearing genuine encouragement whispered warmly straight across a quiet table. You matter deeply and effortlessly.',
    'Send a casual hi or silly sticker whenever you feel like hanging out.',
    'Sweet, plain warmth reaches tired hearts fastest.'
  ],
  [
    'wk-streetcar', 6, 'wk-pilgrim', 'Streetcar',
    'Streetcar hums along warm evening lights drifting cleanly past foggy windows after a productive day, gently gliding straight back toward cozy blankets.',
    'One calm stop at a time gets you cleanly home to comfort without stressing over the entire month tonight.',
    'Gliding peacefully home one easy stop at a time is plenty.',
    'Listen to Streetcar unwind into soft organ glow and treat your evening to that same comforting glide. Lean back comfortably and smile lightly.',
    'Take your easy pace straight toward cozy rest tonight.',
    'Keep rolling smoothly; cozy evenings are waiting right ahead.'
  ],
  [
    'wk-show-no-regret', 6, 'wk-pilgrim', 'Show No Regret',
    'Show No Regret throws open bright brass light cheering you on without holding back, celebrating warm hearts that stay playful, kind, and genuinely upbeat.',
    'Here is zero holding back on reminding you tonight: you bring real sunshine to ordinary schedules and brighten rooms completely naturally.',
    'Cheerfully loving life and brightening small days is never wasted.',
    'Listening to Show No Regret reminds you to enjoy good snacks, big grins, and honest warmth unapologetically whenever the chance hits.',
    'Stay cheerful and cozy tonight; you have a loud fan cheering right here.',
    'Pour gentle joy boldly into your own evening tonight.'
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
    'Alewife always sounds like sitting comfortably beside warm light until sleepy dusk fades cleanly into gentle morning.',
    'Whenever today feels heavy on your eyelids, remind yourself you never have to get through dull stretches solo. Simply waking up tomorrow brighter already counts.',
    'Gentle warmth turns even long nights toward brighter mornings.',
    'Inside Alewife sits soft gratitude for comforting friends and calm rooms that carry you cleanly into tomorrow. Let tonight wrap your tired mind up gently.',
    'Stay cozy tonight, because somebody right here is cheering happily for your next good morning.',
    'Rest easy until bright sunlight hits your room tomorrow.'
  ],
  [
    'sd-impossible', 1, 'sd-immunity', 'Impossible',
    'Impossible sways softly like an easy daydream, showing how puzzles only look messy when you try solving them with hungry, exhausted eyes.',
    'Give mixed tired thoughts warm air, a snack, and proper sleep first. Tomorrow greets you far friendlier once you rest.',
    'Tired puzzles always look softer after cozy snacks and sleep.',
    'Clairo wrote Impossible with gentle bedroom warmth, never hurried or sharp. If today dragged on too long, cozy up softly without judging your own pace.',
    'Everything waits politely until tomorrow morning when you have fresh energy.',
    'Nothing between dusk and dawn needs fixing tonight.'
  ],
  [
    'sd-closer-to-you', 1, 'sd-immunity', 'Closer to You',
    'Closer to You leans warmly forward with bright playful drums, admitting how sweet simple affection feels without putting on a cool detached act.',
    'Never bother acting unbothered around me just to look chill. Hearing your random thoughts or sleepy updates genuinely brightens my whole evening.',
    'Genuine closeness and silly warmth feel far brighter than acting aloof.',
    'Behind Closer to You dances lighthearted joy at staying close to someone special in plain everyday hours.',
    'Whenever you feel like chatting, laughing, or sitting quietly together, I am happily right here.',
    'Easy company turns plain nights into sweet memories.'
  ],
  [
    'sd-north', 1, 'sd-immunity', 'North',
    'North captures those weird dizzy afternoons when you lose rhythm mid-week and start thinking everyone else got a neat map except you.',
    'Pause comfortably in the shade for five minutes until your shoulders loosen up. Catching your breath never erases real progress.',
    'One slow pause mid-week never erases how steady you are.',
    'Listening to North feels like breathing cool open air until brain fog melts cleanly away. Take your own rhythm kindly today.',
    'Wait gently until everything settles back into focus; I am cheering calmly right behind you.',
    'Catch your breath cleanly before worrying about next steps.'
  ],
  [
    'sd-bags', 1, 'sd-immunity', 'Bags',
    'Bags catches that funny late-night habit of reading way too deeply into tiny pauses while staring at your ceiling at one AM.',
    'Next time your brain tries turning small quiet hours into big dramatic stories, grab water and smile at how dramatic tired thoughts get.',
    'Calm sleep beats tired guessing every single night.',
    'That warm shy honesty in Bags makes anyone grin softly because everyone overreads quiet moments when sleepy. Relax into easy comfort tonight.',
    'Sending a cheerful reminder right now that you are deeply appreciated, busy hours and all.',
    'You never have to guess whether someone is rooting for your smile.'
  ],
  [
    'sd-softly', 1, 'sd-immunity', 'Softly',
    'Softly floats gently like warm breeze through open curtains, proof you never need to turn hard or sharp just because weekdays demand too much.',
    'Let yourself stay sweet, gentle, and unhurried tonight even if errands tested your patience earlier. Softness suits your spirit best.',
    'Staying gentle around busy weeks keeps your heart bright.',
    'Every note in Softly sits effortlessly across golden light, asking zero extra strain from your chest. Treat yourself softly tonight.',
    'Drop whatever stiff pressure followed you home today and melt smoothly into soft blankets.',
    'Move gently with your own smile first tonight.'
  ],
  [
    'sd-sofia', 2, 'sd-immunity', 'Sofia',
    'Sofia shines straight out with fearless warmth, knowing exactly who brings sunshine into your days and smiling brightly over it.',
    'Even on chaotic weekdays full of chores, holding warmly onto people and laughs that lift your heart keeps everything golden.',
    'Warm affection shines clearest when kept light, real, and playful.',
    'Behind Sofia\'s sunny guitar runs breezy confidence: joy feels best when shared openly without shrinking back.',
    'Expect playful encouragement and warm cheering straight from me whenever today tries wearing you down.',
    'Lean straight toward whatever feels warm, safe, and cheerful.'
  ],
  [
    'sd-white-flag', 2, 'sd-immunity', 'White Flag',
    'White Flag waves gently for zero shame in calling it a night early when your energy bar hits low battery well before midnight.',
    'Stop pushing yourself through tired chores out of sheer stubbornness tonight. Calling time-out early is actually taking awesome care of yourself.',
    'Calling an early bedtime on low battery is sweet self-care.',
    'Whenever White Flag drifts out from speakers, rest sounds cozy instead of guilty. Tomorrow greets rested people twice as warmly.',
    'Leave tomorrow for tomorrow; tonight belongs purely to cozy pillows and peace.',
    'Drop today\'s extra expectations and let real rest win.'
  ],
  [
    'sd-feel-something', 2, 'sd-immunity', 'Feel Something',
    'Feel Something sits thoughtfully beside those flat, low-battery afternoons where nothing dramatic happened yet your energy simply feels washed out.',
    'Zero panic required on sleepy quiet days when upbeat cheer seems far away. Warm giggles sneak back naturally once your head rests.',
    'Sleepy gray afternoons soften gently the moment you quit forcing smiles.',
    'Even blank-ceiling evenings inside Feel Something turn gentle with lo-fi warmth and comfort treats nearby.',
    'Even one silly text or tiny smile today counts as plenty for one evening.',
    'Small cozy sparks gently wake up sleepy days.'
  ],
  [
    'sd-sinking', 2, 'sd-immunity', 'Sinking',
    'Sinking ripples under quiet blue tones when tiredness feels twice as heavy as usual and standing up from bed takes Olympic willpower.',
    'Whenever gravity feels extra strong on tired shoulders, reach out casually so friendly company can help pull the gray blanket back.',
    'Heavy sleepy evenings get lighter the instant you share cozy company.',
    'Nothing inside Sinking demands fake bubbly pep talks right away. Sometimes a worn-out afternoon simply wants gentle encouragement beside you.',
    'Never carry drained afternoons solo when I am one quick text away.',
    'Float easy tonight knowing steady warmth is right beside you.'
  ],
  [
    'sd-i-wouldnt-ask-you', 2, 'sd-immunity', "I Wouldn't Ask You",
    "I Wouldn't Ask You fades gently across warm keys, holding sweet sincerity that shows up kindly without making anyone chase it.",
    'Real care arrives happily and willingly, simply glad to add ease and smiles to your day whenever you need a lift.',
    'Sincere warmth shows up cheerfully without asking anything heavy back.',
    "Inside I Wouldn't Ask You glows quiet ease, feeling grateful just to wish someone well before heading off to sleep.",
    'Take tonight gently knowing someone genuinely enjoys brightening your week.',
    'Receive kind encouragement effortlessly tonight.'
  ],
  // Sling (faces 3 & 4)
  [
    'sd-bambi', 3, 'sd-sling', 'Bambi',
    'Bambi opens softly over brass and warm acoustic strings, reminding you everyone still feels brand-new figuring busy weeks out inside.',
    'Cut yourself massive slack for still learning life smoothly on the fly. Keeping your gentle heart intact matters way more than perfect checklists.',
    'Staying kind to yourself while figuring days out keeps things bright.',
    'Every note of Bambi cherishes tender corners of your personality before noisy stress crowds them. Guard your peaceful mood kindly tonight.',
    'Move thoughtfully at your own comfy speed with zero apologies.',
    'Your gentle warmth is always worth protecting tenderly.'
  ],
  [
    'sd-amoeba', 3, 'sd-sling', 'Amoeba',
    'Amoeba glances kindly in the mirror, reminding perfectionists to trade harsh nitpicking for the exact patience you hand friends right away.',
    'Speak to yourself tonight just like you comfort somebody you adore when they feel stressed: warmly, brightly, and without scolding.',
    'Offer yourself the same sweetness you hand everyone else.',
    'Whenever Amoeba catches tired minds grumbling over tiny things, swap self-criticism for cozy soup, warm tea, and an early bedtime.',
    'Mornings always glow twice as kind when you lay off harsh grading tonight.',
    'Grace heals tired days way faster than pressure.'
  ],
  [
    'sd-partridge', 3, 'sd-sling', 'Partridge',
    'Partridge feels like warm sunbeams landing softly across wooden floors while dust dances slow and clocks stop nagging altogether.',
    'Claim one peaceful hour strictly for yourself before bedtime tonight, letting notifications wait patiently outside your door.',
    'One slow sunlit breather restores bright focus effortlessly.',
    'Everything inside Partridge hums softly like chamomile tea after long errands, rinsing stale stress right out of your mood.',
    'Leave noisy worries outside the room while you unwind nicely tonight.',
    'Let busy clocks wait peacefully outside for an hour.'
  ],
  [
    'sd-zinnias', 3, 'sd-sling', 'Zinnias',
    'Zinnias smells like fresh garden soil and patient pink petals lifting steadily toward sunlight, zero hurrying required.',
    'Tiny caring habits like eating well, resting eyes early, and enjoying playful laughs bloom into brighter weeks faster than stressful sprinting.',
    'Sweet blooms open happiest on calm, unhurried schedules.',
    'In Zinnias, tending small joyful details every afternoon builds bright happiness naturally around you.',
    'Keep watering what makes your heart smile gently every single week.',
    'Little daily kindnesses bloom into bright seasons ahead.'
  ],
  [
    'sd-blouse', 3, 'sd-sling', 'Blouse',
    'Blouse sings softly yet firmly enough to remind you how deeply your feelings, ideas, and everyday stories deserve warm listening.',
    'Around me, never fold your joy or worries tiny just to save five seconds. Share whatever sits on your heart freely.',
    'Your voice and comfort always deserve real attentive care.',
    'Putting on Blouse affirms clearly that gentle people deserve bright respect, thoughtful replies, and genuine warmth back.',
    'Whenever today felt lonely or brushed past, sit comfortably here where every word matters.',
    'Never tuck away your bright voice or real feelings.'
  ],
  [
    'sd-wade', 3, 'sd-sling', 'Wade',
    'Wade knows what tired ankles feel like moving carefully through busy schedules when even simple chores drag smoothly past dusk.',
    'Small gentle steps on exhausted weekdays still move you cleanly forward. Never measure a heavy week as if it cost zero effort.',
    'Gentle slow steps through busy days still move beautifully forward.',
    'Those steady guitars inside Wade let you pause right mid-afternoon to shake stiffness out cleanly before strolling again.',
    'Take easy shallow steps tonight until comfort catches back up.',
    'Small calm steps count hugely when battery runs low.'
  ],
  [
    'sd-harbor', 4, 'sd-sling', 'Harbor',
    'Harbor holds still glassy water tucked cozy behind stone walls while noisy gusts sweep past far outside in the dark.',
    'Let these notes and cheerful messages feel like calm harbor water whenever outside days feel noisy or rushed.',
    'Consider this little space your cozy harbor whenever weeks feel loud.',
    'Zero pressure waits anywhere inside Harbor, just friendly company, light jokes, and easy stillness while hectic tides drop down.',
    'Drop anchor warmly tonight and enjoy peaceful rest without excuses.',
    'Sink safely into calm comfort right here tonight.'
  ],
  [
    'sd-just-for-today', 4, 'sd-sling', 'Just For Today',
    'Just For Today keeps goals bite-sized and kind, shrinking big upcoming worries until all tonight asks is warm food and comfortable rest.',
    'Forget sorting next month cleanly tonight. Wrapping up today gently with one relaxed smile is plenty victory.',
    'Focusing calmly on just tonight keeps everything wonderfully manageable.',
    'Humming along with Just For Today relieves tight shoulders fast, turning big overwhelming calendars back into simple cozy hours.',
    'Tuck tomorrow cleanly inside morning\'s drawer and enjoy tonight freely.',
    'Leave tomorrow where it belongs and smile gently right now.'
  ],
  [
    'sd-joanie', 4, 'sd-sling', 'Joanie',
    'Joanie needs zero words at all, purely warm upright piano and sweet companionship curling softly beside you on the living room rug.',
    'Never overlook tiny joyful anchors on plain days: tasty snacks, fuzzy blankets, playful pets, or goofy videos shared together.',
    'Cozy little comforts brighten plain afternoons right away.',
    'Listening to Joanie works wonders when sleepy ears feel tired of words, offering gentle quiet applause just for getting through today.',
    'Keep one favorite small treat close by tonight while relaxing properly.',
    'Wrap tonight up in simple cozy comforts.'
  ],
  [
    'sd-reaper', 4, 'sd-sling', 'Reaper',
    'Reaper walks past old winter stress with calm sunshine in its chords, grinning softly over past hurdles you already cleared gracefully.',
    'Let go of worrying whether tomorrow might overwhelm you too. Look how smoothly stronger and brighter you grew past last season.',
    'Clear brighter mornings grow fast once old fears let go.',
    'Every mellow verse of Reaper brushes dust off old anxious habits, handing you fresher lighter hours right ahead.',
    'Rest easy tonight knowing brighter cheerful air already blew in.',
    'Your hardest days never define your brightest smiles.'
  ],
  [
    'sd-little-changes', 4, 'sd-sling', 'Little Changes',
    'Little Changes celebrates micro-upgrades like drinking extra water, catching sunset light, or pausing mid-stress to laugh once.',
    'Small cheerful routines brighten entire months way more reliably than huge stressful makeovers overnight.',
    'Tiny gentle upgrades stack up into genuinely bright weeks.',
    'Listening to Little Changes inspires cozy tweaks you actually enjoy keeping, one cheerful breath and sweet habit at a time.',
    'Proud of every little happy habit you nurture for yourself daily.',
    'Every small cheerful step counts more than you know.'
  ],
  [
    'sd-management', 4, 'sd-sling', 'Management',
    'Management closes Sling on wise soft light, encouraging busy helpers to refill their own sunny cups long before running completely dry.',
    'Listening early when eyes feel sleepy or schedules feel overstuffed shows wise self-care, never laziness.',
    'Knowing when to pause keeps your cheerful sparkle glowing steady.',
    'Like gentle reminders inside Management, protecting your own peace makes every bright moment afterward ten times sweeter.',
    'Pamper yourself nicely tonight first, okay?',
    'Rest cheerfully long before hitting empty.'
  ],
  // Charm (face 5)
  [
    'sd-nomad', 5, 'sd-charm', 'Nomad',
    'Nomad smiles softly at restless weeks spent rushing everywhere solo, reminding you cozy warmth always waits whenever you feel like setting your bag down.',
    'Whenever busy routines tire you out, remember you have steady cheerleaders right here rooting warmly for your happiness.',
    'Even busy travelers always have cozy warmth waiting safely nearby.',
    'Behind Nomad\'s breezy chords hides sweet comfort in sharing small moments instead of pushing silently through tired evenings alone.',
    'Come rest comfortably anytime life turns loud.',
    'You never have to wander through dull afternoons solo.'
  ],
  [
    'sd-sexy-to-someone', 5, 'sd-charm', 'Sexy to Someone',
    'Sexy to Someone dances effortlessly upbeat and charmed, capturing that sweet boost of feeling genuinely adored down to every little quirk.',
    'You never have to tweak your laugh, style, or mood to earn bright affection. Your genuine everyday self already charms easily.',
    'Being warmly adored exactly as yourself feels bright like sunshine.',
    'Putting on Sexy to Someone lifts gray moods instantaneously because lighthearted sincerity feels fun and wonderfully human.',
    'Keep expecting sincere smiles and playful warmth on every weekday.',
    'Never settle for anything less than warm genuine joy.'
  ],
  [
    'sd-second-nature', 5, 'sd-charm', 'Second Nature',
    'Second Nature hums breezily along like cheering up someone sweet without even glancing at a calendar, completely natural and easy.',
    'Checking how your day went and hoping you catch big smiles has genuinely turned into comfortable second nature for me.',
    'Wishing bright joy on your evening comes naturally every day.',
    'What feels loveliest inside Second Nature is effortless warmth humming lightly in the background of ordinary afternoons.',
    'Even in quiet spaces between busy classes or work, warm fondness stays bright.',
    'Easy affection stays bright without needing huge speeches.'
  ],
  [
    'sd-slow-dance', 5, 'sd-charm', 'Slow Dance',
    'Slow Dance sways calmly across Charm\'s olive-and-pink garden, proving delightful days unfold sweetest when nobody pushes the tempo.',
    'Give good afternoons plenty of room to breathe and bloom gently. Nothing joyful ever loses sparkle by moving softly.',
    'Unhurried days let every sweet detail shine clearly.',
    'Listening to Slow Dance feels like drifting barefoot across warm lily petals with zero alarm clocks ringing nearby.',
    'Move at whichever gentle speed keeps your smile effortless tonight.',
    'Move gently enough for every happy note to linger.'
  ],
  [
    'sd-thank-you', 5, 'sd-charm', 'Thank You',
    'Thank You bows happily over warm bass and keyboards, appreciating small kindnesses and steady smiles that quietly sweeten the whole year.',
    'Honestly thankful for your warm heart, playful sense of humor, and every pleasant memory we keep adding along the way.',
    'Quiet gratitude wraps ordinary afternoons in warm golden light.',
    'Putting on Thank You softens stressful edges right away because recognizing bright company brings instant calm grins.',
    'Thank you simply for making ordinary Tuesdays feel noticeably sweeter.',
    'Appreciation makes even sleepy evenings glow warmly.'
  ],
  [
    'sd-terrapin', 5, 'sd-charm', 'Terrapin',
    'Terrapin ambles unhurried across mellow keys with adorable calm, totally unfazed by everybody else sprinting through crowded mornings.',
    'Take zero shame in cozy slow evenings right after exhausting weeks. Unhurried comfort lets sunny energy regrow properly.',
    'Slow, steady hearts stay happiest and safest over long stretches.',
    'Nothing inside Terrapin forces blooms early before warm weather arrives naturally. Trust your own comfy cadence tonight.',
    'Slow cozy steps always stay welcome right here.',
    'There is zero timer on recovering bright, cheerful peace.'
  ],
  [
    'sd-juna', 5, 'sd-charm', 'Juna',
    'Juna sparkles bright with warm horns and playful ease, capturing that breezy joy when you drop guard and giggle freely.',
    'Being completely silly, candid, and unedited around me honestly keeps everything sunny. Stay delightfully comfortable whenever we talk.',
    'Unfiltered easy laughter lightens up whole afternoons immediately.',
    'Whenever Juna kicks in cheerfully, stuffy overthinking melts fast beneath playful sunshine. Welcome good laughs freely tonight.',
    'Hope your evening holds lots of light giggles and zero stiff stress.',
    'Let sunny laughter walk cleanly through tired rooms.'
  ],
  [
    'sd-add-up-my-love', 5, 'sd-charm', 'Add Up My Love',
    'Add Up My Love spins cheerful beside Slow Dance on vinyl, showing how small friendly texts, warm playlists, and quiet cheering add up effortlessly.',
    'Count every little smile, snack, and gentle check-in across this week; sweet everyday details quickly outshine minor stress.',
    'Little caring details stack smoothly into big comfort.',
    'Listening to Add Up My Love brings upbeat pep straight back into plain weekdays through tiny thoughtful surprises.',
    'Expect bright cheering and playful warmth tucked cleanly inside ordinary days.',
    'Small daily warmth keeps things wonderfully glowing.'
  ],
  [
    'sd-echo', 5, 'sd-charm', 'Echo',
    'Echo lets warm acoustic melodies float softly across dusk, just like comforting words lingering cheerfully hours past a stressful afternoon.',
    'Whenever doubtful whispers try stealing evening calm, replay bright affectionate words louder until confidence feels cozy again.',
    'Encouraging words stay softly echoing long past sunset.',
    'Notice how soothing Echo feels right before bed, wrapping sleepy thoughts up safely with gentle assurance.',
    'Keep this simple smile echoing cleanly tonight: you are genuinely appreciated.',
    'Let warm encouragement echo far louder than tired doubts.'
  ],
  [
    'sd-glory-of-the-snow', 5, 'sd-charm', 'Glory of the Snow',
    'Glory of the Snow opens crisp tiny blooms right through chilly leftovers of winter, joyful proof bright turns already start growing underneath gray.',
    'Even when days feel dull or busy right now, lively bright highlights are quietly lining up right around your corner.',
    'Little lilies always pop joyfully past cool cloudy mornings.',
    'Hearing Glory of the Snow lifts spirits delicately like spotting bright pastel buds along green lawn edges.',
    'Sunny ease returns lightly one petal at a time.',
    'Brighter afternoons already bloom beneath sleepy days.'
  ],
  [
    'sd-pier-4', 5, 'sd-charm', 'Pier 4',
    'Pier 4 rests calmly beside warm sunset ripples watching busy water go glassy and serene before starry evening settles in.',
    'Stop stirring daytime errands around inside tired thoughts before sleeping. Let cool breeze calm everything cleanly down.',
    'Letting ripples go still restores soft serenity before midnight.',
    'Charm ends smoothly on Pier 4 in pure peaceful acceptance, gifting you soft breath and gentle dreams tonight.',
    'Sleep deeply and warmly tonight; bright sunshine visits tomorrow too.',
    'Exhale cleanly and watch busy ripples settle smooth.'
  ],
  // diary 001 (face 6)
  [
    'sd-hello', 6, 'sd-diary', 'Hello? (feat. Rejjie Snow)',
    'Hello? bounces cheerfully into the room like a sunny afternoon text breaking quiet boredom right away with bright playful rhythm.',
    'Whenever a day drags endlessly slow, remember how fast one silly hi or cute photo flips boring afternoons cheerful.',
    'One lighthearted hello flips sleepy days bright fast.',
    'Listening to Hello? reminds me nothing stiff is ever needed for easy warmth, just spontaneous fun company.',
    'Always happy seeing your name shine cheerfully across my screen.',
    'One bright hi brings instant warmth anytime.'
  ],
  [
    'sd-flaming-hot-cheetos', 6, 'sd-diary', 'Flaming Hot Cheetos',
    'Flaming Hot Cheetos stays wonderfully goofy, candid, and bedroom-cozy, celebrating unedited feelings snacks and honest laughs.',
    'Feel free anytime to vent randomly, grab your favorite crunchy snacks, and keep life pleasantly lighthearted tonight.',
    'Sweet, silly honesty refreshes tired afternoons fast.',
    'Even playful classics like Flaming Hot Cheetos prove joyful warmth lives happily right next to everyday messiness.',
    'Tell me whichever random snack or silly meme made your day better.',
    'Lighthearted honesty always keeps spirits high.'
  ],
  [
    'sd-bomd', 6, 'sd-diary', 'B.O.M.D. (feat. Danny L Harle)',
    'B.O.M.D. bursts out shimmering with upbeat synth joy like unexpected glitter breaking playfully across a routine week.',
    'Go ahead and smile widely over every small treat or funny moment today without holding cheerful feelings back.',
    'Playful sparkles are always welcome right inside ordinary weeks.',
    'Every lively beat in B.O.M.D. practically invites spontaneous dancing around your room for two minutes just to shake off stress.',
    'Wishing bright unexpected laughs pop cleanly into your night.',
    'Grab small cheerful moments happily whenever they sparkle.'
  ],
  [
    'sd-4ever', 6, 'sd-diary', '4EVER',
    '4EVER pairs bouncy indie brightness with sincere affection that stays cheerful through sleepy moods and busy weeks alike.',
    'Exhausting schedules can never flatten warm appreciation for your bright heart. Counting on your smile stays joyful everyday.',
    'Sunny affection stays strong across busy schedules too.',
    'Listening to 4EVER leaves lingering grin warmth knowing good company stays genuine past day one.',
    'Keep smiling nicely tonight; somebody right here always roots loudly for you.',
    'Warm cheer stays firmly in your corner always.'
  ],
  [
    'sd-pretty-girl', 6, 'sd-diary', 'Pretty Girl',
    'Pretty Girl glows warmly in lo-fi bedroom comfort, smiling away fake perfection so real cozy you can relax completely.',
    'Sleepy eyes, messy hair, tired yawns, you never need fancy polish to feel completely appreciated and cared for here.',
    'Real affection cheers warmly for genuine cozy you every day.',
    'Every gentle loop inside Pretty Girl celebrates letting comfortable authenticity take front seat.',
    'Show up completely relaxed and real anytime, because you are lovely either way.',
    'Warm care loves every candid, cozy side of you.'
  ],
  [
    'sd-how-demo', 6, 'sd-diary', 'How (demo)',
    'How (demo) leaves soft acoustic warmth gently unpolished on purpose, sweet proof half-finished days still sound comforting and lovely.',
    'Even if tonight feels mid-way through messy tasks and sleepy yawns, drop perfection expectations and smile kindly at yourself.',
    'Unfinished days and gentle vibes are still completely worthy of rest.',
    'Just like How (demo), heartfelt warmth loves relaxed imperfect moments long before everything looks tidy.',
    'Go soak up sweet peaceful rest tonight; tomorrow arrives warmly.',
    'Treat yourself tenderly while every good chapter unfolds.'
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
  holidayContinueBtn: document.getElementById('holidayContinueBtn'),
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
    butterfly: 1.32,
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

  function playSfxClip(path, { gain = SFX_BASE_GAIN, maxDuration = null, delaySec = 0, playbackRate = 1, fadeIn = null, fadeOut = null, onFallback = null } = {}) {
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

          const fadeInSec = (fadeIn !== null && Number.isFinite(fadeIn))
            ? Math.min(playDur * 0.35, Math.max(0.01, fadeIn))
            : Math.min(0.05, Math.max(0.018, playDur * 0.14));
          const fadeOutSec = (fadeOut !== null && Number.isFinite(fadeOut))
            ? Math.min(playDur * 0.45, Math.max(0.03, fadeOut))
            : Math.min(0.22, Math.max(0.08, playDur * 0.28));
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
          // Smooth HTMLAudio fade-in and fade-out ramps
          const fadeInMs = (fadeIn !== null && Number.isFinite(fadeIn)) ? Math.max(15, fadeIn * 1000) : 45;
          const fadeOutMs = (fadeOut !== null && Number.isFinite(fadeOut)) ? Math.max(40, fadeOut * 1000) : 160;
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
            if (elapsed < fadeInMs) {
              el.volume = Math.max(0.01, targetVol * (elapsed / fadeInMs));
            } else if (activeDurMs > (fadeInMs + fadeOutMs + 20) && elapsed >= activeDurMs - fadeOutMs) {
              const rem = Math.max(0, activeDurMs - elapsed);
              el.volume = Math.max(0.005, targetVol * (rem / fadeOutMs));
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

  function playButterflyFlap({ gain = AUDIO_GAIN_CONFIG['slow-dance'].butterfly, maxDuration = 3.2, fadeIn = 0.03, fadeOut = 0.16, delaySec = 0 } = {}) {
    unlock();
    const files = AUDIO_FILES['slow-dance'];
    if (files && files.butterfly) {
      playSfxClip(files.butterfly, {
        gain,
        maxDuration,
        fadeIn,
        fadeOut,
        delaySec,
        onFallback: () => playFilteredNoise({ duration: 0.45, gain: 0.16, freq: 900, freqEnd: 1600 }),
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

let hasShownHolidaySplashThisVisit = false;

function waitForHolidayStepDismiss(holdMs, interactive = false) {
  return new Promise((resolve) => {
    let settled = false;
    let tid = null;
    const cleanup = () => {
      if (tid !== null) { clearTimeout(tid); tid = null; }
      if (dom.holidayContinueBtn) dom.holidayContinueBtn.removeEventListener('click', onContinue);
      dom.holidaySplashOverlay.removeEventListener('click', onOverlayClick);
      document.removeEventListener('keydown', onKeyDown);
    };
    const done = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onContinue = (e) => {
      if (e) e.stopPropagation();
      done();
    };
    const onOverlayClick = () => {
      if (interactive) done();
    };
    const onKeyDown = (e) => {
      if (!interactive) return;
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        done();
      }
    };
    if (interactive) {
      if (dom.holidayContinueBtn) dom.holidayContinueBtn.addEventListener('click', onContinue);
      dom.holidaySplashOverlay.addEventListener('click', onOverlayClick);
      document.addEventListener('keydown', onKeyDown);
    }
    if (holdMs > 0) tid = setTimeout(done, holdMs);
  });
}

async function runHolidaySplashCard({ badge, headline, subtext, holdMs, buttonText = '', interactive = false }) {
  dom.holidayBadgeText.textContent = badge;
  dom.holidayHeadline.textContent = headline;
  dom.holidaySubtext.textContent = subtext;
  if (dom.holidayContinueBtn) {
    dom.holidayContinueBtn.textContent = buttonText || 'Continue';
    dom.holidayContinueBtn.hidden = !interactive;
  }
  dom.holidaySplashOverlay.classList.toggle('is-interactive', interactive);
  dom.holidaySplashOverlay.classList.remove('is-fading-out', 'is-visible');
  dom.holidaySplashOverlay.setAttribute('aria-hidden', interactive ? 'false' : 'true');
  dom.holidaySplashOverlay.hidden = false;
  void dom.holidaySplashOverlay.offsetWidth;
  dom.holidaySplashOverlay.classList.add('is-visible');
  if (interactive && dom.holidayContinueBtn && !dom.holidayContinueBtn.hidden) {
    requestAnimationFrame(() => dom.holidayContinueBtn.focus({ preventScroll: true }));
  }

  await waitForHolidayStepDismiss(holdMs, interactive);

  dom.holidaySplashOverlay.classList.remove('is-visible', 'is-interactive');
  dom.holidaySplashOverlay.classList.add('is-fading-out');
  await wait(prefersReducedMotion() ? 200 : CUTSCENE_TIMINGS.holidayFadeOutMs);
  dom.holidaySplashOverlay.hidden = true;
  dom.holidaySplashOverlay.setAttribute('aria-hidden', 'true');
  dom.holidaySplashOverlay.classList.remove('is-fading-out');
  if (dom.holidayContinueBtn) dom.holidayContinueBtn.hidden = true;
}

(async function runStartupSequence() {
  await initialAuthReadyPromise;
  maybeSendVisitNoticeOnOpen();
  const ctx = getPHTContext();
  if (ctx.holiday && !hasShownHolidaySplashThisVisit) {
    hasShownHolidaySplashThisVisit = true;
    if (ctx.holiday.isBirthday && ctx.holiday.followUp) {
      await runHolidaySplashCard({
        badge: `${ctx.holiday.category} • ${ctx.weekday} (PHT)`,
        headline: ctx.holiday.headline,
        subtext: ctx.holiday.subtext,
        holdMs: 2200,
        buttonText: 'Next ✨',
        interactive: true,
      });
      await wait(CUTSCENE_TIMINGS.postHolidayPauseMs);
      await runHolidaySplashCard({
        badge: ctx.holiday.followUp.badge,
        headline: ctx.holiday.followUp.headline,
        subtext: ctx.holiday.followUp.subtext,
        holdMs: 7500,
        buttonText: 'Open Envelopes ✨',
        interactive: true,
      });
    } else {
      await runHolidaySplashCard({
        badge: `${ctx.holiday.category} • ${ctx.weekday} (PHT)`,
        headline: ctx.holiday.headline,
        subtext: ctx.holiday.subtext,
        holdMs: CUTSCENE_TIMINGS.holidayHoldMs,
        interactive: false,
      });
    }
  }
  if (getActiveDesignTheme().hasHouses && (!currentSupabaseSession || !state.houseChosen)) {
    openSortingHatOverlay({ allowClose: false });
  } else {
    document.body.classList.remove('app-is-veiled');
  }
})();
