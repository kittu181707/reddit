# Community vault evolution

## Repository audit

The app uses React 19, Tailwind 4 and Vite inside two Devvit Web entrypoints.
Hono routes run with authenticated Devvit context and subreddit-scoped Redis.
There is no tRPC router in this repository; typed fetch contracts are the existing
communication pattern and remain in use.

Reusable components are the deterministic `stepFloor` engine, guard sightline and
laser timing functions, vent resolution, pixel board and sprites, bundled fonts,
audio sequencer, Reddit Interactive Posts and comment integration. The engine
already uses `floor.size` for bounds. The old generator, motifs, scoring and tests
remain available for regression checks, outside the new primary gameplay flow.

The old custom editor fixes the objectives and vents, does not require a manual
clear and exposes a solver route in its public floor. The old raid API accepts a
client success flag and uses non-atomic read/modify/write operations. Those APIs
must not be mounted in the community product. New Redis keys use a separate `vl2:`
namespace; existing stored data is left intact and is not imported as verified
community submissions.

## Incremental implementation

1. Generalize the board type to retain 6×6 legacy fixtures and add 8×8 community
   layouts. Validate unknown request data without type assertions. Replay a
   creator's recorded inputs through the actual engine on the server. A successful
   replay is a constructive proof of solvability; an unrestricted BFS is not
   needed on the publishing hot path.
2. Store the immutable published layout and private solution separately from
   explicit public DTOs. Use WATCH/MULTI/EXEC for publication, attempt creation,
   move revisions and statistics. Never return private fields during active days.
3. Replace the primary multi-floor UI with Discover, Create, Profile and Archive.
   Reuse the board and audio. The editor supports objective placement, walls,
   paired vents, timed lasers and editable patrol frames, undo and playtesting.
4. Use UTC midnight for publishing, challenge eligibility, reveal and countdown.
   Save every official action. A refresh resumes the same run; a 30-minute fixed
   deadline or the cycle boundary consumes unfinished runs as abandoned.
5. Verify real frontend flows and test adversarial payloads, concurrent publishing,
   duplicate starts/moves, ownership, privacy and daily rollover. Keep Reddit
   uploads separate from local verification.

## Scope and platform choices

- Authenticated identity comes only from Devvit context; usernames are attribution,
  never authentication. Anonymous visitors may browse and practice in the editor.
- Creator solutions include waits and vent entry inputs, not just landed positions.
- A successful server replay independently proves the submitted layout solvable.
- Draft saves are private, keyed by creator and day. Publishing freezes the layout.
- Official runs accept one adjacent action at a time with a server revision and
  idempotency key. There is no client result submission endpoint.
- Redis transactions are supported by the installed Devvit SDK. Reads happen
  after WATCH and before MULTI; this SDK's transaction `get` queues a command and
  returns the transaction object rather than a value.
- Public statistics start at zero. Abandoned runs count separately from catches
  and are included in failed challenges. Percentages require five finished runs.
- The reveal is a server-time projection, so scheduler delays cannot leak early
  or postpone solution access. Old cycles remain browsable without new attempts.
- Feed filters use maintained Redis indexes: global newest, challenged and
  unbeaten lists plus per-viewer attempted and escaped lists. Filtering never
  hides matching vaults beyond the first page.
- Reddit discussion opens the Interactive Post's native comments. Sharing uses an
  explicit user action and a server-generated result, without exposing routes.
- The board always uses a readable tactical torch treatment. There is no blackout
  overlay, and lighting never changes collision, hazards, timing or attempt rules.

Devvit references: https://developers.reddit.com/docs/capabilities/server/redis
and https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview.
