import type {
  ChallengeAttempt,
  CommunityInit,
  CommunityLeaders,
  Competition,
  ProfileResponse,
  PublicVault,
  VaultDraft,
  VaultFeed,
  VaultLayout,
} from '../shared/community';
import type { Point } from '../shared/types';

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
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
  if (!response.ok)
    throw new Error(
      typeof data.message === 'string'
        ? data.message
        : 'The vault service is unavailable.'
    );
  return data;
}
export const communityApi = {
  init: () => request<CommunityInit>('/init'),
  feed: (day: string, sort: string, offset = 0) =>
    request<VaultFeed>(
      `/vaults?day=${encodeURIComponent(day)}&sort=${encodeURIComponent(sort)}&offset=${offset}`
    ),
  detail: (id: string) =>
    request<{ vault: PublicVault; serverNow: number }>(
      `/vaults/${encodeURIComponent(id)}`
    ),
  start: (id: string) =>
    request<{
      vault: PublicVault;
      attempt: ChallengeAttempt;
      serverNow: number;
    }>(`/vaults/${encodeURIComponent(id)}/start`, {}),
  action: (
    id: string,
    revision: number,
    target: Point | 'abandon',
    commandId: string
  ) =>
    request<{ attempt: ChallengeAttempt; serverNow: number }>(
      `/vaults/${encodeURIComponent(id)}/action`,
      { revision, target, commandId }
    ),
  saveDraft: (competitionId: string, title: string, layout: VaultLayout) =>
    request<{ draft: VaultDraft; message: string }>('/draft', {
      competitionId,
      title,
      layout,
    }),
  publish: (
    competitionId: string,
    title: string,
    layout: VaultLayout,
    solution: Point[]
  ) =>
    request<{ vault: PublicVault; message: string }>('/vaults', {
      competitionId,
      title,
      layout,
      solution,
    }),
  profile: (offset = 0) =>
    request<ProfileResponse>(`/profile?offset=${offset}`),
  archive: () => request<{ competitions: Competition[] }>('/archive'),
  leaders: (category: 'heists' | 'published') =>
    request<{ leaders: CommunityLeaders }>(`/leaders?category=${category}`),
};
