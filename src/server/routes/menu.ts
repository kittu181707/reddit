import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createPost, pinRaceRules } from '../core/post';
import { CommunityError } from '../communityStore';

export const menu = new Hono();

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
