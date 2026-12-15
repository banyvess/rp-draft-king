# RP DRAFT KING 👑

A mobile-first draughts (checkers) game with **flying kings**, built with React + Vite + Tailwind CSS and Supabase.

- **2 Players** on the same phone
- **Vs AI Robot** — Easy, Medium, Hard (minimax with alpha-beta pruning)
- **Online** — create/join rooms with a 6-letter code or an invite link, live moves
- **Top 100 Leaderboard** — points for online wins and AI wins
- **Background music** — the admin uploads songs that play for everyone; players can save songs for offline play or download them
- **Themes** — Classic Wood and Dark Mode
- Green dots for legal moves, captured counts, Undo / Restart / Resign, confetti, sound effects and vibration on capture

---

## Game rules

| Rule | Details |
|---|---|
| Board | 8×8, 12 pieces each. Red (Player 1) at the bottom moves first; Black (Player 2) at the top. |
| Pawns | Move 1 square diagonally forward. Capture forward by jumping. |
| Captures | **Mandatory.** Multi-jumps must be completed. A captured piece is removed at the end of the move and can't be jumped twice. |
| Kings | A pawn reaching the far row becomes a King. Kings **fly**: any distance diagonally, forwards or backwards, and capture from a distance, landing on any empty square beyond. |
| Winning | Opponent has no pieces or no legal moves. |
| Draw | 80 half-moves in a row of only king moves without a capture. |

Change rules in `RULES` at the top of `src/game/logic.js` (e.g. `pawnsCaptureBackward: true`).

---

## 1. Run it on your computer

You need **Node.js 20 or newer** (https://nodejs.org).

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173). To try it on your phone on the same Wi-Fi, run `npm run dev -- --host` and open the "Network" address.

Offline and AI modes work right away. Online play, the leaderboard, accounts and music need Supabase (step 2).

---

## 2. Set up Supabase (online, leaderboard, music)

1. Create a free project at https://supabase.com.
2. **Database:** open **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, and click **Run**. It creates the tables, security rules, the `music` storage bucket and realtime. It is safe to run again later.
3. **Keys:** open **Project Settings → API**. Copy `.env.example` to `.env` and fill in:
   ```
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-or-publishable-key
   ```
   The anon/publishable key is meant to be public; the database rules in `schema.sql` protect the data. **Never** put the `service_role` / secret key in this app.
4. **Email sign-in:** in **Authentication → Sign In / Providers → Email**, keep **Confirm email ON**. The admin account depends on a confirmed email.
5. **Redirect URLs:** in **Authentication → URL Configuration**, set **Site URL** to where the game lives (e.g. `https://your-game.netlify.app`) and add `http://localhost:5173` under **Redirect URLs** for development.
6. Restart `npm run dev` after editing `.env`.

### Google sign-in (optional)

1. In Google Cloud Console → **APIs & Services → Credentials**, create an **OAuth client ID** (Web application).
2. Under **Authorized redirect URIs** add: `https://your-project-id.supabase.co/auth/v1/callback`
3. In Supabase → **Authentication → Sign In / Providers → Google**, turn it on and paste the Client ID and Client Secret.

---

## 3. Become the Admin

Sign in with **banyvess@gmail.com** (Google, or email + password and click the confirmation email). You get an **ADMIN** badge, and **Settings** shows the **Admin · Background Music** panel:

- **Upload** MP3 / M4A / OGG / WAV files (max 50 MB each) — they start playing for every player.
- **Reorder**, **rename**, **hide/show** and **delete** songs. Changes reach everyone's player live.

Admin rights are checked by the database (`is_admin()` in `schema.sql`), not just the app, so nobody else can upload. To use another admin email, change it in both `supabase/schema.sql` and `ADMIN_EMAIL` in `src/online/supabase.js`, then run the SQL again.

---

## 4. Points

| Result | Points |
|---|---|
| Online win | +25 |
| Online draw | +5 each |
| Online loss | −5 (never below 0) |
| Beat AI — Easy / Medium / Hard | +3 / +8 / +15 (max one AI reward every 2 minutes) |

Online games that end before move 6 give no points (stops quick-resign farming). Points can only be changed by the database functions, never directly from the app.

**Online timeout:** if your opponent doesn't move for 2 minutes, a **Claim Win** button appears.

---

## 5. Music for players

- The music bar at the bottom plays the admin's playlist on a loop. Phone browsers only allow sound after the first tap, so music starts on your first tap.
- Tap the bar to open the playlist:
  - **Save offline** keeps the song inside the app so it plays with no internet. Needs HTTPS (or localhost).
  - **Download** saves the file to your device.
- Turn music or sound effects off, and change the volume, in **Settings**.

---

## 6. Deploy

Any static host works (Netlify, Vercel, Cloudflare Pages, GitHub Pages):

- **Build command:** `npm run build`
- **Output folder:** `dist`
- **Environment variables:** add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the host's settings. They are baked in at build time, so redeploy after changing them.
- Add the live URL to Supabase **Authentication → URL Configuration** (step 2.5).

The app uses `#/...` links, so no server rewrite rules are needed.

---

## Project structure

```
index.html
vite.config.js
supabase/schema.sql        Database tables, security rules, storage, game functions
src/
  main.jsx                 Entry point
  index.css                Tailwind + a few mobile tweaks
  App.jsx                  Screens/navigation (hash routes), settings, sign-in state, music player
  game/
    logic.js               Rules: moves, flying kings, captures, win/draw, save format
    ai.js                  AI robot: minimax + alpha-beta, Easy/Medium/Hard
    useGame.js             Local game state with Undo (saved across refresh)
    sfx.js                 Sound effects (Web Audio) + vibration
  online/
    supabase.js            Auth, profiles, leaderboard, music, online rooms
  components/
    Board.jsx              Board, tap-to-move, green dots, animations, themes
    Piece.jsx              Red/Black pieces with crown for kings
    MusicPlayer.jsx        Background music bar + playlist (offline save, download)
    SignIn.jsx             Google / email / magic-link sign-in
    UI.jsx                 Buttons, icons, dialogs, player bars, win popup + confetti
  pages/
    Home.jsx               Main menu
    OfflineGame.jsx        2 players, same phone
    AIGame.jsx             Vs AI robot
    OnlineLobby.jsx        Create / join / open games
    OnlineGame.jsx         Live online match
    Leaderboard.jsx        Top 100
    Settings.jsx           Account, themes, sound, admin music panel
```

### Screens (links)

| Link | Screen |
|---|---|
| `#/home` | Main menu |
| `#/offline` | 2 Players |
| `#/ai/easy` · `#/ai/medium` · `#/ai/hard` | Vs AI |
| `#/online` | Online lobby |
| `#/join/ABC123` | Join a room by code (invite link) |
| `#/room/<id>` | Online match |
| `#/leaderboard` | Top 100 |
| `#/settings` | Settings + admin panel |

---

## Android app (Google Play) with PWABuilder

The app is a full PWA: `public/manifest.json`, icons (normal + maskable), `public/sw.js`
(opens offline; Offline and Vs AI work with no internet) and store screenshots.

1. **Deploy** the site (Vercel / Netlify / Cloudflare Pages) with the `.env` values set in the
   host's environment variables. Build command `npm run build`, output folder `dist`.
2. In Supabase → **Authentication → URL Configuration**, set **Site URL** to your live address
   and add it to **Redirect URLs** (Google sign-in returns there).
3. Open **https://www.pwabuilder.com**, paste your live URL (e.g. `https://your-site.app`) and
   press **Start**. The manifest and service worker should show green.
4. **Package For Stores → Android → Generate Package.** Keep the package ID it suggests or
   use your own (e.g. `app.rpdraftking.twa`). Download the zip.
5. From that zip, open `assetlinks.json` and copy it into this project at
   `public/.well-known/assetlinks.json`, then redeploy. Check
   `https://your-site.app/.well-known/assetlinks.json` opens in the browser.
   (Without it, the app shows a browser address bar at the top.)
6. In **Google Play Console**: create the app, upload the `.aab` from the zip
   (Testing → Internal testing first), fill in the store listing (you can use
   `public/screenshots/*.jpg` and `public/icon-512x512.png`).
7. **Keep the `signing.keystore` and `signing-key-info.txt` from PWABuilder safe.** You need
   them for every future update. If you use Play App Signing, also add Google's SHA-256
   fingerprint (Play Console → Setup → App signing) to `assetlinks.json`.

Updating the game later: just redeploy the website — the Android app loads it, no new
`.aab` needed (except to change the app name/icon). To force phones to drop old cached
files, change `VERSION` at the top of `public/sw.js`.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Online features are not set up yet" | `.env` is missing or wrong. Restart `npm run dev` after editing it. |
| No ADMIN badge for banyvess@gmail.com | Confirm the email (check inbox/spam), then sign out and in again. |
| Upload fails with "permission" | Run `supabase/schema.sql` again; make sure you're signed in as the confirmed admin. |
| Online moves don't appear live | Check `rooms` is enabled in **Database → Publications → supabase_realtime** (the SQL adds it). |
| Google sign-in returns to the wrong page | Fix **Site URL / Redirect URLs** in Supabase (step 2.5). |
| No music | Tap anywhere once; check music is on in Settings; the admin must have uploaded at least one visible song. |
| "Save offline" missing | Needs HTTPS (or localhost) and a browser with the Cache API. |
| Online "Game out of sync" | The app reloads the game automatically; just make your move again. |

## Known limits

- The database checks turn order and move numbers, and each player's app checks every opponent move against the rules and warns if one is illegal. A full server-side rules check would need a Supabase Edge Function.
- AI wins can't be proven to the server, so AI points rely on the 2-minute limit.
