import assert from 'assert';
import { isAxiosError } from 'axios';
import { ClsService } from 'nestjs-cls';
import { BotsAttemptedState, CustomJob, JobData } from './types';
import { Bot } from '@tf2-automatic/bot-manager-data';

export async function botAttemptErrorHandler<
  JobDataType extends JobData<unknown, BotsAttemptedState>,
>(cls: ClsService, err: unknown, job: CustomJob<JobDataType>) {
  if (isAxiosError(err) && err.response !== undefined) {
    const botsAttempted = job.data.state.botsAttempted ?? {};

    const bot: string | undefined = cls.get('bot');
    assert(bot !== undefined, 'Bot is not set');

    botsAttempted[bot] = (botsAttempted[bot] ?? 0) + 1;

    job.data.state.botsAttempted = botsAttempted;

    await job.updateData(job.data).catch(() => {
      // Ignore error
    });
  }
}

// Bots without a rate limit group are their own group
export function getGroup(bot: Bot): string {
  return bot.rateLimitGroup
    ? `group:${bot.rateLimitGroup}`
    : `bot:${bot.steamid64}`;
}

interface Usage {
  attempts: number;
  lastUsed: number;
}

// Fewest attempts first, then the one that was used the longest time ago
function compareUsage(a: Usage, b: Usage): number {
  return a.attempts - b.attempts || a.lastUsed - b.lastUsed;
}

// Selects the group first, so that the load is spread over rate limits and not over bots
export function selectBot(
  job: CustomJob<JobData<unknown, BotsAttemptedState>>,
  bots: Bot[],
  lastUsed: Record<string, string>,
): Bot {
  if (bots.length === 0) {
    throw new Error('No bots available');
  }

  const groups = new Map<string, Usage & { bots: (Usage & { bot: Bot })[] }>();

  for (const bot of bots) {
    const usage = {
      bot,
      attempts: job.data.state.botsAttempted?.[bot.steamid64] ?? 0,
      lastUsed: Number(lastUsed[bot.steamid64] ?? 0),
    };

    const key = getGroup(bot);
    const group = groups.get(key) ?? { attempts: 0, lastUsed: 0, bots: [] };
    group.attempts += usage.attempts;
    group.lastUsed = Math.max(group.lastUsed, usage.lastUsed);
    group.bots.push(usage);
    groups.set(key, group);
  }

  const [group] = [...groups.values()].sort(compareUsage);
  return group.bots.sort(compareUsage)[0].bot;
}
