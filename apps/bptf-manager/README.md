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

The manager is configured using environment variables. Below is a list of the environment variables. The Docker image sets `NODE_ENV` to `production` and `PORT` to `3000`.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| NODE_ENV | Environment that the application runs in (development, production or test) | Yes |  |
| PORT | Port of the HTTP API | Yes |  |
| KEEP_ALIVE_TIMEOUT | Milliseconds an idle HTTP connection is kept open | No | 60000 |
| DEBUG | Enable/disable debugging logging | No | `false` |
| REDIS_TYPE | Type of Redis setup (standalone or sentinel) | No | `standalone` |
| REDIS_HOST | Address of the Redis server | If "standalone" Redis type |  |
| REDIS_PORT | Port of the Redis server | If "standalone" Redis type |  |
| REDIS_SENTINELS | Comma-separated list of sentinel URLs, for example `redis://sentinel1:26379,redis://sentinel2:26379` | If "sentinel" Redis type |  |
| REDIS_SENTINEL_NAME | Name of the group of Redis servers that the sentinels monitor | If "sentinel" Redis type |  |
| REDIS_PASSWORD | Password to authenticate with the Redis server, or with the sentinels if "sentinel" Redis type | No |  |
| REDIS_DB | Database to use with the Redis server | No |  |
| REDIS_KEY_PREFIX | A prefix for all keys saved in Redis. The name of the application is added after it | No | `tf2-automatic` |
| LOCK_DURATION_MULTIPLIER | Number that all lock durations are multiplied by | No | 1 |
| LOCK_DURATION_SHORT | Milliseconds a short lock is held before it expires or is extended | No | 2000 |
| LOCK_DURATION_MEDIUM | Milliseconds a medium lock is held before it expires or is extended | No | 5000 |
| LOCK_DURATION_LONG | Milliseconds a long lock is held before it expires or is extended | No | 10000 |
| LOCK_DRIFT_FACTOR | Fraction of the lock duration that is subtracted to allow for clock drift | No | 0.01 |
| LOCK_RETRY_COUNT | Number of times to retry getting a lock | No | 10 |
| LOCK_RETRY_DELAY | Milliseconds between attempts to get a lock | No | 200 |
| LOCK_RETRY_JITTER | Maximum milliseconds randomly added to or subtracted from the retry delay | No | 100 |
| LOCK_AUTOMATIC_EXTENSION_THRESHOLD | Milliseconds left of a lock when it is extended automatically | No | 500 |
| AGENTS_REGISTER_INTERVAL | Milliseconds between registrations of an active user agent on backpack.tf. The minimum is 60000 | No | 5 minutes |
| LISTINGS_BATCH_RATE_LIMIT_REQUESTS | Number of requests to create, update and delete active listings in batches that are allowed in the window | No | 3 |
| LISTINGS_BATCH_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 60000 |
| ARCHIVED_LISTINGS_BATCH_RATE_LIMIT_REQUESTS | Number of requests to delete archived listings in batches that are allowed in the window | No | 10 |
| ARCHIVED_LISTINGS_BATCH_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 60000 |
| LISTINGS_GET_RATE_LIMIT_REQUESTS | Number of requests to get active listings that are allowed in the window | No | 20 |
| LISTINGS_GET_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 60000 |
| ARCHIVED_LISTINGS_GET_RATE_LIMIT_REQUESTS | Number of requests to get archived listings that are allowed in the window | No | 20 |
| ARCHIVED_LISTINGS_GET_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 60000 |
| NOTIFICATIONS_GET_RATE_LIMIT_REQUESTS | Number of requests to get notifications that are allowed in the window | No | 20 |
| NOTIFICATIONS_GET_RATE_LIMIT_WINDOW | Length of the window in milliseconds | No | 60000 |

## Examples

See the [examples](./examples/) folder.
