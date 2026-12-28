# The Hogwarts Owl Post

A single-page, responsive Hogwarts-themed **Dice Roll, Owl Letter & Personal Bulletin Board App** featuring all four houses, two complete batches of letters (`44` total), an unlockable Endless Mode, cross-device progress sync, and shareable bulletin boards.

No build step or dependencies required. Pure HTML, CSS, and vanilla JavaScript ready to run in VS Code or host directly on GitHub Pages.

## Key Features

- **Four Hogwarts Houses (Guest Prompt on Load, Remembered When Signed In):** Choose **Gryffindor**, **Hufflepuff**, **Ravenclaw**, or **Slytherin** via the Sorting Hat on startup (or anytime via the **House** button in the header). Guests see the Sorting Hat every time the website opens/refreshes; once you pick a house and sign in right after (or reload while signed in), your chosen house is remembered automatically without popping up again on load. Switching houses changes only the visuals and opening greeting.
- **Stylized Web Audio SFX & Ambient Score:** Toggle **Sound** in the header to mute or unmute synthesized celesta/lute loops (switching automatically between the main Owl Post score and the Bulletin Board score), house-specific spell dice rolls, stylized snowy owl hoots, Hogwarts Express steam/horn transitions, harmonized parchment/wax-seal letter sounds, and soft magical button clicks.
- **Light & Dark Mode:** Toggle between warm daylight parchment and cozy night common-room palettes.
- **Smooth Cutscenes:** Single continuous-deceleration 3D dice roll (`3.2s`), lesson reveal card, snowy owl delivery (`3.0s`), and staggered parchment letter unfolding.
- **22 Lessons × 2 Distinct Batches (`44` Letters) + Endless Mode:** Rotating her names (`Nicole`, `Carla`, `Ecalla`) and mixing emojis lightly (`🥺`, `❤️`, `🎉`, `🎊`, `✌️`, `🔥`) in grounded English. Completing all 22 lessons unlocks a **Batch Complete** modal with hover explanations to either reset into a fresh batch or enter **Endless Mode** (returning to Archive Mode auto-resets to a fresh batch).
- **Philippine Standard Time (UTC+8 / PHT) & 2027 Holidays:** Detects morning, afternoon, evening, and late night in `Asia/Manila`, adapts letter openings, shows a slow holiday splash before the Sorting Hat on Proclamation No. 1427, s. 2026 holidays and Valentine's Day, and delivers heartfelt special letters on Valentine's Day, Christmas, and New Year.
- **Same-Page Personal Bulletin Board (Hogwarts Express Transition):** Click **Board** to ride a smooth single-page Hogwarts Express train pass directly into her customizable board:
  - Pin up to `25` messages per board with a slow 3D closing-envelope animation (`insert -> flap front & fold -> wax seal -> pin`).
  - Tap any pinned envelope to read it, rename boards, customize board textures (`Classic Cork`, `Warm Parchment`, `Night Linen`, `Quiet Sage`), create new boards when full (`25/25`), and switch between previous boards anytime.
  - **Share Boards by File:** Export any board as a `.json` file (`Export Board`) and import shared boards (`Import Board`).
- **Email Sign-In & Cloud Sync (Supabase Free Tier):** Click **Sign in** in the header to sign in via **Magic Link / Email OTP** or **Email & Password** (no Google OAuth or billing required). Unauthenticated visitors stay cleanly in **Local-only** guest mode (`localStorage`). Signed-in users sync letters, archive, Endless messages, house, theme, and bulletin boards to Supabase Postgres with Row Level Security (`auth.uid()`) and Supabase Realtime across devices.
- **Opt-In Automatic Check-Ins & Transcripts:** On the Bulletin Board, everything stays private by default. When enabled, opening the site and pinning new notes automatically send check-ins/transcripts to the other party's Gmail via FormSubmit.

## Setting Up Supabase Auth, Postgres & Realtime (Free, Zero Google Billing)

1. Create a free project at [supabase.com](https://supabase.com/).
2. Open **SQL Editor → New Query**, paste the contents of [supabase-setup.sql](supabase-setup.sql), and click **Run** (creates `public.owl_post_progress`, per-user RLS policies on `auth.uid()`, and enables Realtime).
3. In **Authentication → URL Configuration**, add your GitHub Pages URL (e.g., `https://yourusername.github.io/your-repo/`) and local Live Server URL (e.g., `http://127.0.0.1:5500/index.html`) to **Redirect URLs** and set **Site URL**.
4. In **Project Settings → API**, copy your **Project URL** (`SUPABASE_URL`) and **anon / publishable key** (`SUPABASE_ANON_KEY`)—**never** expose the `service_role` key on the client.
5. Supply them in one of three ways:
   - Inject `window.__ENV__ = { SUPABASE_URL: '...', SUPABASE_ANON_KEY: '...' };` via an optional `env.js` loaded before `app.js` (or your hosting build step), OR
   - Set `SUPABASE_CONFIG.url` and `SUPABASE_CONFIG.anonKey` at the top of [app.js](app.js), OR
   - Paste them once in the **Sign in** modal setup box on first visit.

## Old Google Setup Cleanup Checklist

- Removed Google Identity Services SDK (`https://accounts.google.com/gsi/client`) from `index.html`.
- Removed `GOOGLE_SYNC_CONFIG`, Google Drive `appDataFolder` API calls, and Google sign-in UI.
- In [Google Cloud Console](https://console.cloud.google.com/): you can delete or revoke your unused OAuth 2.0 Web Client ID and disable the Google Drive API if you created a project solely for this site.

## Authorizing Gmail Delivery on GitHub Pages

1. Push `index.html`, `styles.css`, `app.js`, and `README.md` to your GitHub repository and enable **GitHub Pages**.
2. Open the live GitHub Pages URL, go to **Board**, turn on **Optional: Automatic Check-Ins & Transcripts**, and send one test notice.
3. FormSubmit will email a **one-time activation link** to your Gmail. Click that link once to authorize your GitHub Pages domain.

## How to Run in VS Code

1. Open this folder in VS Code.
2. Right-click `index.html` and select **Open with Live Server**.

## Previewing Holidays & Times

Add query parameters to the URL:
- `?previewDate=2027-01-01` (New Year's Day)
- `?previewDate=2027-02-14` (Valentine's Day)
- `?previewDate=2027-12-25` (Christmas Day)
- `?previewHour=8` (Morning PHT tone)
