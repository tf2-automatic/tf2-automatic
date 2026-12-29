# Design

This page describes the main design patterns of the system. Some of them affect how you write your own application.

## Events

The applications publish an event when something changes, so your application does not need to ask for changes regularly. The same event can be published more than once, so your application must handle this correctly. For example, if you receive the same accepted offer twice, only handle it once.

## Asynchronous jobs

Loading an inventory or sending a trade can take some time. When you add a job, you get a response before the job is done. The result is published as an event. See [inventories and trades](features.md) for examples.

## Queues

Jobs are saved in a queue. If a job fails, the system tries again.

When you add a job, you can set these retry options. All times are in milliseconds. The options are defined by `RetryOptions` in [jobs.ts](../libs/common-data/src/lib/jobs.ts).

- strategy: How the wait time between attempts is calculated. With `exponential`, which is the default, the wait time doubles after each attempt. With `linear`, it grows by the same amount. With `fixed`, it stays the same.
- maxTime: The maximum age of the job. If the job is older, it fails and is not tried again. The default is 2 minutes.
- delay: The wait time after the first attempt, before jitter is applied. The strategy uses it to calculate the later wait times.
- maxDelay: The maximum wait time between attempts.
- jitter: The fraction, from 0 to 1, that the wait time is randomly reduced by. It spreads out retries of jobs that failed at the same time.

## Idempotency

If you do not know whether a request to a bot succeeded, use an idempotency key to safely send it again. See [send a request again safely](features.md#send-a-request-again-safely).

The bot-manager does not send the same offer again while it is still active. If the offer was already accepted, the bot-manager sends a new one, so make sure that it was not accepted before you queue the trade again.

## Transactional outbox

The bot-manager and the item-service use a transactional outbox to publish events about bots, inventories and prices.

The bot does not use an outbox. It regularly gets its offers from Steam, compares them with the last state that it published, and publishes the changes.

## Locks

The bot-manager, item-service and bptf-manager use locks in Redis, so that two processes do not change the same data at the same time.

## Caching

The bot-manager caches inventories and escrow durations (how many days Steam holds a trade), to send fewer requests to Steam. The cached data expires after some time.

## Heartbeats

Each bot regularly sends a heartbeat to the bot-manager. If the heartbeats stop, the bot-manager marks the bot as stopped and publishes `bots.stopped`.
