# Design

This page describes the main design patterns of the system. Some of them affect how you write your own application.

## Events

The applications publish an event when something changes. Events are delivered at least once, so your application must be idempotent. For example, if you receive the same accepted offer twice, only handle it once.

## Asynchronous jobs

Loading an inventory or sending a trade can take some time. When you add a job, you get a response before the job is done. The result is published as an event. See [inventories and trades](features.md) for examples.

## Queues

Jobs are saved in a queue. If a job fails, the system tries again.

When you add a job, you can set these retry options. All times are in milliseconds. The options are defined by `RetryOptions` in [jobs.ts](../libs/common-data/src/lib/jobs.ts).

- strategy: How the wait time between attempts is calculated. With `exponential`, which is the default, the wait time doubles after each attempt. With `linear`, it grows by the same amount. With `fixed`, it stays the same.
- maxTime: The maximum age of the job. If the job is older, it fails and is not tried again. The default is 10 minutes for inventory jobs in the bot-manager, 11.5 minutes for inventory jobs in the item-service, and 2 minutes for all other jobs.
- delay: The wait time after the first attempt, before jitter is applied. The strategy uses it to calculate the later wait times.
- maxDelay: The maximum wait time between attempts.
- jitter: The fraction, from 0 to 1, that the wait time is randomly reduced by. It spreads out retries of jobs that failed at the same time.

## Rate limits

Steam can limit requests by IP address, so bots that share an IP address can also share a rate limit. The bot-manager puts bots in rate limit groups. If a bot is rate limited, the bot-manager does not use any bot in its group for the same kind of job until the rate limit ends. For example, if a bot is rate limited when it loads an inventory, the group can still get escrow durations.

By default, the group waits 1 minute after the first rate limit on inventories, and up to 5 minutes if it is rate limited again before a bot in the group succeeds. For escrow, it waits 30 seconds, and up to 60 seconds. By default, jobs wait up to 20% longer than the group, so that they do not all run at the same time. You can change this in the [configuration](../apps/bot-manager/README.md#configuration) of the bot-manager. If a bot asks for a longer wait with the `Retry-After` header, only that bot waits longer.

If the job allows it, the bot-manager uses a bot from another group. Otherwise, the job waits until the rate limit ends. Waiting does not count as an attempt, but the job still fails if it becomes older than `maxTime`.

If a job does not ask for a specific bot, the groups take turns, and then the bots in the group take turns. This spreads the requests over the IP addresses, even if one group has more bots than another. If the job is tried again, groups and bots with fewer attempts for that job go first.

### Rate limit groups

By default, all bots are in the same group, because they usually run on the same machine. If your bots use different IP addresses, for example because of a proxy, set `RATE_LIMIT_GROUP` on the bots. Use the same name for all bots that share an IP address, and a different name for each IP address. Otherwise, bots that are not rate limited also have to wait.

The group does not change when the IP address of a bot changes, for example when a container restarts. If your bots no longer share an IP address, change the variable.

## Idempotency

If you do not know whether a request to a bot succeeded, use an idempotency key to safely send it again. See [send a request again safely](features.md#send-a-request-again-safely).

The bot-manager does not send the same offer again while it is still active. If the offer was already accepted, the bot-manager sends a new one, so make sure that it was not accepted before you queue the trade again.

## Transactional outbox

The bot-manager and the item-service use a transactional outbox to publish events about bots, inventories and prices. If RabbitMQ is not available, the events are published later.

The bot does not use an outbox. It regularly gets its offers from Steam, compares them with the last state that it published, and publishes the changes. If it can't publish a change, it tries again later.

## Locks

The bot-manager, item-service and bptf-manager use locks in Redis, so that two processes do not change the same data at the same time. For example, a bot can't be updated and deleted at the same time. If you add code that reads data from Redis and then changes it, use a lock from the [locking](../libs/locking) library.

## Caching

Steam limits how many requests you can send, so the applications cache the data that they get from it:

- The bot-manager caches inventories for 10 minutes by default. You can set a different time (`ttl`) when you load an inventory, or skip the cache when you fetch one. The cached inventory is updated when items are traded. See [how cached inventories are updated](features.md#how-cached-inventories-are-updated).
- The bot-manager caches escrow durations (how many days Steam holds a trade) for 2 minutes by default.
- The item-service saves parsed inventories, and updates them when the bot-manager publishes that an inventory was loaded or changed. It then uses the TF2 backpack for bots and the cache of the bot-manager for other accounts, so it usually does not load the inventory from Steam again.

## Heartbeats

Each bot regularly sends a heartbeat to the bot-manager, with its address and its Steam account. The bot-manager uses the heartbeats to know which bots it can send requests to.

If the heartbeats stop, the bot-manager marks the bot as stopped and publishes `bots.stopped`. Jobs for that bot wait until it sends a heartbeat again, or until they are too old.
