import { Hono } from 'hono';
import type { PlayState } from '../../shared/engine';
import {
  createInitialPlayState,
  DIR_DELTA,
  stepFloor,
} from '../../shared/engine';
import type { VaultLayout } from '../../shared/layout';
import { asFloor, isRecord } from '../../shared/layout';
import { computeHazardPeriod } from '../../shared/solver';
import type { PublicUser } from '../../shared/raceApi';
import type { Point } from '../../shared/types';
import {
  emptyProfile,
  storeKeys,
  type CommunityRedis,
} from '../communityStore';
import { createRaceRouter } from '../routes/api';
import { createMemoryRedis } from './memoryRedis';

export type Harness = ReturnType<typeof createHarness>;

export function createHarness(memory = createMemoryRedis()) {
  let now = Date.parse('2026-12-08T12:00:00Z');
  let viewer: PublicUser | null = {
    id: 'u1',
    username: 'alpha',
  };
  const comments: Array<{ id: string; text: string; runAs: string }> = [];
  const { router, settleExpiredAttempts } = createRaceRouter({
    redis: memory.redis,
    context: {
      get userId() {
        return viewer?.id;
      },
      postId: 't3_testpost',
      subredditName: 'vaultline_test',
    },
    getUser: async () => viewer,
    now: () => now,
    submitResultComment: async (comment) => {
      comments.push(comment);
      return { id: 't1_verified' };
    },
  });
  const app = new Hono();
  app.route('/api', router);

  async function call(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await app.request(path, {
      method,
      ...(body === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
    const json: unknown = await response.json();
    return { status: response.status, body: isRecord(json) ? json : {} };
  }

  return {
    memory,
    app,
    call,
    comments,
    settleExpiredAttempts,
    now: () => now,
    setNow: (value: number) => {
      now = value;
    },
    advance: (ms: number) => {
      now += ms;
    },
    viewer: () => viewer,
    as: (user: PublicUser | null) => {
      viewer = user;
    },
  };
}

export function user(index: number): PublicUser {
  return { id: `u${index}`, username: `thief${index}` };
}

export async function unlockBuilder(
  redis: CommunityRedis,
  target: PublicUser
): Promise<void> {
  await redis.set(
    storeKeys.profile(target.id),
    JSON.stringify({ ...emptyProfile(), trainingDone: true })
  );
}

export function moveTargets(state: PlayState): Point[] {
  const list = Object.values(DIR_DELTA).map((delta) => ({
    x: state.pos.x + delta.x,
    y: state.pos.y + delta.y,
  }));
  list.push({ ...state.pos });
  return list;
}

export function caughtPrefix(layout: VaultLayout): Point[] | null {
  const floor = asFloor(layout);
  const period = computeHazardPeriod(floor);
  const start = createInitialPlayState(floor);
  type Node = { state: PlayState; inputs: Point[] };
  const queue: Node[] = [{ state: start, inputs: [] }];
  const seen = new Set<string>([
    `${start.pos.x},${start.pos.y},${start.turn % period},${start.hasLoot}`,
  ]);
  let head = 0;
  while (head < queue.length) {
    const node = queue[head++]!;
    if (node.inputs.length >= 12) continue;
    for (const target of moveTargets(node.state)) {
      const { nextState } = stepFloor(floor, node.state, target);
      if (nextState.turn !== node.state.turn + 1) continue;
      const inputs = [...node.inputs, target];
      if (nextState.status === 'caught') return inputs;
      if (nextState.status !== 'playing') continue;
      const key = `${nextState.pos.x},${nextState.pos.y},${
        nextState.turn % period
      },${nextState.hasLoot}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ state: nextState, inputs });
    }
  }
  return null;
}

export function attemptStatus(body: Record<string, unknown>): string | null {
  const attempt = body.attempt;
  if (!isRecord(attempt) || typeof attempt.status !== 'string') return null;
  return attempt.status;
}

export function attemptIdOf(body: Record<string, unknown>): string | null {
  const attempt = body.attempt;
  if (!isRecord(attempt) || typeof attempt.id !== 'string') return null;
  return attempt.id;
}

export async function playRoute(
  harness: Harness,
  attemptId: string,
  inputs: Point[],
  firstTurn = 0
): Promise<{ status: number; body: Record<string, unknown> }> {
  let last: { status: number; body: Record<string, unknown> } = {
    status: 200,
    body: {},
  };
  for (const [index, target] of inputs.entries()) {
    last = await harness.call('POST', '/api/attempt-move', {
      attemptId,
      target,
      turn: firstTurn + index,
    });
    if (last.status !== 200) return last;
    if (attemptStatus(last.body) !== 'active') return last;
  }
  return last;
}
