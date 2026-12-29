# Design

This section goes over the design of different parts of the system.

## Queues

Many different features depend on queueing, such as sending trades or loading inventories. Queues are used to retry actions to ensure that they are successfully made. The retry options for jobs are configurable and allow you to control how frequently, and for how long, retries may happen.

The retry options are defined by `RetryOptions` in [jobs.ts](../libs/common-data/src/lib/jobs.ts). Different retry strategies can be used, and different delays and timings can be used.

- strategy: Affects how the wait time is calculated when an attempt fails.
- maxTime: The maximum time that the job is allowed to be in the queue. If a job is older than max time then it fails and is removed. The default is 2 minutes.
- delay: The delay used as part of the retry strategy. It is the minimum delay between attempts, before jitter is applied.
- maxDelay: The maximum wait time between attempts.
- jitter: The fraction, from 0 to 1, that the wait time is randomly reduced by. It spreads out retries of jobs that failed at the same time.

Different queues for different actions might work differently but the retry options always work the same way.

## Caching

Caching is used to reduce the amount of requests sent to Steam and to decrease latency. Inventories and escrow responses are cached and set to expire after some time to prevent the data from becoming outdated.

## Handling events

Because of it being possible for events to be published multiple times, it is important that consumers are idempotent in order to reliably handle events.

## Stored data is temporary

The data in Redis and in the object storage is a working copy. The applications continue to work if it is lost, but do not delete it without a reason, because they can miss changes or publish the same event again.

Your custom application must be able to recover from lost data:

- Generate prices and desired listings outside the system, and add them again if they are missing. If you set prices manually, keep your own copy.
- Add the tokens and agents of the bptf-manager again.
- Regularly compare the trades that you expect with the offers of the bot, because queued jobs and events can be lost.
- Before you queue a trade again, make sure that the offer was not already accepted. The bot-manager only finds identical offers that are still active.

Bots and inventories are loaded again automatically or when they are needed. If the TF2 schema is missing, force an update using the API of the item service. If poll data is lost, the bot can publish offers again that it already published. This is one more reason why consumers must be idempotent.

Redis must use the `noeviction` memory policy. With other policies, Redis deletes single keys when its memory is full. The applications do not expect this, and it can break the job queues.

## Ensuring offer state changes are published

It is very important that the system detects changes made to offers. This is used by consumers to, for example, know when a new offer is received, or an offer is accepted. The bot does not use transactional outbox like the bot-manager does, but it ensures the offers are published in a different way.

Offers are regularly fetched from Steam on a fixed interval, but they are also fetched when different actions are made, such as when an offer confirmation is accepted, or when the Steam client receives a notification about a new trade offer. When offers are fetched, they are added to an internal queue to ensure that their current state is published, and if a confirmation is pending then it is also published. Previously seen offers are also regularly added to the queue to ensure that their current state has been published.

Like for transactional outbox, changes are ensured to be published, but they may be published more than once.

## Heartbeats and liveliness

Bots send heartbeats to the bot-manager at fixed intervals. Heartbeats are used to keep track of active bots and to detect the ones that no longer send heartbeats. When a heartbeat is made, a job is added to an internal queue that will run after a bot should have made a new heartbeat. When the job runs, it will check if the bot has made a new heartbeat. If it has not made a new heartbeat, then the bot is marked as stopped and a `bots.stopped` event is published. The bot stays in the bots list with `running` set to `false` until it sends a new heartbeat or is deleted using the API.

## Continue reading

Continue reading about the features of the system [here](features.md).
