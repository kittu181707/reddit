# Vaultline — Daily Blueprint Stealth Heist

**Vaultline** (`vaultline-heist`) is a daily 6×6 turn-based stealth puzzle game built natively for Reddit communities on Devvit Web. Every day at 14:00 UTC, a fresh 3-floor security blueprint drops with a unique Daily Modifier. Outsmart rotating sentries and pulsing lasers, weigh safe detours against risky shortcuts, and plant solver-verified traps for tomorrow's thieves.

---

## Gameplay

1. **Tap to Step or Wait:** On the 6×6 Blueprint Noir grid, tap an adjacent tile to move one step, or tap your own tile to wait one turn. Desktop keyboard controls are also supported (`WASD` or Arrow keys to move, `Space` to wait, `R` to restart).
2. **Read Patrols & Lasers:** Guards advance or rotate one beat per turn. Yellow chevrons preview where each guard turns next, while axial vision cones stop at walls. Pulsing lasers cycle on predictable beats (`ON` / `NEXT`).
3. **Grab the Diamond & Escape:** Collect the cyan Vault Diamond to unlock the green `EXIT` hatch.
4. **Risk vs. Reward Across 3 Floors:**
   - **Floor 1** is a complete heist on its own—**Cash Out** immediately or **Push Deeper** into Floors 2 and 3.
   - **Teal Vents** warp you across walls to shave moves, adding **Heat** to your run.
   - **Bonus Rubies** sit on riskier paths to boost your score and unlock an `S` Grade.
5. **Daily Modifiers:** Each daily case activates one of five modifiers: `Classic Blueprint`, `Laser Surge` (extra pulse on Floors 2–3), `Double-Step Sentries` (faster Floor 3 guards), `Thermal Vents` (+2 Heat per vent), or `High-Stakes Vault` (+350 bonus ruby points).
6. **End Dossier & Social Opt-In:** After escaping or getting caught, review your grade, route glyph, crowd hotspot telemetry, and Ghost route preview. Clicking **Share Route** posts your route glyph to the post's single pinned debrief comment (`runAs: 'USER'`), and clicking **Subscribe** opts in to daily community updates.
7. **Plant Tomorrow's Trap:** Choose a highlighted slot on tomorrow's Floor 2 or 3 and arm a pulsing laser (`Even` / `Odd`) or spinning sentry. The built-in BFS solver verifies that tomorrow's floor remains solvable with at least two distinct routes.

---

## Raid Queue & Vault Builder

- **Raid Queue:** Challenge 3 curated 6×6 vaults combining **Community** submissions and **House Vaults** fallback presets, with Ghost route previews and per-vault clear rates.
- **6×6 Vault Builder:** Design custom 6×6 vaults using preset tiles (`Wall`, `Start`, `Diamond`, `Exit`, `Ruby`, `Laser Even`, `Laser Odd`, `Spin Sentry`, `Vent`) and preset vault titles—no unmoderated free-text input. Built-in cap counters (`10` walls, `6` hazards, `2` vent pairs), inline `Test Play`, and BFS solver verification (`5 <= par <= 22`, `>= 2` distinct routes) keep every community vault fair.

---

## Configuration (`devvit.json`)

- **Entrypoints:** Inline feed card (`splash.html`) and expanded game view (`game.html`) served from `dist/client`; Hono backend (`index.cjs`) served from `dist/server`.
- **Permissions:** `redis: true` for daily stats, hotspots, streaks, planted traps, and custom vaults; `reddit.asUser: ["SUBMIT_COMMENT", "SUBSCRIBE_TO_SUBREDDIT"]` for explicit user-triggered route sharing and subreddit subscription.
- **Scheduler & Menu:** Daily cron task (`0 14 * * *` UTC) at `/internal/scheduler/daily-vault` and moderator menu action (`Post Today's Vaultline Case`) at `/internal/menu/post-create`.
- **Triggers:** `onAppInstall` (`/internal/triggers/on-app-install`), `onPostDelete` (`/internal/triggers/on-post-delete`), and `onCommentDelete` (`/internal/triggers/on-comment-delete`) keep Redis post/pinned-comment state clean on deletion.

---

## Local Verification

Run from the repository root (`Node >= 24.0.0`):

```bash
# Install dependencies
npm install

# Type-check all TypeScript projects
npm run test:types

# Lint client, server, and shared source
npm run lint

# Run unit and route tests
npm run test:unit

# Build client and server bundles
npm run build
```

---

## Private Devvit Workflow

Keep builds private to your test subreddit during development and review:

```bash
# 1. Authenticate with Reddit Developers
npx devvit login

# 2. Upload a private build to Reddit
npx devvit upload

# 3. Playtest live on your test subreddit
npx devvit playtest
```
