import type { CommunityRedis, StoreTransaction } from '../communityStore';

// Test/local-preview adapter. Never imported by the production entrypoint.
export function createMemoryRedis() {
  const values = new Map<string, string>();
  const hashes = new Map<string, Record<string, string>>();
  const sorted = new Map<string, Map<string, number>>();
  const versions = new Map<string, number>();
  let activeTransactions = 0;
  const bump = (key: string) => versions.set(key, (versions.get(key) ?? 0) + 1);
  const set = (key: string, value: string) => {
    values.set(key, value);
    bump(key);
  };
  const increment = (key: string, field: string, amount: number) => {
    const hash = hashes.get(key) ?? {};
    hash[field] = String((Number(hash[field]) || 0) + amount);
    hashes.set(key, hash);
    bump(key);
  };
  const zadd = (key: string, member: string, score: number) => {
    const z = sorted.get(key) ?? new Map<string, number>();
    z.set(member, score);
    sorted.set(key, z);
    bump(key);
  };
  const redis: CommunityRedis = {
    async get(key) {
      return values.get(key);
    },
    async mGet(keys) {
      return keys.map((key) => values.get(key) ?? null);
    },
    async set(key, value, options) {
      if (options?.nx && values.has(key)) return null;
      set(key, value);
      return 'OK';
    },
    async incrBy(key, amount) {
      const value = Number(values.get(key) ?? '0') + amount;
      set(key, String(value));
      return value;
    },
    async expire() {},
    async del(...keys) {
      for (const key of keys) {
        values.delete(key);
        hashes.delete(key);
        sorted.delete(key);
        bump(key);
      }
    },
    async hGetAll(key) {
      return { ...hashes.get(key) };
    },
    async zRange(key, start, stop, options) {
      let entries = [...(sorted.get(key) ?? new Map<string, number>())]
        .map(([member, score]) => ({ member, score }))
        .sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));
      if (options?.reverse) entries.reverse();
      if (options?.by === 'score')
        entries = entries.filter(
          (e) =>
            e.score >= Number(options.reverse ? stop : start) &&
            e.score <= Number(options.reverse ? start : stop)
        );
      else {
        const end = Number(stop);
        entries = entries.slice(
          Number(start),
          end === -1 ? undefined : end + 1
        );
      }
      if (options?.limit)
        entries = entries.slice(
          options.limit.offset,
          options.limit.offset + options.limit.count
        );
      return entries;
    },
    async zRank(key, member) {
      const entries = [...(sorted.get(key) ?? new Map<string, number>())]
        .map(([id, score]) => ({ member: id, score }))
        .sort((a, b) => a.score - b.score || a.member.localeCompare(b.member));
      const index = entries.findIndex((entry) => entry.member === member);
      return index < 0 ? null : index;
    },
    async zScore(key, member) {
      return sorted.get(key)?.get(member) ?? null;
    },
    async zCard(key) {
      return sorted.get(key)?.size ?? 0;
    },
    async watch(...keys) {
      activeTransactions++;
      const watched = new Map(keys.map((key) => [key, versions.get(key) ?? 0]));
      const queue: Array<() => void> = [];
      let closed = false;
      const close = () => {
        if (!closed) {
          activeTransactions--;
          closed = true;
        }
      };
      const tx: StoreTransaction = {
        async multi() {},
        async set(key, value) {
          queue.push(() => set(key, value));
        },
        async hIncrBy(key, field, amount) {
          queue.push(() => increment(key, field, amount));
        },
        async zAdd(key, ...members) {
          queue.push(() => {
            for (const m of members) zadd(key, m.member, m.score);
          });
        },
        async zIncrBy(key, member, amount) {
          queue.push(() =>
            zadd(key, member, (sorted.get(key)?.get(member) ?? 0) + amount)
          );
        },
        async zRem(key, members) {
          queue.push(() => {
            for (const member of members) sorted.get(key)?.delete(member);
            bump(key);
          });
        },
        async exec() {
          close();
          if (
            [...watched].some(
              ([key, version]) => (versions.get(key) ?? 0) !== version
            )
          )
            return [];
          for (const command of queue) command();
          return queue.map(() => 'OK');
        },
        async discard() {
          close();
        },
        async unwatch() {
          close();
        },
      };
      return tx;
    },
  };
  return {
    redis,
    values,
    hashes,
    sorted,
    activeTransactions: () => activeTransactions,
  };
}
