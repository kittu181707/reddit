import './index.css';
import { navigateTo, showToast } from '@devvit/web/client';
import {
  StrictMode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import { canStep, samePoint } from '../shared/engine';
import {
  asFloor,
  vaultContents,
  type VaultContents,
  type VaultLayout,
} from '../shared/layout';
import { formatRaceTime, RACE_RULES } from '../shared/race';
import type {
  AttemptMode,
  AttemptView,
  DailyVaultView,
  FinishAttemptResponse,
  InitResponse,
  RaidCard,
  RaidTopRow,
  RaidVaultView,
} from '../shared/raceApi';
import type { Point } from '../shared/types';
import { sound, type AudioMode } from './audio';
import { MissionBriefing } from './components/MissionBriefing';
import { VaultBoard } from './components/VaultBoard';
import { VaultBuilder } from './components/VaultBuilder';
import { VaultScene } from './components/VaultPreview';
import { isLocalPreview, raceApi } from './raceClient';

type View = 'lobby' | 'play' | 'dossier' | 'builder';
type LobbyPanel = 'today' | 'create' | 'chase';

const missions: Array<{ id: LobbyPanel; label: string }> = [
  { id: 'today', label: 'Today’s Vault' },
  { id: 'create', label: 'Create Vault' },
  { id: 'chase', label: 'Chase a Vault' },
];

const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'Connection interrupted. Your saved run is still on the server.';
const clockOffset = (serverNow: number) => serverNow - Date.now();

function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="px-panel flex flex-col gap-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="px-label text-xs text-[#e6c46e]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function DifficultyChip({ difficulty }: { difficulty: string }) {
  const tone =
    difficulty === 'Brutal'
      ? 'border-[#fb7185] text-[#fecdd3]'
      : difficulty === 'Hard'
        ? 'border-[#fbbf24] text-[#fde68a]'
        : difficulty === 'Medium'
          ? 'border-[#2dd4bf] text-[#99f6e4]'
          : 'border-[#93c5fd] text-[#bfdbfe]';
  return (
    <span
      className={`inline-flex min-h-[24px] items-center border-2 px-2 font-mono text-xs ${tone}`}
    >
      {difficulty}
    </span>
  );
}

function Legend({ layout }: { layout: VaultLayout }) {
  const security = new Set(layout.security?.map((tile) => tile.kind));
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[#a8b8cc]">
      {layout.vents.length > 0 && (
        <span className="flex items-center gap-2">
          <span className="legend-grate" aria-hidden="true" />
          Vent grate
        </span>
      )}
      <span className="flex items-center gap-2">
        <span className="legend-laser" aria-hidden="true" />
        Laser
      </span>
      <span className="flex items-center gap-2">
        <span className="legend-beam" aria-hidden="true" />
        Guard sight
      </span>
      {layout.guards.some((patrol) => patrol.kind === 'dog') && (
        <span className="flex items-center gap-2">
          <span className="text-[#dfcafa]" aria-hidden="true">
            ◆
          </span>{' '}
          Police dog · don’t wait nearby
        </span>
      )}
      <span className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 rotate-45 bg-[#67e8f9]" />
        Diamond
      </span>
      <span className="flex items-center gap-2">
        <span className="inline-block h-3 w-3 border-2 border-[#86efac] bg-[#153c30]" />
        Exit
      </span>
      <span className="flex items-center gap-2">
        <span className="legend-next" aria-hidden="true" />
        Next laser
      </span>
      {security.has('shutter') && (
        <span className="flex items-center gap-2">
          <span className="text-[#ff94cc]" aria-hidden="true">
            ▥
          </span>{' '}
          Gate · opens with diamond
        </span>
      )}
      {security.has('turnstile') && (
        <span className="flex items-center gap-2">
          <span className="text-[#8ff9eb]" aria-hidden="true">
            ➜
          </span>{' '}
          Turnstile · enter with arrow
        </span>
      )}
      {security.has('plate') && (
        <span className="flex items-center gap-2">
          <span className="text-[#ffb38a]" aria-hidden="true">
            ▣
          </span>{' '}
          Plate · don’t wait here
        </span>
      )}
      {security.has('hole') && (
        <span className="flex items-center gap-2">
          <span className="text-[#b6bde0]" aria-hidden="true">
            ⬔
          </span>{' '}
          Hole · avoid
        </span>
      )}
      {security.has('mine') && (
        <span className="flex items-center gap-2">
          <span className="text-[#ff9e80]" aria-hidden="true">
            ✷
          </span>{' '}
          Mine · cross when disarmed
        </span>
      )}
    </div>
  );
}

function TopBar({
  init,
  audio,
  onAudio,
}: {
  init: InitResponse | null;
  audio: AudioMode;
  onAudio: () => void;
}) {
  return (
    <header className="flex items-center justify-between gap-2 border-b-2 border-[#203348] pb-2">
      <div className="min-w-0">
        <p className="px-title text-lg text-[#e6c46e]">VAULTLINE</p>
        <p className="truncate font-mono text-xs text-[#92abbd]">
          {init
            ? `CASE #${String(init.vault.caseNumber).padStart(3, '0')}`
            : 'DAILY VAULT'}
        </p>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {init?.user && (
          <div className="min-w-0 text-right font-mono text-xs leading-tight text-[#a8b8cc]">
            <p className="truncate text-[#f5ebd6]">{init.user.username}</p>
            <p>
              {init.profile.streak}d streak · {init.profile.rankTitle}
            </p>
            <p>{init.profile.xp} XP</p>
          </div>
        )}
        <button
          type="button"
          className="px-btn min-h-10 shrink-0 px-2 text-xs"
          aria-label={`Audio: ${audio}`}
          onClick={onAudio}
        >
          {audio === 'full' ? 'Music' : audio === 'sfx' ? 'SFX' : 'Muted'}
        </button>
      </div>
    </header>
  );
}

function Leaderboard({ init }: { init: InitResponse }) {
  const board = init.leaderboard;
  return (
    <Section
      title="TODAY'S LEADERBOARD"
      action={
        <span className="font-mono text-xs text-[#92abbd]">
          {board.crowdVisible
            ? `${board.clears}/${board.plays} cracked`
            : 'Awaiting first escape'}
        </span>
      }
    >
      {!board.crowdVisible ? (
        <p className="text-sm leading-snug text-[#a8b8cc]">
          The leaderboard opens as soon as one player escapes today’s vault.
        </p>
      ) : board.rows.length === 0 ? (
        <p className="text-sm text-[#a8b8cc]">No verified cracks yet today.</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {board.rows.map((row) => (
            <li
              key={row.userId}
              className={`flex items-center gap-2 border-b border-[#24384e] py-1 text-sm ${
                row.isYou ? 'text-[#fde68a]' : 'text-[#dbe4ee]'
              }`}
            >
              <span className="w-7 shrink-0 font-mono text-xs text-[#92abbd]">
                #{row.rank}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {row.username}
                {row.isYou ? ' (you)' : ''}
              </span>
              <span className="shrink-0 font-mono text-xs">
                {formatRaceTime(row.totalMs + row.penaltyMs)}
              </span>
              <span className="w-12 shrink-0 text-right font-mono text-xs text-[#92abbd]">
                {row.attempts} {row.attempts === 1 ? 'try' : 'tries'}
              </span>
            </li>
          ))}
        </ol>
      )}
      {!board.crowdVisible && board.you && (
        <p className="text-sm text-[#fde68a]">
          Your verified rank: #{board.you.rank} ·{' '}
          {formatRaceTime(board.you.totalMs + board.you.penaltyMs)}
        </p>
      )}
      {board.crowdVisible && board.you && board.you.rank > 10 && (
        <p className="text-sm text-[#fde68a]">
          You: #{board.you.rank} ·{' '}
          {formatRaceTime(board.you.totalMs + board.you.penaltyMs)} ·{' '}
          {board.you.attempts} {board.you.attempts === 1 ? 'try' : 'tries'}
        </p>
      )}
    </Section>
  );
}

function RaidList({
  cards,
  recent,
  onRaid,
  onReport,
  onToggleReport,
  reporting,
  busy,
}: {
  cards: RaidCard[];
  recent: RaidCard | null;
  onRaid: (card: RaidCard) => void;
  onReport: (
    id: string,
    reason: 'unsafe' | 'unfair' | 'broken'
  ) => Promise<boolean>;
  onToggleReport: (id: string) => void;
  reporting: string | null;
  busy: boolean;
}) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{
    username: string;
    vaults: RaidCard[];
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const searchRequest = useRef<AbortController | null>(null);
  const searchId = useId();

  useEffect(() => () => searchRequest.current?.abort(), []);

  const searchByUsername = async () => {
    const username = query.trim().replace(/^\/?u\//i, '');
    if (!username) {
      setSearchError('Enter a Reddit username.');
      return;
    }
    searchRequest.current?.abort();
    const controller = new AbortController();
    searchRequest.current = controller;
    setSearching(true);
    setSearchError('');
    try {
      const { vaults } = await raceApi.raids(username, controller.signal);
      if (!controller.signal.aborted) setResult({ username, vaults });
    } catch (error) {
      if (!controller.signal.aborted) setSearchError(errorText(error));
    } finally {
      if (searchRequest.current === controller) {
        searchRequest.current = null;
        setSearching(false);
      }
    }
  };

  const shown = result?.vaults ?? cards;
  const includeRecent =
    recent && !result && !shown.some((card) => card.id === recent.id);

  return (
    <Section
      title="Chase player vaults"
      action={
        <span className="font-mono text-xs text-[#92abbd]">72h window</span>
      }
    >
      <form
        role="search"
        aria-label="Find a vault by Reddit username"
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void searchByUsername();
        }}
      >
        <label htmlFor={searchId} className="text-sm text-[#d9cede]">
          Reddit username
        </label>
        <div className="flex gap-2">
          <input
            id={searchId}
            type="search"
            maxLength={23}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="u/username"
            className="px-inset min-h-11 min-w-0 flex-1 px-3 text-sm"
          />
          <button
            type="submit"
            disabled={!query.trim() || searching}
            className="px-btn px-btn--teal min-h-11 shrink-0 px-3 text-sm"
          >
            {searching ? 'Searching…' : 'Search'}
          </button>
        </div>
        {(result || searchError || searching) && (
          <button
            type="button"
            className="px-btn min-h-9 self-start px-2 text-xs"
            onClick={() => {
              searchRequest.current?.abort();
              searchRequest.current = null;
              setSearching(false);
              setResult(null);
              setSearchError('');
              setQuery('');
            }}
          >
            Show all vaults
          </button>
        )}
      </form>
      {searchError && (
        <p role="status" className="text-sm text-[#fecdd3]">
          {searchError}
        </p>
      )}
      {result && (
        <p className="text-xs text-[#e6c46e]" role="status">
          Results for u/{result.username}
        </p>
      )}
      {shown.length === 0 && !includeRecent && (
        <p className="text-sm text-[#a8b8cc]">
          {result
            ? `No live vaults available from u/${result.username}.`
            : 'No other players have a vault available to chase yet. New Reddit player vaults appear here when published.'}
        </p>
      )}
      {[...shown, ...(includeRecent ? [recent] : [])].map((card) => (
        <div
          key={card.id}
          className="border-2 border-[#24384e] bg-[#0b1320] p-2"
        >
          {card.id === recent?.id && (
            <p className="mb-1 text-xs font-mono text-[#e6c46e]">LAST CHASE</p>
          )}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm text-[#f5ebd6]">{card.title}</p>
              <p className="font-mono text-xs text-[#92abbd]">
                by u/{card.author.username}
              </p>
            </div>
            <DifficultyChip difficulty={card.difficulty} />
          </div>
          <p className="mt-1 font-mono text-xs text-[#a8b8cc]">
            PAR {card.par} · {card.plays} plays · {card.clears} cracks
          </p>
          <RaidTimes rows={card.top3} />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="px-btn px-btn--teal min-h-[38px] flex-1 text-xs"
              disabled={busy}
              onClick={() => onRaid(card)}
            >
              {card.canResume
                ? 'Resume chase'
                : card.played
                  ? 'Chase again'
                  : 'Chase vault'}
            </button>
            {card.played && (
              <button
                type="button"
                className="px-btn px-2 text-xs"
                onClick={() => onToggleReport(card.id)}
                aria-label={`Report ${card.title}`}
              >
                Report
              </button>
            )}
          </div>
          {reporting === card.id && (
            <div className="mt-2 flex flex-wrap gap-1">
              {(['unsafe', 'unfair', 'broken'] as const).map((reason) => (
                <button
                  key={reason}
                  type="button"
                  className="px-btn min-h-[34px] px-2 text-xs"
                  disabled={busy}
                  onClick={() =>
                    void onReport(card.id, reason).then((hidden) => {
                      if (hidden)
                        setResult(
                          (current) =>
                            current && {
                              ...current,
                              vaults: current.vaults.filter(
                                (item) => item.id !== card.id
                              ),
                            }
                        );
                    })
                  }
                >
                  {reason}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </Section>
  );
}

function RaidTimes({ rows }: { rows: RaidTopRow[] }) {
  if (!rows.length) return null;
  return (
    <ol
      aria-label="Fastest raid clears"
      className="mt-1 flex flex-col gap-0.5 font-mono text-xs text-[#99f6e4]"
    >
      {rows.map((row) => (
        <li key={row.rank} className="wrap-anywhere">
          #{row.rank} {row.username} — {formatRaceTime(row.timeMs)}
        </li>
      ))}
    </ol>
  );
}

function RunClock({
  attempt,
  offset,
  committedMs,
}: {
  attempt: AttemptView;
  offset: number;
  committedMs: number;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (attempt.finishedAt !== null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [attempt.finishedAt]);
  const serverNow = now + offset;
  const end =
    attempt.finishedAt ?? Math.min(serverNow, attempt.expiresAt ?? serverNow);
  return formatRaceTime(committedMs + Math.max(0, end - attempt.startedAt));
}

function PlayScreen({
  mode,
  vault,
  attempt,
  entry,
  offset,
  expired,
  busy,
  hint,
  onMove,
  onHint,
  onLeave,
}: {
  mode: AttemptMode;
  vault: DailyVaultView | RaidVaultView;
  attempt: AttemptView;
  entry: InitResponse['entry'];
  offset: number;
  expired: boolean;
  busy: boolean;
  hint: string;
  onMove: (p: Point) => void;
  onHint: () => void;
  onLeave: () => void;
}) {
  const floor = asFloor(vault.layout, vault.title);
  const committed =
    mode === 'race' && entry ? entry.totalMs + entry.penaltyMs : 0;
  const tries = (mode === 'race' ? (entry?.attempts ?? 0) : 0) + 1;
  const hintsLeft = Math.max(
    0,
    RACE_RULES.MAX_HINTS_PER_DAY - (entry?.hints ?? 0)
  );
  const firstStep = attempt.state.turn === 0 ? attempt.firstStep : null;
  return (
    <div className="community-shell flex flex-col gap-2 pb-4">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b-2 border-[#203348] bg-[#070c14]/95 py-2">
        <button
          type="button"
          className="px-btn px-2 text-sm"
          aria-label="End attempt"
          disabled={busy}
          onClick={onLeave}
        >
          ←
        </button>
        <div className="min-w-0 flex-1 text-center font-mono text-lg text-[#e6c46e]">
          {mode === 'training' ? (
            'PRACTICE'
          ) : (
            <RunClock
              attempt={attempt}
              offset={offset}
              committedMs={committed}
            />
          )}
        </div>
        <div className="text-right font-mono text-xs leading-tight text-[#a8b8cc]">
          <p>
            {mode === 'training'
              ? 'unranked'
              : `${tries} ${tries === 1 ? 'try' : 'tries'}`}
          </p>
          <p>{attempt.state.turn} moves</p>
        </div>
        {mode === 'race' && (
          <button
            type="button"
            className="px-btn min-h-[38px] px-2 text-xs"
            aria-label={`Hint (${hintsLeft} left, adds 20 seconds)`}
            disabled={
              busy || expired || hintsLeft === 0 || attempt.status !== 'active'
            }
            onClick={onHint}
          >
            <span>
              Hint {hintsLeft}
              <br />
              +20s
            </span>
          </button>
        )}
      </div>
      {hint && (
        <p className="border-2 border-[#2f4d68] bg-[#0d1a29] p-2 text-sm leading-snug text-[#cfe8ff]">
          {hint}
        </p>
      )}
      {mode === 'training' && (
        <p className="border-2 border-[#2f4d68] bg-[#0d1a29] p-2 text-sm leading-snug text-[#cfe8ff]">
          {firstStep
            ? 'Move to the highlighted tile. Practice has no timer.'
            : attempt.state.hasLoot
              ? 'Diamond secured. Reach the green exit. Watch for striped lasers and guard sightlines.'
              : 'The diamond unlocks the exit. Tap your own tile to wait one beat; the guards and lasers still advance.'}
        </p>
      )}
      <div className="vault-board-frame">
        <VaultBoard
          floor={floor}
          playerPos={attempt.state.pos}
          playerRoute={attempt.state.route}
          turn={attempt.state.turn}
          hasLoot={attempt.state.hasLoot}
          hasBonus={attempt.state.hasBonus}
          status={attempt.state.status}
          caughtBy={attempt.state.caughtBy}
          interactive={!busy && !expired && attempt.status === 'active'}
          requiredStep={firstStep}
          onCellTap={onMove}
        />
      </div>
      <Legend layout={vault.layout} />
      <p className="text-center text-xs text-[#a8b8cc]">
        Arrow keys or tap to move · Space or tap your tile to wait. Dashed
        sightlines preview the next turn.
      </p>
      {expired && (
        <button
          type="button"
          className="px-btn min-h-11 text-sm"
          onClick={onLeave}
        >
          Finish expired attempt
        </button>
      )}
    </div>
  );
}

function Dossier({
  result,
  mode,
  busy,
  commented,
  feedback,
  onComment,
  onCopy,
  onPrimary,
  onLobby,
}: {
  result: FinishAttemptResponse;
  mode: AttemptMode;
  busy: boolean;
  commented: boolean;
  feedback: string;
  onComment: () => void;
  onCopy: () => void;
  onPrimary: () => void;
  onLobby: () => void;
}) {
  const cleared = result.result === 'cleared';
  const training = mode === 'training';
  const time = training
    ? null
    : result.entry
      ? result.entry.totalMs + result.entry.penaltyMs
      : result.elapsedMs;
  const discussionUrl = result.discussionUrl;
  const primary =
    mode === 'raid' && !result.raid
      ? 'Back to Chase a Vault'
      : !cleared
        ? 'Try the vault again'
        : mode === 'raid'
          ? 'Back to Chase a Vault'
          : training
            ? 'Back to the race'
            : 'View today’s standings';
  return (
    <div className="community-shell flex min-h-screen flex-col justify-center gap-4 py-8">
      <section className="px-panel px-panel--gold flex flex-col items-center gap-3 p-5 text-center">
        <p className="px-label text-xs tracking-[0.2em] text-[#e6c46e]">
          {training && cleared
            ? 'TRAINING COMPLETE'
            : cleared
              ? 'VAULT CRACKED'
              : 'ATTEMPT ENDED'}
        </p>
        {time !== null && (
          <p className="px-title text-4xl text-[#f5ebd6]">
            {formatRaceTime(time)}
          </p>
        )}
        {result.entry && (
          <p className="font-mono text-sm text-[#a8b8cc]">
            {result.entry.attempts}{' '}
            {result.entry.attempts === 1 ? 'try' : 'tries'} ·{' '}
            {result.attempt.state.turn} moves
            {result.rank ? ` · rank #${result.rank}` : ''}
          </p>
        )}
        <p className="text-sm leading-snug text-[#dbe4ee]">{result.message}</p>
        {result.raid && <RaidTimes rows={result.raid.top3} />}
        {cleared && !training && (
          <p className="border-2 border-[#2f4d68] bg-[#0d1a29] px-3 py-2 font-mono text-sm text-[#99f6e4]">
            {result.shareLine}
          </p>
        )}
        <button
          type="button"
          className="px-btn px-btn--gold min-h-[48px] w-full text-sm"
          disabled={busy}
          onClick={onPrimary}
        >
          {primary}
        </button>
        {cleared && mode === 'race' && discussionUrl && (
          <button
            type="button"
            className="px-btn min-h-[42px] w-full text-xs"
            disabled={busy || commented}
            onClick={onComment}
          >
            {commented
              ? 'Result posted to thread'
              : 'Post my result to the thread'}
          </button>
        )}
        {feedback && (
          <p role="status" className="text-sm text-[#e6c46e]">
            {feedback}
          </p>
        )}
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {cleared && !training && (
            <button
              type="button"
              className="px-btn px-btn--ghost min-h-10 flex-1 px-2 text-xs"
              onClick={onCopy}
            >
              Copy result
            </button>
          )}
          <button
            type="button"
            className="px-btn px-btn--ghost min-h-[38px] flex-1 text-xs"
            onClick={onLobby}
          >
            Lobby
          </button>
          {discussionUrl && (
            <button
              type="button"
              className="px-btn px-btn--ghost min-h-[38px] flex-1 text-xs"
              onClick={() => navigateTo(discussionUrl)}
            >
              Daily thread
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export const App = () => {
  const [init, setInit] = useState<InitResponse | null>(null);
  const [view, setView] = useState<View>('lobby');
  const [lobbyPanel, setLobbyPanel] = useState<LobbyPanel>('today');
  const [pendingStart, setPendingStart] = useState<{
    mode: AttemptMode;
    vaultId: string | undefined;
    contents: VaultContents;
  } | null>(null);
  const [mode, setMode] = useState<AttemptMode>('race');
  const [vault, setVault] = useState<DailyVaultView | RaidVaultView | null>(
    null
  );
  const [attempt, setAttempt] = useState<AttemptView | null>(null);
  const [result, setResult] = useState<FinishAttemptResponse | null>(null);
  const [hint, setHint] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [expiredId, setExpiredId] = useState<string | null>(null);
  const [audio, setAudio] = useState<AudioMode>(sound.mode);
  const [reporting, setReporting] = useState<string | null>(null);
  const [commented, setCommented] = useState(false);
  const moving = useRef(false);
  const showStandings = useRef(false);

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const data = await raceApi.init();
      setInit(data);
      setOffset(data.serverNow - Date.now());
      setError('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    raceApi
      .init()
      .then((data) => {
        if (!active) return;
        setInit(data);
        setOffset(data.serverNow - Date.now());
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const attemptId = attempt?.id;
  const expiresAt = attempt?.expiresAt;
  useEffect(() => {
    if (view !== 'play' || !attemptId || expiresAt == null) return;
    const timer = window.setTimeout(
      () => setExpiredId(attemptId),
      Math.max(0, clockOffset(expiresAt) - offset)
    );
    return () => window.clearTimeout(timer);
  }, [view, attemptId, expiresAt, offset]);
  const expired = !!attemptId && expiredId === attemptId;

  const dayKey = init?.dayKey;
  useEffect(() => {
    if (view !== 'lobby' || !dayKey) return;
    const tomorrow = Date.parse(`${dayKey}T00:00:00Z`) + 86_400_000;
    const timer = window.setTimeout(
      () => void refresh(true),
      Math.max(250, clockOffset(tomorrow) - offset + 250)
    );
    return () => window.clearTimeout(timer);
  }, [view, dayKey, offset, refresh]);

  useEffect(() => {
    if (view !== 'lobby' || !showStandings.current) return;
    showStandings.current = false;
    document.getElementById('standings')?.scrollIntoView({ block: 'start' });
  }, [view]);

  const notify = (message: string) => {
    setNotice(message);
    if (!isLocalPreview) showToast(message);
  };

  const enter = async (nextMode: AttemptMode, vaultId?: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response =
        nextMode === 'race'
          ? await raceApi.beginRace(dayKey)
          : nextMode === 'training'
            ? await raceApi.beginTraining()
            : await raceApi.beginRaid(vaultId ?? '');
      setMode(nextMode);
      setAttempt(response.attempt);
      setVault(response.vault);
      if (response.entry) {
        setInit((current) =>
          current ? { ...current, entry: response.entry } : current
        );
      }
      setOffset(clockOffset(response.serverNow));
      setHint('');
      setResult(null);
      setCommented(false);
      if (response.attempt.status === 'active') setView('play');
      else await finish(response.attempt.id);
      sound.playLatch();
    } catch (e) {
      await refresh(true);
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const requestStart = (
    nextMode: AttemptMode,
    contents: VaultContents,
    vaultId?: string,
    resume = false
  ) => {
    if (busy) return;
    if (resume) void enter(nextMode, vaultId);
    else setPendingStart({ mode: nextMode, vaultId, contents });
  };

  const finish = async (id: string) => {
    try {
      const response = await raceApi.finish(id);
      setResult(response);
      setAttempt(response.attempt);
      if (response.entry) {
        setInit((current) =>
          current?.dayKey === response.leaderboard.dayKey
            ? {
                ...current,
                entry: response.entry,
                leaderboard: response.leaderboard,
              }
            : current
        );
      }
      setView('dossier');
      if (response.result === 'cleared') sound.playCleared();
      else sound.playCaught();
      await refresh(true);
    } catch (e) {
      await refresh(true);
      setError(errorText(e));
      setView('lobby');
    }
  };

  const move = async (point: Point) => {
    if (
      !attempt ||
      !vault ||
      busy ||
      expired ||
      moving.current ||
      attempt.status !== 'active'
    )
      return;
    const floor = asFloor(vault.layout);
    if (
      !canStep(floor, attempt.state.pos, point, attempt.state.hasLoot) ||
      (attempt.firstStep &&
        attempt.state.turn === 0 &&
        !samePoint(attempt.firstStep, point))
    )
      return;
    moving.current = true;
    setBusy(true);
    try {
      const response = await raceApi.move(
        attempt.id,
        attempt.state.turn,
        point
      );
      setAttempt(response.attempt);
      setOffset(clockOffset(response.serverNow));
      setHint('');
      if (response.attempt.status === 'active') {
        if (response.event === 'loot') sound.playLoot();
        else if (response.event === 'vent') sound.playVent();
        else if (response.event === 'wait') sound.playWait();
        else if (response.event) sound.playStep();
      } else {
        await finish(response.attempt.id);
      }
    } catch (e) {
      await refresh(true);
      setError(errorText(e));
      setView('lobby');
    } finally {
      moving.current = false;
      setBusy(false);
    }
  };

  const askHint = async () => {
    if (!attempt || busy || moving.current || expired) return;
    setBusy(true);
    try {
      const response = await raceApi.hint(attempt.id);
      setHint(
        response.hint ??
          'No hints left today. The vault still counts every attempt.'
      );
      setInit((current) =>
        current?.entry
          ? {
              ...current,
              entry: {
                ...current.entry,
                hints: response.hintsUsed,
                penaltyMs: response.penaltyMs,
              },
            }
          : current
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const addComment = async () => {
    if (!attempt || busy) return;
    setBusy(true);
    try {
      const response = await raceApi.commentResult(attempt.id);
      setCommented(true);
      notify(response.message);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const copyResult = async () => {
    if (!result?.shareLine) return;
    setError('');
    try {
      await navigator.clipboard.writeText(result.shareLine);
      notify('Result saved to clipboard.');
    } catch {
      setError('Could not copy. Select and copy the result above.');
    }
  };

  const report = async (id: string, reason: 'unsafe' | 'unfair' | 'broken') => {
    setBusy(true);
    try {
      const response = await raceApi.report(id, reason);
      setReporting(null);
      notify(response.message);
      await refresh(true);
      return response.hidden;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleAudio = () => {
    const next = sound.cycleMode();
    setAudio(next);
    if (next === 'full') sound.startMusic();
  };

  if (loading) {
    return (
      <div className="blueprint-paper flex min-h-screen items-center justify-center p-6 text-[#f5ebd6]">
        <div className="text-center">
          <p className="px-title text-2xl text-[#e6c46e]">VAULTLINE</p>
          <p className="mt-2 font-mono text-sm text-[#a8b8cc]">
            Checking today’s vault…
          </p>
        </div>
      </div>
    );
  }

  if (!init) {
    return (
      <div className="blueprint-paper flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center text-[#f5ebd6]">
        <p className="px-title text-2xl text-[#e6c46e]">VAULTLINE</p>
        <p className="text-sm text-[#a8b8cc]">
          {error || 'The vault service is unavailable right now.'}
        </p>
        <button
          type="button"
          className="px-btn px-btn--gold min-h-[44px] px-4 text-sm"
          onClick={() => void refresh()}
        >
          Retry
        </button>
      </div>
    );
  }

  const briefing = pendingStart && (
    <MissionBriefing
      contents={
        pendingStart.mode === 'race'
          ? vaultContents(init.vault.layout)
          : pendingStart.contents
      }
      action={
        pendingStart.mode === 'training'
          ? 'Start practice'
          : pendingStart.mode === 'raid'
            ? 'Start chase'
            : 'Start run'
      }
      onCancel={() => setPendingStart(null)}
      onStart={() => {
        setPendingStart(null);
        void enter(pendingStart.mode, pendingStart.vaultId);
      }}
    />
  );

  if (view === 'play' && attempt && vault) {
    return (
      <div className="blueprint-paper min-h-screen px-2 py-2 text-[#f5ebd6]">
        <PlayScreen
          mode={mode}
          vault={vault}
          attempt={attempt}
          entry={init.entry}
          offset={offset}
          expired={expired}
          busy={busy}
          hint={error || hint}
          onMove={(point) => void move(point)}
          onHint={() => void askHint()}
          onLeave={() => {
            if (busy || moving.current) return;
            setBusy(true);
            void finish(attempt.id).finally(() => setBusy(false));
          }}
        />
      </div>
    );
  }

  if (view === 'dossier' && result) {
    return (
      <div className="blueprint-paper min-h-screen text-[#f5ebd6]">
        <Dossier
          result={result}
          mode={mode}
          busy={busy}
          commented={commented}
          feedback={error || notice}
          onComment={() => void addComment()}
          onCopy={() => void copyResult()}
          onLobby={() => setView('lobby')}
          onPrimary={() => {
            if (
              result.result === 'cleared' ||
              (mode === 'raid' && !result.raid)
            ) {
              showStandings.current =
                mode === 'race' && result.leaderboard.dayKey === init.dayKey;
              setView('lobby');
              void refresh(true);
              return;
            }
            const layout = mode === 'race' ? init.vault.layout : vault?.layout;
            if (layout)
              requestStart(mode, vaultContents(layout), result.attempt.vaultId);
            else setView('lobby');
          }}
        />
        {briefing}
      </div>
    );
  }

  if (view === 'builder') {
    return (
      <div className="blueprint-paper min-h-screen px-3 py-3 text-[#f5ebd6]">
        <div className="community-shell">
          <button
            type="button"
            className="px-btn mb-3 px-2 text-xs"
            onClick={() => setView('lobby')}
          >
            ← Lobby
          </button>
          <VaultBuilder
            draft={init.builder.draft}
            caseLabel={`#${String(init.vault.caseNumber).padStart(3, '0')}`}
            canPublish={init.builder.canPublishToday}
            onSave={async (title, layout) => {
              const response = await raceApi.saveDraft(
                init.dayKey,
                title,
                layout
              );
              await refresh(true);
              return response.message;
            }}
            onPublish={async (title, layout, solution) => {
              const response = await raceApi.publish(
                init.dayKey,
                title,
                layout,
                solution
              );
              notify(response.message);
              await refresh(true);
              setView('lobby');
            }}
          />
        </div>
      </div>
    );
  }

  const cleared = init.entry !== null && init.entry.clearedAt !== null;
  const raceTime = init.entry ? init.entry.totalMs + init.entry.penaltyMs : 0;
  const open = init.entry?.openAttempt ?? null;

  return (
    <div className="blueprint-paper min-h-screen px-3 py-3 text-[#f5ebd6]">
      <div className="community-shell flex flex-col gap-3">
        <TopBar init={init} audio={audio} onAudio={toggleAudio} />
        <nav
          aria-label="Vault modes"
          className="mission-picker grid grid-cols-3 gap-2"
        >
          {missions.map(({ id, label }) => (
            <button
              type="button"
              key={id}
              aria-pressed={lobbyPanel === id}
              disabled={busy}
              className="px-btn min-h-12 px-1 text-sm sm:px-3"
              onClick={() => setLobbyPanel(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        {error && (
          <p className="border-2 border-[#fb7185] bg-[#2a0d16] p-2 text-sm text-[#fecdd3]">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-[#e6c46e]">
            {notice}
          </p>
        )}

        {lobbyPanel === 'today' && (
          <>
            <section className="px-panel px-panel--gold flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="px-label text-xs text-[#e6c46e]">
                    TODAY’S VAULT · {init.dayKey}
                  </p>
                  <h1 className="text-2xl leading-tight">{init.vault.title}</h1>
                </div>
                <DifficultyChip difficulty={init.vault.difficulty} />
              </div>
              <VaultScene layout={init.vault.layout} />
              <div className="flex items-center justify-between font-mono text-xs text-[#a8b8cc]">
                <span>PAR {init.vault.par}</span>
                {init.leaderboard.crowdVisible && (
                  <span>
                    {init.leaderboard.plays} in today ·{' '}
                    {init.leaderboard.clears} cracked
                  </span>
                )}
              </div>
              {cleared && init.entry ? (
                <>
                  <p className="px-title text-3xl text-[#99f6e4]">
                    {formatRaceTime(raceTime)}
                  </p>
                  <p className="font-mono text-sm text-[#a8b8cc]">
                    {init.entry.attempts}{' '}
                    {init.entry.attempts === 1 ? 'try' : 'tries'} ·{' '}
                    {init.entry.clearMoves ?? 0} moves
                    {init.leaderboard.you
                      ? ` · rank #${init.leaderboard.you.rank}`
                      : ''}
                  </p>
                  {init.entry.clearAttemptId && (
                    <button
                      type="button"
                      className="px-btn px-btn--teal min-h-12 w-full text-sm"
                      disabled={busy}
                      onClick={() => {
                        const id = init.entry?.clearAttemptId;
                        if (!id) return;
                        setBusy(true);
                        setNotice('');
                        setError('');
                        setMode('race');
                        setCommented(false);
                        void finish(id).finally(() => setBusy(false));
                      }}
                    >
                      View my Dossier
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="px-btn px-btn--gold min-h-[48px] w-full text-sm"
                  disabled={busy || !init.user}
                  onClick={() =>
                    requestStart(
                      'race',
                      vaultContents(init.vault.layout),
                      undefined,
                      !!open
                    )
                  }
                >
                  {busy
                    ? 'Opening the vault…'
                    : open
                      ? 'Resume your run'
                      : 'Crack the vault'}
                </button>
              )}
              {!init.user && (
                <p className="text-sm text-[#fecdd3]">
                  Sign in to Reddit to enter the race.
                </p>
              )}
              {init.entry && !cleared && (
                <p className="font-mono text-xs text-[#a8b8cc]">
                  Committed clock: {formatRaceTime(raceTime)} · attempts{' '}
                  {init.entry.attempts} · hints {init.entry.hints}/3
                </p>
              )}
              <p className="text-xs leading-snug text-[#a8b8cc]">
                One vault for every thief. The clock starts on your first
                attempt and keeps every retry. Caught runs add 10 seconds; hints
                add 20.
              </p>
            </section>

            <div id="standings">
              <Leaderboard init={init} />
            </div>
          </>
        )}

        {lobbyPanel === 'chase' && (
          <RaidList
            cards={init.raids}
            recent={init.recentRaid}
            busy={busy || !init.user}
            reporting={reporting}
            onRaid={(card) =>
              requestStart('raid', card.contents, card.id, card.canResume)
            }
            onToggleReport={(id) =>
              setReporting((current) => (current === id ? null : id))
            }
            onReport={report}
          />
        )}

        {lobbyPanel === 'create' && (
          <Section
            title="Create a vault"
            action={
              <span className="font-mono text-xs text-[#92abbd]">
                {init.builder.published ? 'live' : 'one / day'}
              </span>
            }
          >
            {init.builder.published ? (
              <div className="flex flex-col gap-1">
                <p className="text-sm text-[#f5ebd6]">
                  {init.builder.published.title}
                </p>
                <p className="font-mono text-xs text-[#a8b8cc]">
                  {init.builder.published.plays} plays ·{' '}
                  {init.builder.published.clears} cracks ·{' '}
                  {init.builder.published.hidden ? 'Hidden' : '72h raid window'}
                </p>
                <p className="text-xs text-[#92abbd]">
                  Your loot stays with you when anyone raids this vault.
                </p>
              </div>
            ) : init.builder.unlocked ? (
              <>
                <p className="text-sm leading-snug text-[#a8b8cc]">
                  Lay out traps, gates and patrols. Prove your escape, then send
                  your vault to the chase queue.
                </p>
                <button
                  type="button"
                  className="px-btn px-btn--teal min-h-[44px] w-full text-sm"
                  onClick={() => setView('builder')}
                >
                  Open vault editor
                </button>
              </>
            ) : (
              <p className="text-sm leading-snug text-[#a8b8cc]">
                Sign in to Reddit to create and publish your own vault.
              </p>
            )}
            {init.builder.earlierVaults.length > 0 && (
              <details className="border-t border-[#24384e] pt-2 text-sm">
                <summary className="cursor-pointer text-[#e6c46e]">
                  Earlier vaults
                </summary>
                <ul className="mt-2 flex flex-col gap-2">
                  {init.builder.earlierVaults.map((published) => (
                    <li
                      key={published.id}
                      className="flex flex-wrap justify-between gap-2"
                    >
                      <span>{published.title}</span>
                      <span className="font-mono text-xs text-[#a8b8cc]">
                        {published.hidden
                          ? 'Hidden'
                          : published.archived
                            ? 'Archived'
                            : 'Live'}{' '}
                        · {published.plays} plays · {published.clears} cracks
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Section>
        )}

        {lobbyPanel === 'chase' && init.vaultOfTheDay && (
          <section className="px-panel flex flex-col gap-1 p-3">
            <p className="px-label text-xs text-[#e6c46e]">VAULT OF THE DAY</p>
            <p className="text-sm text-[#f5ebd6]">
              {init.vaultOfTheDay.title} by {init.vaultOfTheDay.author}
            </p>
            <p className="font-mono text-xs text-[#a8b8cc]">
              {init.vaultOfTheDay.plays} verified plays
            </p>
          </section>
        )}

        {briefing}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
