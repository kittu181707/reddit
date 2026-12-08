import './index.css';
import { navigateTo, showToast } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  asFloor,
  competitionAt,
  emptyProfile,
  type ChallengeAttempt,
  type CommunityInit,
  type CommunityLeaders,
  type Competition,
  type FeedSort,
  type ProfileResponse,
  type PublicVault,
} from '../shared/community';
import { isAdjacentOrSame, isWall } from '../shared/engine';
import type { Point } from '../shared/types';
import { sound, type AudioMode } from './audio';
import { communityApi } from './communityApi';
import { VaultCard } from './components/CommunityCards';
import { VaultBoard } from './components/VaultBoard';
import { VaultBuilder } from './components/VaultBuilder';
import { VaultReveal } from './components/VaultReveal';
import { installStaticDemo, isStaticDemo } from './staticDemo';
import { computeBoardTension } from './tension';

installStaticDemo();

type Tab = 'discover' | 'create' | 'profile' | 'archive';
const tabs: Array<[Tab, string]> = [
  ['discover', 'Discover'],
  ['create', 'Create'],
  ['profile', 'My vaults'],
  ['archive', 'Archive'],
];
const sorts: Array<[FeedSort, string]> = [
  ['newest', 'Newest'],
  ['challenged', 'Most challenged'],
  ['unbeaten', 'Unbeaten'],
  ['attempted', 'Attempted'],
  ['escaped', 'Escaped'],
];
const errorText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'Connection interrupted. Resume your saved run.';
function formatRemaining(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export const App = () => {
  const [init, setInit] = useState<CommunityInit | null>(null);
  const [tab, setTab] = useState<Tab>('discover');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [audio, setAudio] = useState<AudioMode>(sound.mode);
  const [sort, setSort] = useState<FeedSort>('newest');
  const [feed, setFeed] = useState<PublicVault[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [selected, setSelected] = useState<PublicVault | null>(null);
  const [attempt, setAttempt] = useState<ChallengeAttempt | null>(null);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [cycles, setCycles] = useState<Competition[]>([]);
  const [archiveDay, setArchiveDay] = useState('');
  const [leaders, setLeaders] = useState<CommunityLeaders>([]);
  const [leaderCategory, setLeaderCategory] = useState<'heists' | 'published'>(
    'heists'
  );
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [refreshKey, setRefreshKey] = useState(0);
  const [needsSync, setNeedsSync] = useState(false);
  const refreshedCycle = useRef('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const serverNow = now + offset;
  const bootstrap = useCallback(async () => {
    try {
      const data = await communityApi.init();
      setInit(data);
      setOffset(data.serverNow - Date.now());
      setOffline(false);
      setError('');
    } catch (e) {
      setError(errorText(e));
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    communityApi
      .init()
      .then((data) => {
        if (active) {
          setInit(data);
          setOffset(data.serverNow - Date.now());
          setOffline(false);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (active) {
          setError(errorText(e));
          setOffline(true);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  const cycle = init?.competition ?? competitionAt(serverNow);
  const day = tab === 'archive' ? archiveDay : cycle.id;
  useEffect(() => {
    if (
      !init ||
      offline ||
      selected ||
      (tab !== 'discover' && tab !== 'archive') ||
      !day
    )
      return;
    let active = true;
    communityApi
      .feed(day, sort)
      .then((data) => {
        if (active) {
          setFeed(data.vaults);
          setNextOffset(data.nextOffset);
          setOffset(data.serverNow - Date.now());
        }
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
  }, [init, offline, selected, tab, day, sort, refreshKey]);
  useEffect(() => {
    if (!init || offline || selected) return;
    let active = true;
    if (tab === 'profile')
      communityApi
        .profile()
        .then((data) => {
          if (active) setProfile(data);
        })
        .catch((e) => {
          if (active) setError(errorText(e));
        });
    if (tab === 'archive')
      communityApi
        .archive()
        .then((data) => {
          if (active) {
            setCycles(data.competitions);
            setArchiveDay((prev) => prev || data.competitions[0]?.id || '');
          }
        })
        .catch((e) => {
          if (active) setError(errorText(e));
        });
    return () => {
      active = false;
    };
  }, [tab, init, offline, selected, refreshKey]);
  useEffect(() => {
    if (tab !== 'profile' || offline) return;
    let active = true;
    communityApi
      .leaders(leaderCategory)
      .then((data) => {
        if (active) setLeaders(data.leaders);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [tab, leaderCategory, offline, refreshKey]);
  const resuming = useCallback(async () => {
    if (!selected) return;
    try {
      const data = await communityApi.detail(selected.id);
      setSelected(data.vault);
      setAttempt(data.vault.attempt);
      setOffset(data.serverNow - Date.now());
      setNeedsSync(false);
      setError('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }, [selected]);
  useEffect(() => {
    if (
      init &&
      serverNow >= init.competition.endsAt &&
      refreshedCycle.current !== init.competition.id
    ) {
      refreshedCycle.current = init.competition.id;
      void bootstrap().then(() => setRefreshKey((n) => n + 1));
    }
  }, [serverNow, init, bootstrap]);
  const expired =
    !!attempt &&
    attempt.status === 'in_progress' &&
    serverNow >= attempt.deadline;
  useEffect(() => {
    if (!expired || !selected) return;
    let active = true;
    communityApi
      .detail(selected.id)
      .then((data) => {
        if (active) {
          setSelected(data.vault);
          setAttempt(data.vault.attempt);
        }
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [expired, selected]);
  useEffect(() => {
    if (selected && attempt)
      sound.setTension(
        computeBoardTension(asFloor(selected.layout), attempt.state).value
      );
    else sound.setTension(0.12);
  }, [selected, attempt]);
  const openVault = async (vault: PublicVault) => {
    setBusy(true);
    setError('');
    setNeedsSync(false);
    try {
      const data = await communityApi.detail(vault.id);
      setSelected(data.vault);
      setAttempt(data.vault.attempt);
      setOffset(data.serverNow - Date.now());
      setConfirmEnd(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const perform = useCallback(
    async (target: Point | 'abandon') => {
      if (
        !selected ||
        !attempt ||
        attempt.status !== 'in_progress' ||
        pending.current ||
        expired ||
        needsSync
      )
        return;
      if (
        target !== 'abandon' &&
        (!isAdjacentOrSame(attempt.state.pos, target) ||
          isWall(asFloor(selected.layout), target))
      )
        return;
      pending.current = true;
      setBusy(true);
      setError('');
      try {
        const commandId =
          typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `cmd_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const data = await communityApi.action(
          selected.id,
          attempt.revision,
          target,
          commandId
        );
        setAttempt(data.attempt);
        setOffset(data.serverNow - Date.now());
        setConfirmEnd(false);
        if (data.attempt.status === 'escaped') sound.playCleared();
        else if (data.attempt.status === 'caught') sound.playCaught();
        else if (!attempt.state.hasLoot && data.attempt.state.hasLoot)
          sound.playLoot();
        else if (
          target !== 'abandon' &&
          target.x === attempt.state.pos.x &&
          target.y === attempt.state.pos.y
        )
          sound.playWait();
        else sound.playStep();
        if (data.attempt.status !== 'in_progress') {
          const detail = await communityApi.detail(selected.id);
          setSelected(detail.vault);
        }
      } catch (e) {
        setNeedsSync(true);
        setError(`${errorText(e)} Use Reconnect to load your saved state.`);
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [selected, attempt, expired, needsSync]
  );
  useEffect(() => {
    if (!selected || !attempt || attempt.status !== 'in_progress') return;
    const handler = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      const delta =
        event.key === 'ArrowUp' || event.key === 'w'
          ? { x: 0, y: -1 }
          : event.key === 'ArrowDown' || event.key === 's'
            ? { x: 0, y: 1 }
            : event.key === 'ArrowLeft' || event.key === 'a'
              ? { x: -1, y: 0 }
              : event.key === 'ArrowRight' || event.key === 'd'
                ? { x: 1, y: 0 }
                : event.key === ' '
                  ? { x: 0, y: 0 }
                  : null;
      if (delta) {
        event.preventDefault();
        void perform({
          x: attempt.state.pos.x + delta.x,
          y: attempt.state.pos.y + delta.y,
        });
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selected, attempt, perform]);
  const state = attempt?.state;
  const inProgress = attempt?.status === 'in_progress';
  const visibleSorts = init?.user ? sorts : sorts.slice(0, 3);
  const navigation = (next: Tab) => {
    if (pending.current) return;
    setSelected(null);
    setAttempt(null);
    setTab(next);
    setError('');
    setFeed([]);
    setNextOffset(null);
    setLoading(next === 'discover' || next === 'archive');
    setNeedsSync(false);
  };
  const mainProfile = profile?.stats ?? init?.profile ?? emptyProfile();
  return (
    <div className="blueprint-paper min-h-screen text-[#f5ebd6]">
      <div className="community-shell">
        <header className="flex items-center justify-between gap-2 py-3">
          <button
            type="button"
            className="text-left"
            onClick={() => navigation('discover')}
          >
            <span className="px-title block text-[17px] text-[#d4a843]">
              VAULTLINE
            </span>
            <span className="text-[11px] text-[#92abbd]">
              Community heists · {cycle.id}
              {isStaticDemo() && (
                <span className="text-[#2dd4bf]"> · local demo</span>
              )}
            </span>
          </button>
          <div className="flex gap-1.5">
            <button
              type="button"
              aria-label={`Audio mode: ${audio}`}
              className="px-btn min-h-[38px] px-2 text-[8px]"
              onClick={() => setAudio(sound.cycleMode())}
            >
              {audio === 'muted' ? 'Mute' : audio === 'sfx' ? '♪ SFX' : '♪ On'}
            </button>
          </div>
        </header>
        {!selected && (
          <nav className="grid grid-cols-4 gap-1" aria-label="Main navigation">
            {tabs.map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={`px-btn min-h-[40px] text-[8px] ${tab === id ? 'px-btn--gold' : ''}`}
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => navigation(id)}
              >
                {label}
              </button>
            ))}
          </nav>
        )}
        {error && (
          <div className="px-panel mt-3 p-3 text-sm" role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="px-btn mt-2 px-3 py-2 text-[9px]"
              disabled={busy}
              onClick={() => void (selected ? resuming() : bootstrap())}
            >
              {selected ? 'Reconnect' : 'Try connection'}
            </button>
          </div>
        )}
        <main className="flex flex-col gap-4 py-4">
          {!selected && tab === 'discover' && (
            <>
              <div>
                <p className="px-label text-[9px] text-[#2dd4bf]">
                  Create → challenge → reveal
                </p>
                <h1 className="mt-1 text-[25px] leading-tight">
                  Build your vault.
                  <br />
                  Challenge the community.
                  <br />
                  <span className="text-[#d4a843]">Steal the diamond.</span>
                </h1>
                <p className="mt-2 text-sm text-[#a8b8cc]">
                  One vault to publish. One shot at each rival’s vault.
                </p>
              </div>
              <div className="flex items-center justify-between border-y-2 border-[#203348] py-2 text-[12px]">
                <span>{cycle.id} · UTC</span>
                <span>
                  Reveal in{' '}
                  <strong className="text-[#e6c46e]">
                    {formatRemaining(cycle.endsAt - serverNow)}
                  </strong>
                </span>
              </div>
            </>
          )}
          {!selected && (tab === 'discover' || tab === 'archive') && (
            <>
              {tab === 'archive' && (
                <>
                  <div>
                    <p className="px-label text-[9px] text-[#2dd4bf]">
                      Daily reveal
                    </p>
                    <h1 className="text-2xl">The vault archive</h1>
                    <p className="text-sm text-[#a8b8cc]">
                      Replay creator solutions and compare your route.
                    </p>
                  </div>
                  <select
                    aria-label="Archive date"
                    className="px-inset min-h-[42px] p-2"
                    value={archiveDay}
                    onChange={(e) => setArchiveDay(e.target.value)}
                  >
                    {cycles.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.id} · {item.status}
                      </option>
                    ))}
                  </select>
                </>
              )}
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg">
                  {tab === 'archive' ? 'Revealed vaults' : 'Community vaults'}
                </h2>
                <select
                  aria-label="Sort community vaults"
                  value={sort}
                  className="px-inset min-h-[38px] max-w-[52%] px-2 text-sm"
                  onChange={(e) => {
                    const value = sorts.find((s) => s[0] === e.target.value);
                    if (value) setSort(value[0]);
                  }}
                >
                  {visibleSorts.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {loading ? (
                <p className="py-8 text-center text-sm text-[#b7c4d4]">
                  Opening the vault ledger…
                </p>
              ) : feed.length ? (
                <div>
                  {feed.map((vault) => (
                    <VaultCard
                      key={vault.id}
                      vault={vault}
                      onOpen={(vault) => void openVault(vault)}
                    />
                  ))}
                </div>
              ) : (
                <div className="py-7 text-center">
                  <p className="text-lg">
                    {offline
                      ? 'Connect to Reddit to find community vaults.'
                      : tab === 'archive'
                        ? 'No vaults match this archive filter yet.'
                        : sort === 'newest'
                          ? 'The floor is yours.'
                          : sort === 'attempted'
                            ? 'No challenges on your record for this day.'
                            : sort === 'escaped'
                              ? 'No escapes recorded for this day.'
                              : 'No vaults match this filter.'}
                  </p>
                  <p className="mt-1 text-sm text-[#a8b8cc]">
                    {tab === 'discover'
                      ? 'Create a vault and prove an escape to start today’s challenges.'
                      : 'Published vaults reveal here after UTC midnight.'}
                  </p>
                  {tab === 'discover' && (
                    <button
                      type="button"
                      className="px-btn px-btn--gold mt-4 px-5 py-3 text-[10px]"
                      onClick={() => navigation('create')}
                    >
                      Create your vault
                    </button>
                  )}
                </div>
              )}
              {nextOffset !== null && (
                <button
                  type="button"
                  className="px-btn py-3 text-[9px]"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const data = await communityApi.feed(
                        day,
                        sort,
                        nextOffset
                      );
                      setFeed((prev) => [...prev, ...data.vaults]);
                      setNextOffset(data.nextOffset);
                    } catch (e) {
                      setError(errorText(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  More vaults
                </button>
              )}
            </>
          )}
          {!selected &&
            tab === 'create' &&
            (init?.publishedToday ? (
              <div className="py-6">
                <p className="px-label text-[9px] text-[#86efac]">
                  Vault published
                </p>
                <h1 className="mt-2 text-2xl">Your challenge is live.</h1>
                <p className="mt-2 text-sm text-[#a8b8cc]">
                  The layout is frozen. See who escaped in My vaults, or
                  challenge another creator.
                </p>
                <button
                  type="button"
                  className="px-btn px-btn--gold mt-4 px-4 py-3 text-[9px]"
                  onClick={() => navigation('profile')}
                >
                  Inspect my vault
                </button>
              </div>
            ) : (
              <VaultBuilder
                key={cycle.id}
                draft={init?.draft ?? null}
                competitionId={cycle.id}
                canPublish={!!init?.user && !offline}
                onSave={async (title, layout) => {
                  const data = await communityApi.saveDraft(
                    cycle.id,
                    title,
                    layout
                  );
                  setInit((prev) =>
                    prev ? { ...prev, draft: data.draft } : prev
                  );
                  return data.message;
                }}
                onPublish={async (title, layout, solution) => {
                  const data = await communityApi.publish(
                    cycle.id,
                    title,
                    layout,
                    solution
                  );
                  setInit((prev) =>
                    prev ? { ...prev, publishedToday: data.vault.id } : prev
                  );
                  setSelected(data.vault);
                  setAttempt(null);
                  sound.playCleared();
                }}
              />
            ))}
          {!selected && tab === 'profile' && (
            <>
              <div>
                <p className="px-label text-[9px] text-[#2dd4bf]">
                  Your community record
                </p>
                <h1 className="text-2xl">
                  {init?.user ? `u/${init.user.username}` : 'Sign in to Reddit'}
                </h1>
              </div>
              <div className="profile-counters">
                {[
                  [mainProfile.vaultsCreated, 'Created'],
                  [mainProfile.published, 'Published'],
                  [mainProfile.successfulHeists, 'Escaped'],
                  [mainProfile.failedChallenges, 'Failed'],
                  [mainProfile.uniqueVaultsChallenged, 'Challenged'],
                ].map(([value, label]) => (
                  <div key={label}>
                    <strong>{value}</strong>
                    <span>{label}</span>
                  </div>
                ))}
              </div>
              <h2 className="text-lg">My published vaults</h2>
              {profile?.vaults.length ? (
                profile.vaults.map((v) => (
                  <VaultCard
                    key={v.id}
                    vault={v}
                    onOpen={(v) => void openVault(v)}
                  />
                ))
              ) : (
                <p className="text-sm text-[#a8b8cc]">
                  Your published vaults and their real challenge statistics
                  appear here.
                </p>
              )}
              {profile?.nextOffset !== null &&
                profile?.nextOffset !== undefined && (
                  <button
                    type="button"
                    className="px-btn py-2 text-[9px]"
                    onClick={async () => {
                      try {
                        const data = await communityApi.profile(
                          profile.nextOffset ?? 0
                        );
                        setProfile({
                          ...data,
                          vaults: [...profile.vaults, ...data.vaults],
                        });
                      } catch (e) {
                        setError(errorText(e));
                      }
                    }}
                  >
                    Older vaults
                  </button>
                )}
              <div className="mt-3 flex items-center justify-between">
                <h2 className="text-lg">Community activity</h2>
                <select
                  aria-label="Leaderboard category"
                  value={leaderCategory}
                  className="px-inset p-2 text-sm"
                  onChange={(e) =>
                    setLeaderCategory(
                      e.target.value === 'published' ? 'published' : 'heists'
                    )
                  }
                >
                  <option value="heists">Successful heists</option>
                  <option value="published">Vaults published</option>
                </select>
              </div>
              {leaders.length ? (
                <ol>
                  {leaders.map((leader, i) => (
                    <li
                      key={leader.username}
                      className="flex justify-between border-b border-[#24384e] py-2 text-sm"
                    >
                      <span>
                        {i + 1}. u/{leader.username}
                        {leader.isYou ? ' · you' : ''}
                      </span>
                      <strong>
                        {leaderCategory === 'heists'
                          ? leader.successfulHeists
                          : leader.published}
                      </strong>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-[#a8b8cc]">
                  No verified activity yet.
                </p>
              )}
            </>
          )}
          {selected && (
            <>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="px-btn min-h-[36px] px-3 text-[9px]"
                  onClick={() => {
                    setSelected(null);
                    setAttempt(null);
                    setError('');
                    setConfirmEnd(false);
                    setNeedsSync(false);
                    setRefreshKey((n) => n + 1);
                  }}
                >
                  ← Vaults
                </button>
                <span className="text-xs text-[#a8b8cc]">
                  {selected.competitionId} ·{' '}
                  {selected.isOwn
                    ? 'Your vault'
                    : `u/${selected.creator.username}`}
                </span>
              </div>
              <div>
                <p className="px-label text-[8px] text-[#d4a843]">
                  {selected.isOwn
                    ? 'Creator briefing'
                    : inProgress
                      ? 'Official attempt · no retries'
                      : attempt
                        ? 'Heist debrief'
                        : 'Challenge briefing'}
                </p>
                <h1 className="text-xl">{selected.title}</h1>
              </div>
              {selected.reveal ? (
                <VaultReveal vault={{ ...selected, attempt }} />
              ) : (
                <>
                  {attempt && (
                    <div className="flex items-center justify-between gap-2 border-y-2 border-[#24384e] py-2 text-[12px]">
                      <span>
                        Moves <strong>{state?.turn}</strong>
                      </span>
                      <span>
                        {state?.hasLoot
                          ? '◆ Diamond secured'
                          : '◇ Find diamond'}
                      </span>
                      <span className="text-[#e6c46e]">
                        {inProgress
                          ? formatRemaining(attempt.deadline - serverNow)
                          : attempt.status.toUpperCase()}
                      </span>
                    </div>
                  )}
                  <VaultBoard
                    floor={asFloor(selected.layout, selected.title)}
                    playerPos={state?.pos ?? selected.layout.start}
                    playerRoute={state?.route}
                    turn={state?.turn ?? 0}
                    hasLoot={state?.hasLoot ?? false}
                    hasBonus={state?.hasBonus ?? false}
                    status={state?.status ?? 'playing'}
                    caughtBy={state?.caughtBy}
                    showGhost={false}
                    interactive={inProgress && !busy && !error}
                    onCellTap={(point) => void perform(point)}
                  />
                  {inProgress && state && (
                    <>
                      <p className="text-center text-[12px] text-[#c4cfdd]">
                        {busy
                          ? 'Saving move…'
                          : state.hasLoot
                            ? 'Diamond secured. Reach the green exit.'
                            : 'Tap adjacent tiles. Tap yourself to wait.'}
                      </p>
                      <div className="movement-pad">
                        {(
                          [
                            ['←', -1, 0],
                            ['↑', 0, -1],
                            ['Wait', 0, 0],
                            ['↓', 0, 1],
                            ['→', 1, 0],
                          ] satisfies Array<[string, number, number]>
                        ).map(([label, dx, dy]) => (
                          <button
                            type="button"
                            key={label}
                            className="px-btn min-h-[42px] text-sm"
                            disabled={busy || !!error || expired}
                            onClick={() =>
                              void perform({
                                x: state.pos.x + dx,
                                y: state.pos.y + dy,
                              })
                            }
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="flex justify-between gap-2 text-xs text-[#8fa2b9]">
                        <span>Refresh resumes this exact run.</span>
                        <button
                          type="button"
                          className="underline"
                          disabled={busy}
                          onClick={() => {
                            if (confirmEnd) void perform('abandon');
                            else setConfirmEnd(true);
                          }}
                        >
                          {confirmEnd ? 'Confirm end attempt' : 'End attempt'}
                        </button>
                      </div>
                    </>
                  )}
                  {!attempt && !selected.isOwn && (
                    <>
                      <p className="text-sm text-[#bdc9d8]">
                        One official attempt. Start consumes it immediately. You
                        can resume the same run for 30 minutes, until UTC
                        midnight. An abandoned run counts as failed.
                      </p>
                      <button
                        type="button"
                        className="px-btn px-btn--gold min-h-[46px] text-[10px]"
                        disabled={busy || !init?.user}
                        onClick={async () => {
                          setBusy(true);
                          setError('');
                          try {
                            const data = await communityApi.start(selected.id);
                            setSelected(data.vault);
                            setAttempt(data.attempt);
                            setOffset(data.serverNow - Date.now());
                          } catch (e) {
                            setError(errorText(e));
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {init?.user
                          ? 'Begin official attempt'
                          : 'Sign in to Reddit to challenge'}
                      </button>
                    </>
                  )}
                  {selected.isOwn && (
                    <p className="text-sm text-[#a8b8cc]">
                      Your vault is immutable. The creator’s route reveals at
                      00:00 UTC. You cannot make an official attempt on your own
                      vault.
                    </p>
                  )}
                </>
              )}
              {attempt && !inProgress && (
                <section
                  className={`px-panel p-4 ${attempt.status === 'escaped' ? 'px-panel--green' : ''}`}
                >
                  <p className="px-label text-[10px] text-[#d4a843]">
                    {attempt.status === 'escaped'
                      ? 'ESCAPED'
                      : attempt.status === 'caught'
                        ? 'CAUGHT'
                        : 'ATTEMPT ENDED'}
                  </p>
                  <p className="mt-2 text-sm">
                    {attempt.state.turn} moves ·{' '}
                    {attempt.state.hasLoot
                      ? 'Diamond collected'
                      : 'Diamond not collected'}{' '}
                    · {attempt.state.usedVent ? 'Used a vent' : 'No vents used'}
                  </p>
                  <p className="mt-2 text-sm text-[#a8b8cc]">
                    This official attempt is consumed. Other creators’ vaults
                    are still open to you.
                  </p>
                  <button
                    type="button"
                    className="px-btn px-btn--gold mt-3 min-h-[42px] w-full text-[9px]"
                    onClick={() => navigation('discover')}
                  >
                    Explore another vault
                  </button>
                  <button
                    type="button"
                    className="px-btn mt-2 min-h-[40px] w-full text-[9px]"
                    onClick={async () => {
                      const text = `VAULTLINE · ${selected.title} by u/${selected.creator.username} · ${attempt.status.toUpperCase()} · ${attempt.state.turn} moves · ${selected.competitionId}`;
                      try {
                        await navigator.clipboard.writeText(text);
                        showToast('Heist card copied.');
                      } catch {
                        showToast(text);
                      }
                    }}
                  >
                    Copy result card
                  </button>
                </section>
              )}
              {!inProgress && (
                <div className="border-t-2 border-[#24384e] pt-3">
                  <p className="text-sm text-[#b5c4d5]">
                    {selected.stats.challengers} unique challengers ·{' '}
                    {selected.stats.escaped} escapes · {selected.stats.failed}{' '}
                    failed · {selected.stats.inProgress} in progress
                  </p>
                  {!selected.reveal && (
                    <p className="mt-1 text-xs text-[#e6c46e]">
                      Creator solution remains private until UTC midnight.
                    </p>
                  )}
                </div>
              )}
              {init?.discussionUrl && (
                <button
                  type="button"
                  className="px-btn min-h-[40px] text-[9px]"
                  onClick={() => {
                    if (init.discussionUrl) navigateTo(init.discussionUrl);
                  }}
                >
                  Discuss in Reddit comments ↗
                </button>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
