# Design

This page explains how the system works in more detail. It starts with what your own application must handle.

## Handling events

The same event can be published more than once. Your application must handle this correctly. For example, if you receive the same accepted offer twice, only handle it once.

## Queues

The system uses queues of jobs for actions that can fail, for example to send a trade or load an inventory. If a job fails, the system tries again.

Before you queue a trade again yourself, make sure that the offer was not already accepted. The bot-manager only finds identical offers that are still active.

When you add a job, you can set these retry options. All times are in milliseconds. The options are defined by `RetryOptions` in [jobs.ts](../libs/common-data/src/lib/jobs.ts).

- strategy: How the wait time between attempts is calculated. With `exponential`, which is the default, the wait time doubles after each attempt. With `linear`, it grows by the same amount. With `fixed`, it stays the same.
- maxTime: The maximum age of the job. If the job is older, it fails and is not tried again. The default is 2 minutes.
- delay: The wait time after the first attempt, before jitter is applied. The strategy uses it to calculate the later wait times.
- maxDelay: The maximum wait time between attempts.
- jitter: The fraction, from 0 to 1, that the wait time is randomly reduced by. It spreads out retries of jobs that failed at the same time.

## Heartbeats

Each bot sends heartbeats to the bot-manager at a fixed interval. If a bot stops sending heartbeats, the bot-manager marks it as stopped and publishes `bots.stopped`. The bot stays in the list of bots with `running` set to `false` until it sends a new heartbeat or you delete it using the API.

## Caching

The bot-manager caches inventories and escrow durations (how many days Steam holds a trade). This makes responses faster and sends fewer requests to Steam. The cached data expires after some time.

## How changes to offers are published

Your application needs to know when an offer is received, accepted or changed in another way, so the bot must not miss a change.

The bot gets its offers from Steam at a fixed interval. It also gets them when something happens, for example when it accepts a confirmation or when Steam notifies it about a new offer. For each offer, the bot compares the current state with the last state that it published. If they are different, it publishes an event. If publishing fails, the bot tries again later.

Because of this, the same change can be published more than once.

The bot-manager and the item-service work differently. When they change a bot, a cached inventory or a price in Redis, they save the event together with the change, and then publish it from there. This is called a transactional outbox.
