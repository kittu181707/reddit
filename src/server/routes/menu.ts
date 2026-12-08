import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit, redis } from '@devvit/web/server';
import { createPost, pinRaceRules } from '../core/post';
import {
  CommunityError,
  storeKeys,
  type StoredModLog,
} from '../communityStore';

export const menu = new Hono();

menu.use('*', async (c, next) => {
  const { userId, subredditName } = context;
  const username =
    userId && subredditName ? await reddit.getCurrentUsername() : null;
  if (username && subredditName) {
    const moderators = await reddit
      .getModerators({ subredditName, username, limit: 1 })
      .all();
    if (moderators.some(({ id }) => id === userId)) return next();
  }
  return c.json<UiResponse>(
    { showToast: 'This action is for subreddit moderators.' },
    403
  );
});

menu.post('/post-create', async (c) => {
  try {
    const post = await createPost();

    return c.json<UiResponse>(
      {
        navigateTo: `https://www.reddit.com/comments/${post.id.replace(/^t3_/, '')}/`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create post',
      },
      400
    );
  }
});

menu.post('/pin-rules', async (c) => {
  try {
    await pinRaceRules(context.postId);
    return c.json<UiResponse>({ showToast: 'Vaultline rules pinned.' });
  } catch (error) {
    const text =
      error instanceof CommunityError
        ? error.message
        : 'Could not pin Vaultline rules.';
    return c.json<UiResponse>({ showToast: text }, 400);
  }
});

menu.post('/raid-report-log', async (c) => {
  const logs = await redis.zRange(storeKeys.modlog, 0, 9, {
    by: 'rank',
    reverse: true,
  });
  if (!logs.length)
    return c.json<UiResponse>({ showToast: 'No Vaultline raid reports yet.' });
  const lines = logs.map(({ member }) => {
    const log: StoredModLog = JSON.parse(member);
    return `${new Date(log.at).toISOString()} · ${log.action} · ${log.vaultId} · ${log.reason} · ${log.userId}`;
  });
  return c.json<UiResponse>({
    showForm: {
      name: 'raid-report-log',
      form: {
        title: 'Vaultline raid reports',
        acceptLabel: 'Close',
        fields: [
          {
            type: 'paragraph',
            name: 'events',
            label: 'Most recent reports',
            disabled: true,
            defaultValue: lines.join('\n'),
          },
        ],
      },
    },
  });
});

menu.post('/raid-report-log-close', (c) => c.json<UiResponse>({}));
