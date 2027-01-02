type Command = (...args: never[]) => unknown;

// In-memory Redis for hashes, sets, sorted sets and strings. Like ioredis with a keyPrefix, keys are
// prefixed except KEYS patterns.
export function createMemoryRedis(keyPrefix = '') {
  const hashes = new Map<string, Map<string, Buffer>>();
  const sets = new Map<string, Set<string>>();
  const strings = new Map<string, Buffer>();
  const sortedSets = new Map<string, { score: number; member: Buffer }[]>();

  const has = (key: string) =>
    [hashes, sets, strings, sortedSets].some((map) => map.has(keyPrefix + key));

  const commands = {
    // Takes an object or field/value pairs, like ioredis
    hmset: (
      key: string,
      ...args: [Record<string, Buffer>] | (string | Buffer)[]
    ) => {
      const hash = hashes.get(keyPrefix + key) ?? new Map();
      const entries =
        args.length === 1
          ? Object.entries(args[0] as Record<string, Buffer>)
          : Array.from({ length: args.length / 2 }, (_, i) => [
              args[i * 2] as string,
              args[i * 2 + 1] as Buffer,
            ]);
      entries.forEach(([field, value]) => hash.set(field, value));
      hashes.set(keyPrefix + key, hash);
    },
    hdel: (key: string, ...fields: string[]) => {
      fields.forEach((field) => hashes.get(keyPrefix + key)?.delete(field));
    },
    hset: (key: string, fields: Record<string, Buffer>) =>
      commands.hmset(key, fields),
    set: (key: string, value: Buffer) => {
      strings.set(keyPrefix + key, value);
    },
    // Expiry is not tracked
    expire: () => undefined,
    persist: () => undefined,
    sadd: (key: string, ...members: string[]) => {
      const set = sets.get(keyPrefix + key) ?? new Set();
      members.forEach((member) => set.add(member));
      sets.set(keyPrefix + key, set);
    },
    srem: (key: string, ...members: string[]) => {
      members.forEach((member) => sets.get(keyPrefix + key)?.delete(member));
    },
    zadd: (key: string, ...args: (number | string | Buffer)[]) => {
      let set = sortedSets.get(keyPrefix + key) ?? [];
      for (let i = 0; i < args.length; i += 2) {
        const member = Buffer.from(args[i + 1] as string);
        set = set.filter((entry) => !entry.member.equals(member));
        set.push({ score: Number(args[i]), member });
      }
      set.sort((a, b) => a.score - b.score);
      sortedSets.set(keyPrefix + key, set);
    },
    // Only supports -inf as the minimum
    zremrangebyscore: (key: string, _min: '-inf', max: number) => {
      const set = sortedSets.get(keyPrefix + key) ?? [];
      const left = set.filter(({ score }) => score > max);
      if (left.length > 0) {
        sortedSets.set(keyPrefix + key, left);
      } else {
        sortedSets.delete(keyPrefix + key);
      }
    },
    copy: (source: string, destination: string) => {
      hashes.set(
        keyPrefix + destination,
        new Map(hashes.get(keyPrefix + source)),
      );
    },
    del: (...keys: string[]) => {
      keys.forEach((key) =>
        [hashes, sets, strings, sortedSets].forEach((map) =>
          map.delete(keyPrefix + key),
        ),
      );
    },
    // Only deletes keys that are already expired
    expireat: (key: string, timestamp: number) => {
      if (timestamp * 1000 <= Date.now()) {
        commands.del(key);
      }
    },
  };

  const redis = {
    ...commands,
    keys: async (pattern: string) => {
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
      return [hashes, sets, strings, sortedSets]
        .flatMap((map) => [...map.keys()])
        .filter((key) => regex.test(key));
    },
    hget: async (key: string, field: string) =>
      hashes
        .get(keyPrefix + key)
        ?.get(field)
        ?.toString() ?? null,
    hmgetBuffer: async (key: string, ...fields: string[]) =>
      fields.map((field) => hashes.get(keyPrefix + key)?.get(field) ?? null),
    getBuffer: async (key: string) => strings.get(keyPrefix + key) ?? null,
    hgetallBuffer: async (key: string) =>
      Object.fromEntries(hashes.get(keyPrefix + key) ?? []),
    // -1 for existing keys because expiry is not tracked
    ttl: async (key: string) => (has(key) ? -1 : -2),
    // Only supports +inf as the maximum
    zrangebyscore: async (key: string, min: number | '-inf') =>
      (sortedSets.get(keyPrefix + key) ?? [])
        .filter(({ score }) => min === '-inf' || score >= min)
        .map(({ member }) => member.toString()),
    zrangebyscoreBuffer: async (key: string, min: number) =>
      (sortedSets.get(keyPrefix + key) ?? [])
        .filter(({ score }) => score >= min)
        .map(({ member }) => member),
    smembers: async (key: string) =>
      Array.from(sets.get(keyPrefix + key) ?? []),
    exists: async (key: string) => (has(key) ? 1 : 0),
    multi: () => {
      const queued: (() => void)[] = [];
      const transaction: Record<string, unknown> = {
        exec: async () => queued.forEach((command) => command()),
      };
      Object.entries(commands).forEach(([name, command]) => {
        transaction[name] = (...args: never[]) => {
          queued.push(() => (command as Command)(...args));
          return transaction;
        };
      });
      return transaction;
    },
  };

  return { redis, hashes, sets, strings, sortedSets };
}
