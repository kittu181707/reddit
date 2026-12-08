# Vaultline — Build, Challenge, Reveal

**Vaultline** (`vaultline-heist`) is a daily community stealth game built natively for Reddit with Devvit Web. Every UTC day, each player can publish one 8×8 vault, then take one official shot at the other creators' vaults. The creator's route stays private until midnight UTC, when the community compares solutions.

**Private preview:** [App Directory](https://developers.reddit.com/apps/vaultline-heist) · [Test subreddit](https://www.reddit.com/r/vaultline_heist_dev/) · `npx devvit playtest` to open the live session.

**Static demo:** [kittu181707.github.io/reddit](https://kittu181707.github.io/reddit/) (client-only, saved in your browser).

---

## Daily Community Loop

1. **Build a vault.** Place Start, the Diamond and the Exit, then add up to 20 walls, 3 connected vent pairs, 6 timed lasers, 4 patrols and 8 total hazards. Move any object, undo, reset and playtest on the same deterministic engine used by challenges.
2. **Prove the escape.** Publishing stays locked until the creator manually collects the diamond and reaches the exit. Any layout edit clears the proof. The server replays the recorded inputs, including waits and vent entries, before freezing the vault.
3. **Challenge the community.** Each signed-in creator gets one official attempt per rival vault per UTC day. Start consumes the attempt immediately. A run can be resumed from its server-saved state for up to 30 minutes, never past UTC midnight. Catching, abandoning or expiring counts as failed and does not grant a retry.
4. **Reveal at midnight.** At `00:00 UTC`, the creator's exact action sequence becomes visible. The archive replays it on the board and can overlay your own route for comparison.
5. **Keep it honest.** Moves are validated one adjacent step at a time with server revisions and idempotency keys. The client cannot submit a cleared result, statistics start at zero, published layouts are immutable, and creator solutions never appear in active-day feed, detail, profile or owner responses.

---

## Gameplay

- **Touch or keyboard:** Tap an adjacent tile to move, or tap your own tile to wait. Desktop supports `WASD` / arrow keys and `Space` to wait.
- **Read the security:** Guards advance or rotate one beat per turn. Their held torches cast wall-blocked sightlines; a dashed gold beam previews the next turn. Lasers pulse on fixed beats with `ON` / `NEXT` labels.
- **Sightlines without blackout:** The board stays readable in a tactical view. Torch beams, patrol arrows and floor lighting communicate danger without hiding the grid or changing the rules.
- **The objective:** Collect the cyan diamond first, then reach the green exit. An exit without the diamond never clears.
- **Optional ruby:** A bonus ruby sits on riskier paths. It adds score pressure but is not required to escape.
- **Preset titles only:** Vault names come from a curated list, avoiding unmoderated free-text in the game surface.

---

## Frontend

- **Discover:** Newest, Most challenged, Unbeaten, Attempted and Escaped filters with real server-maintained indexes.
- **Create:** 8×8 editor with movable objectives, walls, paired vents, configurable guard patrols and laser cycles, undo/reset and a required proof run.
- **My vaults:** Published layouts, immutable status, real challenger/escape/failure counts and community leaderboards.
- **Archive:** UTC-day picker, creator route replay and personal-route comparison.
- **Result cards:** Copy a share card for Reddit comments. Discussion opens the post's native comment thread.

The 380px mobile layout keeps the 8×8 board near the full device width, with the largest possible tap targets and no horizontal overflow.

---

## Server Rules

- Authenticated identity comes from Devvit context. Usernames are attribution, never authentication.
- Redis keys use the `vl2:` namespace. Legacy three-floor data is not imported as verified community vaults.
- Publication, attempt creation, move revisions and statistics use `WATCH` / `MULTI` / `EXEC`.
- The new API ignores client `cleared`/`success` fields and only accepts validated adjacent actions or an explicit abandon.
- Reveal is a server-time projection, so scheduler delays cannot leak or postpone solutions.
- Old cycles remain browsable but can no longer be challenged.

---

## Adaptive Audio

The procedural Web Audio score reacts to guard proximity, laser timing, safe moves and pace, with separate loot, vent, wait, caught and escape stingers. The header audio button cycles `♪ ON`, `♪ SFX` and `MUTE`.

---

## Configuration (`devvit.json`)

- **Entrypoints:** Inline feed card (`splash.html`) and expanded game view (`game.html`) from `dist/client`; Hono backend (`index.cjs`) from `dist/server`.
- **Permissions:** `redis: true` for daily vaults, attempts, profiles and leaderboards; `reddit.asUser` for explicit comment and subscription actions.
- **Scheduler:** Daily community post at `00:00 UTC` (`/internal/scheduler/daily-vault`) and minute settlement of expired attempts (`/internal/scheduler/settle-attempts`).
- **Menu:** Moderator action `Post Today's Community Vaults` (`/internal/menu/post-create`).
- **Triggers:** Install, post-delete and comment-delete hooks keep post and pinned-comment state clean.

---

## Local Verification

Run from the repository root (`Node >= 24.0.0`):

```bash
npm install
npm run test:types
npm run lint
npm run test:unit
npm run build
```

For an isolated browser preview with two local test identities, an in-memory Redis and a controllable clock:

```bash
npm run build
npm run preview:community
```

Open `http://127.0.0.1:4173/game.html`. The preview harness uses `test_creator` by default and exposes `/__preview/identity` and `/__preview/clock` only on loopback. It is never mounted in the Devvit build.

### GitHub Pages demo

GitHub Pages can only host static files, so it cannot run the Devvit server, Redis, or Reddit identity. The Pages workflow therefore ships a client-only demo of the expanded game:

- It uses the same 8×8 validation and movement engine as the real server.
- Seeded rival vaults and archived days make Discover, Challenge and Archive usable immediately.
- Published vaults, drafts, attempts and statistics persist in `localStorage` for that browser.
- The demo is enabled only by `VITE_STATIC_DEMO=true` (set in the Pages workflow) or `?demo=1` on a local build. The Devvit build does not enable it, and it never calls the production API.

The real submission still runs through `npx devvit playtest r/vaultline_heist_dev`.

---

## Private Devvit Workflow

Keep builds private to the test subreddit during development and judging:

```bash
npx devvit login
npx devvit upload
npx devvit playtest r/vaultline_heist_dev
```

Do not publish or submit for App Review while the hackathon judging window is active.
