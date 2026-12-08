# Vaultline — Daily Vault Race

Crack today’s vault faster than anyone. Then build one nobody else can crack.

Vaultline is a Devvit Web game for Reddit. Choose **Today’s Vault**, **Create Vault**, or **Chase a Vault**. The shared 8×8 daily vault changes at **00:00 UTC**. The mission briefing explains the goal before the clock starts: collect the diamond, then escape. Use the arrow keys or tap adjacent tiles to move. Cyan corners mark safe steps. The Wait button, Space, or a tap on your own tile waits a turn.

Police patrols and lasers advance after every move or wait. A police dog only catches the thief if they end the turn on the same tile. Padlocks clear after you take the diamond. Follow one-way arrows and look for matching marks on connected vents. Avoid black pits and enter mines only when the lamp is green. The laser beam shows whether the tile is dangerous on the next move. The briefing lists what is in that vault. Hover or focus a tile to check its rules and timing. Sound effects are on by default; music is opt-in.

## The race clock

- Your first ranked clear is final. The score adds up server-measured time spent in **all** attempts, including abandoned and caught runs. Time between attempts is off the clock.
- A catch adds **10 seconds**. An optional hint adds **20 seconds**, up to three per UTC day. Each attempt closes after five minutes or at UTC rollover, whichever comes first. Reopening a saved attempt resumes its clock and position.
- The leaderboard opens on the first verified escape. Standings sort by time including penalties, then fewer attempts, fewer moves, and earliest clear. You can see your verified rank even if you are outside the top ten.
- Use the Dossier to copy your result or explicitly post it to the day’s thread. Result lines look like `Cracked in 41s, 2 tries`.

## Create and chase

Any signed-in Reddit player can name and build one vault per UTC day. Use templates, undo, and redo in the editor. Record your own escape before publishing; editing the layout invalidates that proof. The editor rates a proven vault from **3 to 5 stars** based on the shortest safe escape. Player vaults are open to chases for **72 hours**, then archive. Your loot stays with you when anyone chases your vault.

Chase shows live vaults other Reddit players published. Browse the latest unplayed vaults or search by Reddit username, with or without `u/`. Each vault tracks its three fastest real clears. A vault published today needs at least five distinct raiders today to qualify for **Vault of the Day**. Raiders can report a vault after playing it. Three distinct reports hide it. The **View Vaultline Raid Reports** moderator menu shows recent reports and hides.

## Verification

Authenticated Reddit identity, attempts, drafts and standings use Devvit Redis. The server accepts one legal move at a time and replays the saved moves before awarding a result. It also replays the creator's escape before publishing a player vault.

Daily layouts are deterministic from the UTC date and have open side rooms and four-tile patrol loops. The solver searches location, loot status, and hazard phase together, verifies each escape, and scores candidates on PAR, misleading branches, tight timing, and few near-optimal routes. Verified layouts have PAR 16–28, at most three shortest spatial routes and 12 within four moves of PAR, at least three decoy branches, and bounded security density. Wait timings are grouped, and loops within either leg of a route are excluded. Symmetry-normalized hashes prevent duplicates; if a new layout fails verification, the last verified layout is used. Tests cover December 8–20, 2026.

```bash
npm ci
npm run test:types
npm run lint
npm run test:unit
npm run build
```

Type checks run with TypeScript 7. Type-aware ESLint still uses TypeScript 6’s JavaScript compiler API.

## Local development

Run `npm ci` and `npm run dev:local` with Node.js 24. Open `http://127.0.0.1:4177/` for the game or `/splash.html` for the feed preview. The local server uses the game’s Hono API with an in-memory Redis adapter. Frontend edits hot reload, and restarting the server resets local progress.

## Private Devvit playtest

Use Node.js 24 for the repository tooling. From the repo root, run:

```bash
npx devvit login
npx devvit upload
npx devvit playtest r/vaultline_heist_dev
```

In the test subreddit, use the moderator menu **Post Today’s Vaultline Race**, then **Pin Vaultline Race Rules** on the new post. Creating posts and adding comments require explicit actions.
