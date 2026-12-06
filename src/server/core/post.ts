import { context, reddit, redis } from '@devvit/web/server';
import { generateDailyHeist, getUtcDayKey } from '../../shared/daily';

export async function createPost(targetDayKey?: string) {
  const dayKey = targetDayKey ?? getUtcDayKey();
  const heist = generateDailyHeist(dayKey);
  const title = `Vaultline Case #${String(heist.caseNumber).padStart(3, '0')}: ${heist.codename} [${heist.modifier.label}]`;

  const post = await reddit.submitCustomPost({
    title,
    subredditName: context.subredditName,
    entry: 'default',
  });

  await Promise.all([
    redis.set(`vaultline:post:${post.id}:dayKey`, dayKey),
    redis.set(`vaultline:posted:${dayKey}`, post.id),
  ]);

  try {
    const comment = await reddit.submitComment({
      id: post.id,
      text: `**Case #${String(heist.caseNumber).padStart(3, '0')} — ${heist.codename}**\n\nDaily Modifier: **${heist.modifier.label}** — ${heist.modifier.description}\n\n*Share your route glyph or debate which floor shortcut paid off below!*`,
    });
    await redis.set(`vaultline:pinned:${post.id}`, comment.id);
    try {
      await comment.distinguish(true);
    } catch {
      // Non-mod playtest environments may disallow distinguish; reply threading still works
    }
  } catch (err) {
    console.warn('Could not pre-create pinned thread comment:', err);
  }

  return post;
}
