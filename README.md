# Vaultline — Daily Vault Race

> **Crack today’s vault faster than anyone. Then build one nobody else can crack.**

Vaultline is a turn-based heist puzzle for Reddit. Collect the diamond, make it to the exit, and see how your time stacks up. When you’re ready to switch sides, design a vault and challenge the community to crack it.

![Vaultline lobby with Today’s Vault, Create Vault, and Chase a Vault](docs/screenshots/lobby.jpg)

## Today’s Vault

Everyone gets the same 8×8 puzzle each day. A new vault opens at **00:00 UTC**. Read the mission briefing before starting the clock, then use the **arrow keys** or tap an adjacent square to move. Press **Space**, tap your own square, or use **Wait** to advance a turn.

![A timed daily vault with the thief, a police patrol, a dog, vents, and a locked exit](docs/screenshots/daily-race.jpg)

- **Read the room.** Cyan corners mark safe next steps. Avoid the police’s lit square and the dog’s next patrol position. An empty laser tile or a mine with a green lamp is safe to enter; it stays that way while you stand on it. Match the markings on paired vents and collect the diamond to unlock the exit.
- **Race the clock.** Your score includes time spent in every attempt. A catch adds **10 seconds**; each optional hint adds **20 seconds**, with three hints per day. You can resume a saved run before its five-minute limit or UTC rollover.
- **Claim your first clear.** The first verified escape opens the leaderboard. Standings sort by time including penalties, then fewer attempts, fewer moves, and earliest clear. The Dossier lets you copy your result or choose to share it on the race thread.

## Create Vault

Any signed-in Reddit player can publish **one vault per UTC day**. Start with a blank board or a template, give it a name, and place walls, traps, vents, gates, and patrols. Undo and redo make it easy to try another arrangement.

**Prove your escape before publishing.** Play your own vault from start to finish. The server replays that route, and the editor gives the vault **3–5 difficulty stars** based on the shortest safe escape. Your solution stays private; changing the layout requires a new proof.

![The vault editor with a named layout, build tools, and a proven escape](docs/screenshots/vault-editor.jpg)

## Chase a Vault

Browse vaults published by other Reddit players, or search by Reddit username. Each vault stays open for **72 hours** and shows its three fastest verified clears. Chase a friend’s design, improve your time, or try to take the top spot on their board.

![The Chase screen with Reddit username search and a player-created vault](docs/screenshots/chase.jpg)

A vault can qualify for **Vault of the Day** after five distinct players chase it on its publication day. After playing a vault, you can report it; three distinct reports hide it for moderator review.

_Screenshots are from a local preview._

## How verification works

Vaultline runs on **Devvit Web**, with a React client, a Hono API, and Devvit Redis. The server verifies each move, owns the race clock, and replays recorded escapes before awarding a result or publishing a player vault. Daily layouts are seeded by UTC date and solver-verified before use.

## Run locally

Use **Node.js 24**:

```bash
npm ci
npm run dev:local
```

Open [the game](http://127.0.0.1:4177/game.html) or [the Reddit feed preview](http://127.0.0.1:4177/splash.html). The local API uses in-memory storage, so progress resets on restart.

```bash
npm run test:types
npm run lint
npm run test:unit
npm run build
```

## Devvit playtest

The app slug is `vaultline-heist`. Maintainers can playtest on `r/vaultline_heist_dev`:

```bash
npx devvit login
npx devvit playtest r/vaultline_heist_dev
```

Use the moderator menu to **Post Today’s Vaultline Race**, pin the rules, or review raid reports. Posts and result comments are shared only through explicit actions in Reddit.
