import { isAxiosError } from 'axios';
import { ClsService } from 'nestjs-cls';
import { BotsAttemptedState, CustomJob, JobData } from './types';
import { Bot } from '@tf2-automatic/bot-manager-data';

export async function botAttemptErrorHandler<
  JobDataType extends JobData<unknown, BotsAttemptedState>,
>(cls: ClsService, err: unknown, job: CustomJob<JobDataType>) {
  const bot: string | undefined = cls.get('bot')?.steamid64;

  // Errors without a response count too, or a bot that crashed is tried again and again
  if (isAxiosError(err) && bot !== undefined) {
    const botsAttempted = job.data.state.botsAttempted ?? {};
    botsAttempted[bot] = (botsAttempted[bot] ?? 0) + 1;

    job.data.state.botsAttempted = botsAttempted;

    await job.updateData(job.data).catch(() => {
      // Ignore error
    });
  }
}

// Bots without a rate limit group share one, because they probably use the same IP address
export function getGroup(bot: Bot): string {
  return bot.rateLimitGroup ?? '';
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

  const getAttempts = (bot: Bot) =>
    job.data.state.botsAttempted?.[bot.steamid64] ?? 0;
  const getLastUsed = (bot: Bot) => Number(lastUsed[bot.steamid64] ?? 0);

  const names = [...new Set(bots.map(getGroup))];
  const groups = names.map((name) => {
    const members = bots.filter((bot) => getGroup(bot) === name);
    return {
      members,
      attempts: members.reduce((sum, bot) => sum + getAttempts(bot), 0),
      lastUsed: Math.max(...members.map(getLastUsed)),
    };
  });

  // Fewest attempts first, then the one that was used the longest time ago
  const [group] = groups.sort(
    (a, b) => a.attempts - b.attempts || a.lastUsed - b.lastUsed,
  );
  const [bot] = group.members.sort(
    (a, b) =>
      getAttempts(a) - getAttempts(b) || getLastUsed(a) - getLastUsed(b),
  );
  return bot;
}
