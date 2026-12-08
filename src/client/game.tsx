import './index.css';
import { navigateTo, showToast } from '@devvit/web/client';
import {
  memo,
  StrictMode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import { samePoint, stepFloor, type PlayState } from '../shared/engine';
import {
  asFloor,
  VAULT_LIMITS,
  vaultContents,
  type VaultContents,
  type VaultFeature,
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
import { DifficultyStars } from './components/DifficultyStars';
import {
  MissionBriefing,
  VaultFeatureIcon,
} from './components/MissionBriefing';
import { VaultBoard } from './components/VaultBoard';
import { VaultBuilder } from './components/VaultBuilder';
import { VaultScene } from './components/VaultPreview';
import { isLocalPreview, raceApi } from './raceClient';

type View = 'lobby' | 'play' | 'dossier' | 'builder';
type LobbyPanel = 'today' | 'create' | 'chase';
type MoveInput = { target: Point } | { delta: Point };
type PendingMove = { target: Point; predicted: PlayState };

const MAX_PENDING_MOVES = 4;

function matchesPrediction(actual: PlayState, predicted: PlayState): boolean {
  return (
    actual.turn === predicted.turn &&
    samePoint(actual.pos, predicted.pos) &&
    actual.hasLoot === predicted.hasLoot &&
    actual.hasBonus === predicted.hasBonus &&
    actual.status === predicted.status &&
    actual.caughtBy === predicted.caughtBy
  );
}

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

const legendLabels: Record<VaultFeature | 'diamond' | 'exit', string> = {
  diamond: 'Diamond · collect first',
  exit: 'Exit · escape through the door',
  officer: 'Police · avoid the lit square',
  dog: 'Dog · paw marks its next tile',
  laser: 'Laser · cross when the beam is off',
  vent: 'Vent · follow matching marks',
  hole: 'Hole · never step here',
  mine: 'Mine · cross on green',
  shutter: 'Lock · opens with the diamond',
  turnstile: 'One-way · follow the arrow',
  wall: 'Wall · blocked',
  ruby: 'Ruby · optional loot',
};

const Legend = memo(function Legend({ layout }: { layout: VaultLayout }) {
  const features = vaultContents(layout).map(({ kind }) => kind);
  const items = [
    'diamond',
    'exit',
    ...features,
  ] satisfies (keyof typeof legendLabels)[];
  return (
    <ul
      aria-label="Board key"
      className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[#cfdae6]"
    >
      {items.map((kind) => (
        <li key={kind} className="flex items-center gap-2">
          <VaultFeatureIcon kind={kind} className="h-6 w-6 shrink-0" />
          {legendLabels[kind]}
        </li>
      ))}
    </ul>
  );
});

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
            <DifficultyStars difficulty={card.difficulty} />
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
  predictedState,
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
  predictedState: PlayState | null;
  entry: InitResponse['entry'];
  offset: number;
  expired: boolean;
  busy: boolean;
  hint: string;
  onMove: (input: MoveInput) => void;
  onHint: () => void;
  onLeave: () => void;
}) {
  const floor = useMemo(
    () => asFloor(vault.layout, vault.title),
    [vault.layout, vault.title]
  );
  const state = predictedState ?? attempt.state;
  const controlsBusy = busy || predictedState !== null;
  const committed =
    mode === 'race' && entry ? entry.totalMs + entry.penaltyMs : 0;
  const tries = (mode === 'race' ? (entry?.attempts ?? 0) : 0) + 1;
  const hintsLeft = Math.max(
    0,
    RACE_RULES.MAX_HINTS_PER_DAY - (entry?.hints ?? 0)
  );
  const firstStep = state.turn === 0 ? attempt.firstStep : null;
  const canMove =
    !busy &&
    !expired &&
    attempt.status === 'active' &&
    state.status === 'playing' &&
    state.turn < VAULT_LIMITS.actions;
  return (
    <div className="community-shell flex flex-col gap-2 pb-4">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b-2 border-[#203348] bg-[#070c14]/95 py-2">
        <button
          type="button"
          className="px-btn px-2 text-sm"
          aria-label="End attempt"
          disabled={controlsBusy}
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
          <p>{state.turn} moves</p>
        </div>
        <button
          type="button"
          className="px-btn min-h-[38px] px-2 text-xs"
          title="Wait one turn (Space)"
          disabled={
            !canMove || (!!firstStep && !samePoint(firstStep, state.pos))
          }
          onClick={() => onMove({ delta: { x: 0, y: 0 } })}
        >
          Wait
        </button>
        {mode === 'race' && (
          <button
            type="button"
            className="px-btn min-h-[38px] px-2 text-xs"
            aria-label={`Hint (${hintsLeft} left, adds 20 seconds)`}
            disabled={
              controlsBusy ||
              expired ||
              hintsLeft === 0 ||
              attempt.status !== 'active'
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
            : state.hasLoot
              ? 'Diamond secured. Reach the green exit. Watch for striped lasers and guard sightlines.'
              : 'The diamond unlocks the exit. Tap your own tile to wait one beat; the guards and lasers still advance.'}
        </p>
      )}
      <div className="vault-board-frame">
        <VaultBoard
          floor={floor}
          playerPos={state.pos}
          playerRoute={state.route}
          turn={state.turn}
          hasLoot={state.hasLoot}
          hasBonus={state.hasBonus}
          status={state.status}
          caughtBy={state.caughtBy}
          interactive={canMove}
          requiredStep={firstStep}
          onCellTap={(target) => onMove({ target })}
          onKeyStep={(delta) => onMove({ delta })}
        />
      </div>
      <Legend layout={vault.layout} />
      <p className="text-center text-xs text-[#a8b8cc]">
        Cyan corners mark safe steps · Space waits one turn.
      </p>
      {expired && (
        <button
          type="button"
          className="px-btn min-h-11 text-sm"
          disabled={controlsBusy}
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
  const [predictedState, setPredictedState] = useState<PlayState | null>(null);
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
  const moveQueue = useRef<{
    confirmed: AttemptView;
    pending: PendingMove[];
  } | null>(null);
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
    if (view === 'play') {
      window.scrollTo({ top: 0 });
      return;
    }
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
      moveQueue.current = { confirmed: response.attempt, pending: [] };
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
    moveQueue.current = null;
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

  const move = async (input: MoveInput) => {
    const queue = moveQueue.current;
    if (
      !queue ||
      !vault ||
      busy ||
      expired ||
      queue.pending.length >= MAX_PENDING_MOVES ||
      queue.confirmed.status !== 'active'
    )
      return;
    const state = queue.pending.at(-1)?.predicted ?? queue.confirmed.state;
    const target =
      'target' in input
        ? input.target
        : {
            x: state.pos.x + input.delta.x,
            y: state.pos.y + input.delta.y,
          };
    const firstStep = queue.confirmed.firstStep;
    if (
      state.turn >= VAULT_LIMITS.actions ||
      (firstStep && state.turn === 0 && !samePoint(firstStep, target))
    )
      return;
    const { nextState, event } = stepFloor(
      asFloor(vault.layout),
      state,
      target
    );
    if (nextState === state) return;

    queue.pending.push({ target, predicted: nextState });
    setPredictedState(nextState);
    setHint('');
    if (event === 'loot') sound.playLoot();
    else if (event === 'vent') sound.playVent();
    else if (event === 'wait') sound.playWait();
    else if (event === 'step' || event === 'bonus') sound.playStep();

    // The first input drains the queue. The server receives each move in order.
    if (queue.pending.length > 1) return;
    try {
      while (queue.pending.length) {
        const next = queue.pending[0]!;
        const response = await raceApi.move(
          queue.confirmed.id,
          queue.confirmed.state.turn,
          next.target
        );
        queue.confirmed = response.attempt;
        queue.pending.shift();
        if (response.attempt.status !== 'active') {
          setAttempt(response.attempt);
          setPredictedState(response.attempt.state);
          setOffset(clockOffset(response.serverNow));
          await finish(response.attempt.id);
          return;
        }
        if (!matchesPrediction(response.attempt.state, next.predicted)) {
          // Later inputs were chosen on a different board; wait for new input.
          queue.pending.length = 0;
        }
        if (!queue.pending.length) {
          setAttempt(response.attempt);
          setOffset(clockOffset(response.serverNow));
        }
      }
    } catch (e) {
      moveQueue.current = null;
      await refresh(true);
      setError(errorText(e));
      setView('lobby');
    } finally {
      setPredictedState(null);
    }
  };

  const askHint = async () => {
    if (
      !attempt ||
      !moveQueue.current ||
      busy ||
      moveQueue.current.pending.length ||
      expired
    )
      return;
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
          predictedState={predictedState}
          entry={init.entry}
          offset={offset}
          expired={expired}
          busy={busy}
          hint={error || hint}
          onMove={(input) => void move(input)}
          onHint={() => void askHint()}
          onLeave={() => {
            if (busy || !moveQueue.current || moveQueue.current.pending.length)
              return;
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
          busy={busy || predictedState !== null}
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
                <div className="flex items-start justify-between gap-2 text-sm text-[#f5ebd6]">
                  <p className="min-w-0 break-words">
                    {init.builder.published.title}
                  </p>
                  <DifficultyStars
                    difficulty={init.builder.published.difficulty}
                  />
                </div>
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
                      <span className="min-w-0 break-words">
                        {published.title}
                      </span>
                      <DifficultyStars difficulty={published.difficulty} />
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
