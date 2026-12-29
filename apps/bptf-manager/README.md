# bptf-manager

The bptf-manager manages listings on backpack.tf. Use it instead of managing listings directly with the backpack.tf APIs.

It works by itself, so you do not need the other TF2 Automatic applications. You can use it with any trading bot that can send HTTP requests.

## Features

- Manage multiple backpack.tf accounts using one API.
- Manage thousands of listings using [desired listings](#desired-listings).
- Set a priority to choose which listings are created first.
- Update existing listings before new listings are created, so that they stay up to date.
- Regularly get the listings from backpack.tf and make sure that they match the desired listings.
- Try again when a listing can't be created, if the error allows it.
- Ask backpack.tf to refresh an inventory, and ask again until it is refreshed.

## Add an account

Do this for each backpack.tf account before you add desired listings:

1. Save the backpack.tf access token of the account using `POST /tokens`.
2. Register an agent for the account using `POST /agents/<steamid64>/register`. The agent tells backpack.tf that the trading bot is online.

If the account has no agent, the manager saves the desired listings but does not create them on backpack.tf. If you unregister the agent, the manager deletes all listings of the account from backpack.tf.

## Desired listings

A desired listing is a listing that you want to have on backpack.tf. You add and delete desired listings, and the manager creates and deletes the listings on backpack.tf to match.

A desired listing contains the listing object that the manager sends to backpack.tf. The manager only does basic validation of this object, for example that the currencies are valid. It then tries to create the listing, and saves the result, which is a new listing or an error. The object has the same format as in the backpack.tf API, so it is easy to change an existing program to use the manager.

The manager never deletes desired listings unless you tell it to using the API. For example, if you add a desired listing for an item that you want to sell, you must delete the desired listing when the item is sold.

You do not need to keep track of new ids. A buy listing is identified by its item object, and a sell listing is identified by its item id. Because of this, always use the same item format (v1 or v2) for buy listings. If you use both formats for the same item, the manager handles them as two different listings.

## API

To see the Swagger documentation of the HTTP API, run the application and open `/docs` on its port.

## Prerequisites

The bptf-manager needs a Redis server. It can be standalone or use sentinel, and must use the `noeviction` memory policy.

## Configuration

You configure the bptf-manager using environment variables. It uses the shared variables for [general](../../docs/configuration.md#general), [Redis](../../docs/configuration.md#redis) and [locks](../../docs/configuration.md#locks). It also has these variables:

| Environment variable | Description | Required | Default |
|---|---|---|---|
| DEBUG | `true` to also write debug messages to the log | No | `false` |
| AGENTS_REGISTER_INTERVAL | Milliseconds between registrations of each agent with backpack.tf. The minimum is 60000 | No | 5 minutes |

### Rate limits

The manager limits its listing and notification requests to backpack.tf separately for each Steam account. A window is a period of time. The manager spaces the requests evenly, so 3 requests in a window of 1 minute means at least 20 seconds between requests.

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

## Examples

See the [examples](./examples/) folder.
