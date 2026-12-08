# Vaultline — Daily Vault Race

Crack today’s vault faster than anyone. Then build one nobody else can crack.

Vaultline is a Devvit Web game for Reddit. Choose **Today’s Vault**, **Create Vault**, or **Chase a Vault**. The shared 8×8 daily vault changes at **00:00 UTC**. The mission briefing explains the goal before the clock starts: collect the diamond, then escape. Use the arrow keys or tap adjacent tiles to move. Space or a tap on your own tile waits a turn.

Police patrols and lasers advance after every move or wait. Diamond gates open after you take the diamond. Enter one-way turnstiles in the direction of their arrows, cross pressure plates without waiting, and use paired vents to move between grates. New players can finish an untimed practice vault with a highlighted first move. Sound effects are on by default; music is opt-in.

## The race clock

- Your first ranked clear is final. The score adds up server-measured time spent in **all** attempts, including abandoned and caught runs. Time between attempts is off the clock.
- A catch adds **10 seconds**. An optional hint adds **20 seconds**, up to three per UTC day. Each attempt closes after five minutes or at UTC rollover, whichever comes first. Reopening a saved attempt resumes its clock and position.
- Standings sort by time including penalties, then fewer attempts, fewer moves, and earliest clear. The top ten appear after five distinct racers enter. You can see your own verified rank even if the crowd board is hidden or you are outside the top ten.
- Use the Dossier to copy your result or explicitly post it to the day’s thread. Result lines look like `Cracked in 41s, 2 tries`.

## Create and chase

After a ranked clear or practice clear, choose a preset title and build up to one vault per UTC day. Templates, undo and redo are available in the editor. Record your own escape before publishing; editing the layout invalidates that proof. Player vaults are open to raids for **72 hours**, then archive. Your loot stays with you when anyone raids your vault.

The raid queue offers up to three unplayed vaults, prioritizing recent player creations and a spread of difficulties. Ten labeled Crew layouts fill empty slots. Each vault tracks its three fastest real clears. A player vault published today needs at least five distinct raiders today to qualify for **Vault of the Day**. Raiders can report a vault after playing it. Three distinct reports hide it. The **View Vaultline Raid Reports** moderator menu shows recent reports and hides.

## Verification

Authenticated Reddit identity, attempts, drafts and standings use Devvit Redis. The server accepts one legal move at a time and replays the saved moves before awarding a result. It also replays builder proofs and rejects vaults that fall outside the Medium–Brutal validation limits.

Daily layouts are deterministic from the UTC date, use symmetry-normalized hashes, and fall back to the last verified layout if generation cannot supply a new one. The solver checks Hard or Brutal difficulty, PAR 16–28, at most three shortest spatial routes and 12 routes within four moves of PAR, at least three decoy branches, and limits on patrol cycles, laser timing and hazard density. Alternative routes group wait timings and exclude loops within either leg of the route. The December 8–20, 2026 schedule is covered by tests.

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
