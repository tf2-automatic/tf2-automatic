# Design

This page explains how the system handles retries, caching, events and lost data.

## Queues

The system uses queues of jobs for actions that can fail, for example to send a trade or load an inventory. If a job fails, the system tries again.

When you add a job, you can set these retry options. All times are in milliseconds. The options are defined by `RetryOptions` in [jobs.ts](../libs/common-data/src/lib/jobs.ts).

- strategy: How the wait time between attempts is calculated. With `exponential`, which is the default, the wait time doubles after each attempt. With `linear`, it grows by the same amount. With `fixed`, it stays the same.
- maxTime: The maximum age of the job. If the job is older, it fails and is not tried again. The default is 2 minutes.
- delay: The wait time after the first attempt, before jitter is applied. The strategy uses it to calculate the later wait times.
- maxDelay: The maximum wait time between attempts.
- jitter: The fraction, from 0 to 1, that the wait time is randomly reduced by. It spreads out retries of jobs that failed at the same time.

## Caching

The bot-manager caches inventories and escrow durations (how many days Steam holds a trade). This makes responses faster and sends fewer requests to Steam. The cached data expires after some time, so that it does not get too old.

## Handling events

The same event can be published more than once. Your application must handle this correctly. For example, if you receive the same accepted offer twice, only handle it once.

## Stored data is temporary

The data in Redis and in the object storage is a working copy. The applications continue to work if it is lost, but do not delete it without a reason, because they can miss changes or publish the same event again.

Your custom application must be able to recover from lost data:

- Generate prices and desired listings outside the system, and add them again if they are missing. If you set prices manually, keep your own copy.
- Add the tokens and agents of the bptf-manager again.
- Regularly compare the trades that you expect with the offers of the bot, because queued jobs and events can be lost.
- Before you queue a trade again, make sure that the offer was not already accepted. The bot-manager only finds identical offers that are still active.

Bots and inventories are loaded again automatically or when they are needed. If the TF2 schema is missing, force an update using the API of the item service. If poll data is lost, the bot can publish offers again that it already published. This is one more reason why your application must handle the same event more than once.

Redis must use the `noeviction` memory policy. With other policies, Redis deletes single keys when its memory is full. The applications do not expect this, and it can break the job queues.

## How changes to offers are published

Your application needs to know when an offer is received, accepted or changed in another way, so the bot must not miss a change.

The bot gets its offers from Steam at a fixed interval. It also gets them when something happens, for example when it accepts a confirmation or when Steam notifies it about a new offer. For each offer, the bot compares the current state with the last state that it published. If they are different, it publishes an event. If publishing fails, the bot tries again later.

Because of this, a change is always published, but it can be published more than once.

The bot-manager and the item-service work differently. When they change data in Redis, for example a cached inventory or a price, they save the event in Redis together with the change, and then publish it from there. This is called a transactional outbox.

## Heartbeats

If heartbeats are enabled, a bot sends them to the bot-manager at a fixed interval. If a bot stops sending heartbeats, the bot-manager marks it as stopped and publishes `bots.stopped`. The bot stays in the list of bots with `running` set to `false` until it sends a new heartbeat or you delete it using the API.

## Continue reading

Continue with the [features](features.md).
