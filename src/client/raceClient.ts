import type {
  BeginAttemptResponse,
  BuilderDraft,
  CommentResultResponse,
  FinishAttemptResponse,
  HintResponse,
  InitResponse,
  LeaderboardView,
  MoveAttemptResponse,
  ProfileView,
  PublishVaultResponse,
  RaidCard,
  ReportVaultResponse,
  SplashResponse,
} from '../shared/raceApi';
import type { VaultLayout } from '../shared/layout';
import type { Point } from '../shared/types';

export function isStaticDemo(): boolean {
  return (
    import.meta.env.VITE_STATIC_DEMO === 'true' ||
    (import.meta.env.DEV &&
      new URLSearchParams(window.location.search).get('demo') === '1')
  );
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response =
    (import.meta.env.VITE_STATIC_DEMO === 'true' || import.meta.env.DEV) &&
    isStaticDemo()
      ? await import('./staticDemo').then(({ requestDemo }) =>
          requestDemo(path, body)
        )
      : await fetch(
          `/api${path}`,
          body === undefined
            ? undefined
            : {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              }
        );
  const data = await response.json();
  if (!response.ok) {
    const message =
      data !== null &&
      typeof data === 'object' &&
      'message' in data &&
      typeof data.message === 'string'
        ? data.message
        : 'The vault service is unavailable.';
    throw new Error(message);
  }
  return data;
}

export const raceApi = {
  splash: () => request<SplashResponse>('/splash'),
  init: () => request<InitResponse>('/init'),
  beginRace: (dayKey?: string) =>
    request<BeginAttemptResponse>('/begin-attempt', { mode: 'race', dayKey }),
  beginTraining: () =>
    request<BeginAttemptResponse>('/begin-attempt', { mode: 'training' }),
  beginRaid: (vaultId: string) =>
    request<BeginAttemptResponse>('/begin-attempt', {
      mode: 'raid',
      vaultId,
    }),
  move: (attemptId: string, turn: number, target: Point) =>
    request<MoveAttemptResponse>('/attempt-move', { attemptId, turn, target }),
  finish: (attemptId: string) =>
    request<FinishAttemptResponse>('/finish-attempt', { attemptId }),
  hint: (attemptId: string) => request<HintResponse>('/hint', { attemptId }),
  leaderboard: (day: string) =>
    request<{ serverNow: number; leaderboard: LeaderboardView }>(
      `/leaderboard?day=${encodeURIComponent(day)}`
    ),
  profile: () =>
    request<{
      user: { id: string; username: string } | null;
      profile: ProfileView;
    }>('/profile'),
  saveDraft: (dayKey: string, title: string, layout: VaultLayout) =>
    request<{ draft: BuilderDraft; message: string }>('/draft', {
      dayKey,
      title,
      layout,
    }),
  publish: (
    dayKey: string,
    title: string,
    layout: VaultLayout,
    solution: Point[]
  ) =>
    request<PublishVaultResponse>('/vaults', {
      dayKey,
      title,
      layout,
      solution,
    }),
  raids: () => request<{ serverNow: number; vaults: RaidCard[] }>('/raids'),
  report: (id: string, reason: 'unsafe' | 'unfair' | 'broken') =>
    request<ReportVaultResponse>(`/raids/${encodeURIComponent(id)}/report`, {
      reason,
    }),
  commentResult: (attemptId: string) =>
    request<CommentResultResponse>('/comment-result', { attemptId }),
};
