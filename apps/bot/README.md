# bot

The bot controls a Steam account using an HTTP API. One bot can control one Steam account.

Run one bot for each Steam account, and use them together with the [bot-manager](../bot-manager). To connect a bot to the bot-manager, set `BOT_MANAGER_ENABLED` to `true` and set `BOT_MANAGER_URL`.

## Features

- Send, accept, confirm, counter and cancel offers.
- Load the inventory of any account.
- Get the TF2 backpack, and craft, use and delete items.
- Publish events, for example when an offer changes.
- And more, for example manage friends, chat messages and the Steam profile.

## API

To see the Swagger documentation of the HTTP API, run the application and open `/docs` on its port.

## Events

Events are published to RabbitMQ. See the [list of events](../../docs/events.md).

## Configuration

You configure the bot using environment variables. It uses the shared variables for [general](../../docs/configuration.md#general), [RabbitMQ](../../docs/configuration.md#rabbitmq) and [storage](../../docs/configuration.md#storage). It also has these variables:

| Environment variable | Description | Required | Default |
|---|---|---|---|
| DEBUG | `true` to also write debug messages to the log | No | `false` |
| STEAM_USERNAME | Username of the Steam account | Yes |  |
| STEAM_PASSWORD | Password of the Steam account | Yes |  |
| STEAM_SHARED_SECRET | Shared secret of the Steam account | Yes |  |
| STEAM_IDENTITY_SECRET | Identity secret of the Steam account | Yes |  |
| STEAM_API_KEY | Steam API key. The item-service uses it to get the TF2 schema. Use the key of the bot account, although the bot does not check which account the key belongs to. You can create one at https://steamcommunity.com/dev/apikey | Yes |  |
| STEAM_PROXY_URL | Proxy for all communication with Steam. Must be an `http://` URL | No |  |
| STEAM_DEFAULT_GAME | App id of the game to play if you did not set a list of games using the API | No |  |
| WEB_SESSION_REFRESH_INTERVAL | Milliseconds between checks of the Steam web session. The minimum is 60000 | No | 10 minutes |
| TF2_ENABLED | `false` to not connect to TF2 | No | `true` |
| TRADE_CANCEL_TIME | Milliseconds after which a sent offer is canceled if it is still active. If it is not set, offers are not canceled | No |  |
| TRADE_PENDING_CANCEL_TIME | Milliseconds after which a sent offer is canceled if it still needs a mobile confirmation. If it is not set, offers are not canceled | No |  |
| TRADE_POLL_INTERVAL | Milliseconds between requests to Steam for the state of recent offers. Use `-1` to disable | No | 30 seconds |
| TRADE_POLL_FULL_UPDATE_INTERVAL | Milliseconds between requests to Steam for the state of all offers | No | 2 minutes |
| TRADE_POLL_DATA_FORGET_TIME | Milliseconds before a completed offer that Steam no longer returns is removed from the poll data | No | 14 days |
| BOT_MANAGER_ENABLED | `true` to send heartbeats to the bot-manager | No | `false` |
| BOT_MANAGER_URL | URL of the bot-manager | If `BOT_MANAGER_ENABLED` is `true` |  |
| BOT_MANAGER_HEARTBEAT_INTERVAL | Milliseconds between heartbeats sent to the bot-manager. The minimum is 1000 and the maximum is 60000 | No | 20 seconds |
| RATE_LIMIT_GROUP | Name of the [rate limit group](../../docs/design.md#rate-limit-groups) of the bot. If your bots use different IP addresses, set a different name for each IP address | No | All bots without a name are in the same group |
| HOST | Host that the bot-manager uses to connect to the bot. If it is not set, the bot uses its own IP address | No |  |
| IP_ADDRESS | Deprecated, use `HOST` instead | No |  |
| CACHE_RECENT_THRESHOLD | Maximum age in milliseconds of a cached offer. If it is older, the bot gets the offer from Steam again | No | 5000 |
