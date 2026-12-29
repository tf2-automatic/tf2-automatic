# bot

The bot allows a Steam account to be controlled using a HTTP API. One bot can control one Steam account.

The system is made for many bots. To use more than one Steam account, run one bot for each account, and use the [bot-manager](../bot-manager) to keep track of them.

## Overview

![Parts of the bot](../../docs/diagrams/bot.svg)

An arrow means that one part uses the other, or sends something to it. The diagram is simplified.

- Steam client: Logs in to Steam and stays connected. The other parts use this connection. In the code, this is `BotService`.
- Trades: Sends, accepts, confirms, counters and cancels offers, and publishes events when offers change.
- Inventories: Loads the inventory of any account.
- Escrow: Gets how many days Steam holds a trade with an account.
- Friends: Manages friends and chat messages.
- TF2: Connects to TF2 to get the backpack, and to craft, use, delete and sort items.
- Profile: Changes the profile, the trade offer URL, the games that are played and the online status.
- Notifications: Publishes Steam notifications as events and marks them as read.
- Heartbeats: Tells the bot-manager that the bot is running, if this is enabled.

## Events

Events are published to RabbitMQ. See the [list of events](../../docs/events.md).

## Configuration

The bot is configured using environment variables. Below is a list of the environment variables.

| Environment variable | Description | Required | Default |
|---|---|---|---|
| NODE_ENV | `development`, `production` or `test`. The Docker image sets it to `production` | Yes |  |
| PORT | Port of the HTTP API. The Docker image sets it to `3000` | Yes |  |
| KEEP_ALIVE_TIMEOUT | Milliseconds an idle HTTP connection is kept open. Use `0` to never close it | No | 0 |
| DEBUG | Enable/disable debugging logging | No | `false` |
| STEAM_USERNAME | Username of the Steam account | Yes |  |
| STEAM_PASSWORD | Password of the Steam account | Yes |  |
| STEAM_SHARED_SECRET | Shared secret of the Steam account | Yes |  |
| STEAM_IDENTITY_SECRET | Identity secret of the Steam account | Yes |  |
| STEAM_API_KEY | Manually set the Steam API key of the account. See issue [#346](https://github.com/tf2-automatic/tf2-automatic/issues/345) | No |  |
| STEAM_PROXY_URL | Proxy used for all communications with Steam | No |  |
| STEAM_DEFAULT_GAME | The game to play when no list of games to has been set | No |  |
| WEB_SESSION_REFRESH_INTERVAL | Milliseconds between checks of the Steam web session. The minimum is 60000 | No | 10 minutes |
| TF2_ENABLED | Enable/disable TF2 module | No | `true` |
| TRADE_CANCEL_TIME | Milliseconds a sent offer may be active for before it is canceled. Disabled if no value | No |  |
| TRADE_PENDING_CANCEL_TIME | Milliseconds a sent offer may be pending for before it is canceled. Disabled if no value | No |  |
| TRADE_POLL_INTERVAL | Milliseconds between getting the current state of recent trades. Use `-1` to disable | No | 30 seconds |
| TRADE_POLL_FULL_UPDATE_INTERVAL | Milliseconds between getting the current state of all trades. Disabled if no value | No | 2 minutes |
| TRADE_POLL_DATA_FORGET_TIME | Milliseconds a trade has not seen during a full poll before removing it from the polldata | No | 14 days |
| EVENTS_TYPE | How events should be published, can only be "rabbitmq" right now | No | `rabbitmq` |
| RABBITMQ_HOST | Address of the RabbitMQ server | Yes |  |
| RABBITMQ_PORT | Port of the RabbitMQ server | Yes |  |
| RABBITMQ_USERNAME | Username to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_PASSWORD | Password to authenticate with the RabbitMQ server | Yes |  |
| RABBITMQ_VHOST | Virtual host to use with the Rabbitmq server | Yes |  |
| STORAGE_TYPE | Type of storage the bot will use (local or s3) | Yes |  |
| STORAGE_LOCAL_PATH | Path to storage directory | If "local" storage type |  |
| STORAGE_S3_ENDPOINT | Endpoint of the S3 service | If "s3" storage type |  |
| STORAGE_S3_PORT | Port of the S3 service | If "s3" storage type |  |
| STORAGE_S3_USE_SSL | If the connection to the S3 service should use SSL | If "s3" storage type |  |
| STORAGE_S3_PATH | Path to storage directory inside S3 bucket | If "s3" storage type |  |
| STORAGE_S3_BUCKET | Name of the S3 bucket | If "s3" storage type |  |
| STORAGE_S3_ACCESS_KEY_ID | Access key used to authenticate with S3 service | If "s3" storage type |  |
| STORAGE_S3_SECRET_ACCESS_KEY | Secret key used to authenticate with S3 service | If "s3" storage type |  |
| STORAGE_READ_CONCURRENCY | Maximum number of files read at the same time | No | 64 |
| STORAGE_WRITE_CONCURRENCY | Maximum number of files written at the same time | No | 64 |
| BOT_MANAGER_ENABLED | If the bot should register itself with a bot-manager | No | `false` |
| BOT_MANAGER_URL | URL of the bot-manager | If `BOT_MANAGER_ENABLED` is `true` |  |
| BOT_MANAGER_HEARTBEAT_INTERVAL | Milliseconds between heartbeats sent to the bot-manager | No | 20 seconds |
| HOST | Manually set host of the bot in bot-manager heartbeats | No |  |
| IP_ADDRESS | Deprecated, use `HOST` instead | No |  |
| CACHE_RECENT_THRESHOLD | Maximum age in milliseconds of a cached resource for it to be used without refetching | No | 5000 |