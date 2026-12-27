# The Hogwarts Owl Post

A single-page, responsive Hogwarts-themed **Dice Roll & Owl Letter App** featuring all four houses, two complete batches of letters (44 total), a talking Sorting Hat intro, and an unlockable Endless Mode.

No build step or dependencies required. Pure HTML, CSS, and vanilla JavaScript ready to run in VS Code.

## Key Features

- **Four Hogwarts Houses (On Load & Anytime):** Choose **Gryffindor**, **Hufflepuff**, **Ravenclaw**, or **Slytherin** via the Sorting Hat cutscene on load (or anytime from the header). The Sorting Hat speaks and fades out completely **before** the house design updates. Switching houses changes only the visuals; archives and Endless Mode messages stay intact.
- **Light & Dark Mode:** Toggle between warm daylight parchment and cozy night common-room palettes for every house.
- **Slow Cinematic Cutscenes:** Two-phase readable 3D dice turns (`4.6s`), gentle pause on the landed die, slow lesson reveal fade card, calm owl flight (`6.4s`), and staggered parchment letter unfolding. All timings are editable in `CUTSCENE_TIMINGS` inside [app.js](app.js).
- **22 Lessons × 2 Distinct Letter Batches (44 Letters):** Written in plain, grounded English with zero em dashes and zero Tagalog mixes, rotating her names (`Nicole`, `Carla`, `Ecalla`) and mixing emojis lightly (`🥺`, `❤️`, `🎉`, `🎊`, `✌️`, `🔥`) without repeating the same emoji back-to-back.
- **Batch Completion Popup & Unlockable Endless Mode:** Once all 22 lessons in a batch are opened, a completion modal lets her hover/focus each option to preview what happens:
  - **Reset & Start Fresh Batch:** Resets the Archive to `0/22` and switches to a new batch of letters.
  - **Enter Endless Mode:** Only unlocked after finishing a batch. Replaces the Archive button with a **Messages** log showing every letter received in Endless Mode. Returning to **Archive Mode** automatically resets to a fresh new batch.
- **Philippine Standard Time (UTC+8 / PHT) & 2027 Holidays:** Automatically detects morning, afternoon, evening, or late night plus day of week in `Asia/Manila`, adapts letter openings, and fades in a slow holiday splash **before** the Sorting Hat on all Proclamation No. 1427, s. 2026 holidays (10 regular, 8 special non-working, 1 special working, plus configurable Eidul Fitr / Eidul Adha slots) and Valentine's Day. Valentine's Day, Christmas (Dec 24–25), and New Year (Dec 31–Jan 1) deliver special heartfelt event letters.
- **House-Matched Greetings:** Each house adjusts only the opening salutation while keeping the body voice honest and consistent.

## Previewing Holidays & Times

Add query parameters in your browser URL while running Live Server:
- `?previewDate=2027-01-01` (New Year's Day)
- `?previewDate=2027-02-14` (Valentine's Day)
- `?previewDate=2027-12-25` (Christmas Day)
- `?previewHour=8` (test morning PHT letter tone)

## How to Run in VS Code

1. Open this folder in VS Code.
2. Right-click `index.html` and select **Open with Live Server**.
   *(Or open `index.html` directly in any modern browser.)*

## Personalization

Open [app.js](app.js) and edit:
- `PERSONALIZATION` (`namePool`, `emojiPool`, `salutationStyles`, `signOffLines`)
- `CUTSCENE_TIMINGS` (dice, reveal, owl, Sorting Hat, and letter timings)
- `LESSONS` (both `batches[0]` and `batches[1]` for every lesson)
- `HOUSES` (Sorting Hat lines and house titles)
