# bptf-manager

The backpack.tf manager is responsible for interacting with backpack.tf with the focus of managing listings. It is a standalone application that can be used as a replacement for directly managing listings using the backpack.tf APIs.

## Features

- Simple API for managing multiple accounts on backpack.tf
- Efficiently manage thousands of listings using [desired listings](#desired-listings)
- Ability to prioritize listings to be created before other listings
- Prioritizes updating listings over creating new listings to ensure listings are up to date
- Periodically gets listings from backpack.tf and ensures that they match the desired listings
- Handles listing errors when creating listings and retries if possible
- Repeatedly requests inventories to be refreshed until they are
- Uses the newest backpack.tf APIs

## Overview

![Parts of the bptf-manager](../../docs/diagrams/bptf-manager.svg)

An arrow means that one part uses the other, or sends something to it. The diagram is simplified.

- Desired listings: The listings that you want.
- Listing manager: Compares the desired listings with the current listings, and creates, updates and deletes listings so that they match.
- Current listings: The listings that are on backpack.tf.
- Listing limits: How many listings the account can have and how many it uses.
- Inventories: Asks backpack.tf to refresh the inventory of an account.
- Agents: Tells backpack.tf that the account is active. Listings are only created and updated for accounts with an active agent. If you unregister the agent, all listings of the account are deleted from backpack.tf.
- Notifications: Gets the backpack.tf notifications of an account.
- Tokens: The backpack.tf access token of each account.

## Desired listings

A desired listing is a listing that you want to create on backpack.tf. It can be very tedious to manage listings on backpack.tf. Instead of you manually creating and deleting listings on backpack.tf, you create and delete desired listings. The manager creates and deletes the listings on backpack.tf for you based on your desired listings.

A desired listing contains the raw listing object that will be sent to backpack.tf to create a listing. It is important to note that the manager does not validate the raw listing objects, it simply attempts to create it using the backpack.tf API and keeps track of the results; be it a new listing, or an error. Because of this, it is very easy to modify existing programs to use the manager and its APIs instead of directly using the backpack.tf APIs.

The manager never deletes desired listings unless you tell it to using the API. This means that if you create a desired listing for an item you would like to sell, then you need to tell the manager to delete the desired listing when you sell the item.

A desired listing is internally id'd using a hash of either the item object for buy listings or the item id for sell listings. The item object, or item id, is used as the id for a desired listing. This means that you don't need to keep track of new ids to manage the listings. But as a side-effect it also means that you should be consistent in using the v1 or v2 item formats when creating buy orders.

## Prerequisites

The manager needs a standalone Redis server or sentinel with `noeviction` memory policy.

## Configuration

The manager is configured using environment variables. Below is a list of the environment variables.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| DEBUG | Enable/disable debugging logging | No | `false` |
| NODE_ENV | `development`, `production` or `test`. The Docker image sets it to `production` | Yes |  |
| PORT | Port of the HTTP API. The Docker image sets it to `3000` | Yes |  |
| KEEP_ALIVE_TIMEOUT | Milliseconds that an idle HTTP connection stays open | No | 1 minute |
| REDIS_TYPE | Type of the Redis server (standalone or sentinel) | No | `standalone` |
| REDIS_HOST | Address of the Redis server | If "standalone" Redis type |  |
| REDIS_PORT | Port of the Redis server | If "standalone" Redis type |  |
| REDIS_SENTINELS | Comma-separated URLs of the sentinels, for example `redis://sentinel-1:26379,redis://sentinel-2:26379` | If "sentinel" Redis type |  |
| REDIS_SENTINEL_NAME | Name of the master group in the sentinels | If "sentinel" Redis type |  |
| REDIS_PASSWORD | Password to authenticate with the Redis server. With sentinel, it is the password of the sentinels | No |  |
| REDIS_DB | Database to use with the Redis server | No |  |
| REDIS_KEY_PREFIX | A prefix for all keys saved in Redis. The name of the application is added after it | No | `tf2-automatic` |
| AGENTS_REGISTER_INTERVAL | Milliseconds between registrations of each agent with backpack.tf. The minimum is 60000 | No | 5 minutes |

### Rate limits

The manager limits its requests to backpack.tf separately for each Steam account. It spaces the requests evenly, so 3 requests in a window of 1 minute means at least 20 seconds between requests.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| LISTINGS_BATCH_RATE_LIMIT_REQUESTS | Number of requests to create, update and delete listings in each window | No | 3 |
| LISTINGS_BATCH_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 1 minute |
| ARCHIVED_LISTINGS_BATCH_RATE_LIMIT_REQUESTS | Number of requests to delete archived listings in each window | No | 10 |
| ARCHIVED_LISTINGS_BATCH_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 1 minute |
| LISTINGS_GET_RATE_LIMIT_REQUESTS | Number of requests to get listings in each window | No | 20 |
| LISTINGS_GET_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 1 minute |
| ARCHIVED_LISTINGS_GET_RATE_LIMIT_REQUESTS | Number of requests to get archived listings in each window | No | 20 |
| ARCHIVED_LISTINGS_GET_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 1 minute |
| NOTIFICATIONS_GET_RATE_LIMIT_REQUESTS | Number of requests to get notifications in each window | No | 20 |
| NOTIFICATIONS_GET_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 1 minute |

### Locks

Locks in Redis prevent two processes from changing the same data at the same time. The default values are usually fine.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| LOCK_DURATION_MULTIPLIER | Number that all lock durations are multiplied by | No | 1 |
| LOCK_DURATION_SHORT | Milliseconds that a short lock is held before it is extended or expires | No | 2000 |
| LOCK_DURATION_MEDIUM | Milliseconds that a medium lock is held before it is extended or expires | No | 5000 |
| LOCK_DURATION_LONG | Milliseconds that a long lock is held before it is extended or expires | No | 10000 |
| LOCK_DRIFT_FACTOR | Part of the lock duration that is reserved for clock drift | No | 0.01 |
| LOCK_RETRY_COUNT | Number of times to try again when a lock is taken. Use `-1` for no limit | No | 10 |
| LOCK_RETRY_DELAY | Milliseconds between attempts to get a lock | No | 200 |
| LOCK_RETRY_JITTER | Maximum milliseconds that are randomly added to or removed from the retry delay | No | 100 |
| LOCK_AUTOMATIC_EXTENSION_THRESHOLD | Milliseconds before a lock expires that it is extended. Must be at least 100 less than the lock durations | No | 500 |

## Examples

See the [examples](./examples/) folder.
