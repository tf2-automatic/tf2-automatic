# Events

The bot, bot-manager and item-service publish events. All events are JSON and have the same structure:

- `type` - The type of the event (same as the routing key)
- `data` - An object containing data depending on the event type
- `metadata` - An object containing metadata
  - `id` - A UUID generated for each published event
  - `steamid64` - SteamID64 of the account that the event is about. For inventory events, this is the owner of the inventory. For other events, this is the bot. May be null.
  - `time` - The time that the event was made, as a Unix timestamp in seconds
  - `userAgent` - User agent of the request that triggered the event. May be undefined.

If you run more than one bot, use `steamid64` in `metadata` to know which bot an event is about.

Each application publishes its events to its own topic exchange in RabbitMQ:

- `bot` - `tf2-automatic.bot`
- `bot-manager` - `tf2-automatic.bot-manager`
- `item-service` - `tf2-automatic.item-service`

Some event types, such as `inventories.loaded`, are published by more than one application. Use the exchange to know which application published the event.

## Steam

Use these events to know when the bot connects to Steam or loses the connection.

### steam.connected (bot)

Event made when the bot connects to Steam.

`STEAM_CONNECTED_EVENT`

- `type` - `steam.connected`
- `data` - Empty object

### steam.disconnected (bot)

Event made when the bot unexpectedly disconnects from Steam.

`STEAM_DISCONNECTED_EVENT`

- `type` - `steam.disconnected`
- `data`
  - `eresult`
  - `msg` - May be undefined

### steam.limitations (bot)

Event made when Steam sends the limitations of the account.

`STEAM_LIMITATIONS_EVENT`

- `type` - `steam.limitations`
- `data`
  - `limited`
  - `communityBanned`
  - `locked`
  - `canInviteFriends`

## Bot

Use these events to know the state of a bot.

### bot.ready (bot)

Event made when the bot has logged in to Steam and is ready. The HTTP API starts right after this event.

`BOT_READY_EVENT`

- `type` - `bot.ready`
- `data` - Empty object

### bots.heartbeat (bot-manager)

Event made when the bot-manager receives a heartbeat from a bot.

`BOT_HEARTBEAT_EVENT`

- `type` - `bots.heartbeat`
- `data`
  - `steamid64`
  - `host`
  - `port`
  - `interval`
  - `version` - May be null
  - `rateLimitGroup` - May be null
  - `running`
  - `lastSeen`

### bots.stopped (bot-manager)

Event made when a bot stops, or when it no longer sends heartbeats.

`BOT_STOPPED_EVENT`

- `type` - `bots.stopped`
- `data`
  - `steamid64`
  - `host`
  - `port`
  - `interval`
  - `version` - May be null
  - `rateLimitGroup` - May be null
  - `running`
  - `lastSeen`

### bots.deleted (bot-manager)

Event made when a bot is removed from the list of bots.

`BOT_DELETED_EVENT`

- `type` - `bots.deleted`
- `data`
  - `steamid64`
  - `host`
  - `port`
  - `interval`
  - `version` - May be null
  - `rateLimitGroup` - May be null
  - `running`
  - `lastSeen`

## Friends

Use these events to know when a friend relationship changes and when friends send messages.

### friends.relationship (bot)

Event made when the relationship with another account changes, for example when the bot receives a friend request.

`FRIEND_RELATIONSHIP_EVENT`

- `type` - `friends.relationship`
- `data`
  - `steamid64`
  - `relationship`
  - `oldRelationship`

### friends.message (bot)

Event made when a message from a friend is received.

`FRIEND_MESSAGE_EVENT`

- `type` - `friends.message`
- `data`
  - `steamid64`
  - `timestamp`
  - `ordinal`
  - `message`

### friends.typing (bot)

Event made when a friend is typing a message.

`FRIEND_TYPING_EVENT`

- `type` - `friends.typing`
- `data`
  - `steamid64`
  - `timestamp`
  - `ordinal`

## Notifications

### notifications.received (bot)

Event made when the bot receives Steam notifications.

`NOTIFICATIONS_RECEIVED_EVENT`

- `type` - `notifications.received`
- `data`
  - `notifications` - List of `SteamNotification` objects, see the type in the data library

## Inventories

Use these events to know the result of jobs that load inventories, and when a cached inventory changes.

### inventories.loaded (bot-manager)

Event made when the bot-manager has loaded an inventory and saved it to the cache.

`INVENTORY_LOADED_EVENT`

- `type` - `inventories.loaded`
- `data`
  - `steamid64`
  - `appid`
  - `contextid`
  - `timestamp`
  - `itemCount`

### inventories.failed (bot-manager)

Event made when a job to load an inventory fails and will be tried again.

`INVENTORY_FAILED_EVENT`

- `type` - `inventories.failed`
- `data`
  - `job` - The options of the job that failed
  - `error` - Error message
  - `response` - Response body associated with the error. May be null.

### inventories.error (bot-manager)

Event made when a job to load an inventory fails and will not be tried again.

`INVENTORY_ERROR_EVENT`

- `type` - `inventories.error`
- `data`
  - `job` - The options of the job that failed
  - `error` - Error message
  - `response` - Response body associated with the error. May be null.

### inventories.changed (bot-manager)

Event made when items are added to or removed from a cached inventory. If an error was cached instead of an inventory, it is removed from the cache when items from a newer trade are added, so that the next request loads the inventory.

`INVENTORY_CHANGED_EVENT`

- `type` - `inventories.changed`
- `data`
  - `steamid64`
  - `appid`
  - `contextid`
  - `gained` - List of items added to the inventory
  - `lost` - List of items removed from the inventory
  - `reason` - `TRADE`, `EXCHANGE_DETAILS` or `TF2`

### inventories.loaded (item-service)

Event made when the item-service has parsed an inventory and saved it to the cache.

`INVENTORY_LOADED_EVENT`

- `type` - `inventories.loaded`
- `data`
  - `steamid64`
  - `timestamp`
  - `itemCount`

### inventories.failed (item-service)

Event made when an inventory job in the item-service fails and will be tried again.

`INVENTORY_FAILED_EVENT`

- `type` - `inventories.failed`
- `data`
  - `job` - The options of the job that failed
  - `error` - Error message
  - `response` - Response associated with the error. May be null.

### inventories.error (item-service)

Event made when an inventory job in the item-service fails and will not be tried again.

`INVENTORY_ERROR_EVENT`

- `type` - `inventories.error`
- `data`
  - `job` - The options of the job that failed
  - `error` - Error message
  - `response` - Response associated with the error. May be null.

## Trades

Use these events to know when offers are made and changed, and to know the result of trade offer jobs.

A trade offer has the following structure:

- `id`
- `partner`
- `message`
- `state`
- `itemsToGive`
- `itemsToReceive`
- `isGlitched`
- `isOurOffer`
- `createdAt`
- `updatedAt`
- `expiresAt`
- `tradeID`
- `fromRealTimeTrade`
- `confirmationMethod`
- `escrowEndsAt`

The trade offer structure is nearly identical to trade offers from [node-steam-tradeoffer-manager](https://github.com/DoctorMcKay/node-steam-tradeoffer-manager/wiki/TradeOffer).

### trades.received (bot)

Event made when the bot receives a new trade offer. If the offer is no longer active when the bot first sees it, `trades.changed` is published instead.

`TRADE_RECEIVED_EVENT`

- `type` - `trades.received`
- `data`
  - `offer` - The trade offer

### trades.sent (bot)

Event made when the bot sends a trade offer. The items in this event can be without details such as the name, so use their `assetid`, `appid` and `contextid`.

`TRADE_SENT_EVENT`

- `type` - `trades.sent`
- `data`
  - `offer` - The trade offer

### trades.changed (bot)

Event made when a trade offer changes state, or when you refresh it.

`TRADE_CHANGED_EVENT`

- `type` - `trades.changed`
- `data`
  - `offer` - The trade offer
  - `oldState` - The old state of the trade offer. May be null. If you refresh an offer that did not change, it is the same as the current state.

### trades.confirmation_needed (bot)

Event made when a trade offer needs to be confirmed.

`TRADE_CONFIRMATION_NEEDED_EVENT`

- `type` - `trades.confirmation_needed`
- `data`
  - `offer` - The trade offer

### trades.polled (bot)

Event made when the bot has fetched its trade offers from Steam.

`TRADES_POLLED_EVENT`

- `type` - `trades.polled`
- `data`
  - `full` - `true` if all trade offers were fetched, `false` if only recent offers were fetched

### trades.exchange_details (bot-manager)

Event made when the bot-manager receives the exchange details of a trade. The details contain the items that were moved in the trade. The bot-manager uses them to update cached inventories.

`EXCHANGE_DETAILS_EVENT`

- `type` - `trades.exchange_details`
- `data`
  - `offer` - The trade offer
  - `details`
    - `status`
    - `tradeInitTime`
    - `receivedItems`
    - `sentItems`

### trades.completed (bot-manager)

Event made when a trade offer job succeeds.

`TRADE_COMPLETED_EVENT`

- `type` - `trades.completed`
- `data`
  - `job` - The job that succeeded
  - `response` - The trade offer returned by the bot

### trades.failed (bot-manager)

Event made when a trade offer job fails and will be tried again.

`TRADE_FAILED_EVENT`

- `type` - `trades.failed`
- `data`
  - `job` - The job that failed
  - `error` - Error message
  - `response` - Response body associated with the error. May be null.

### trades.error (bot-manager)

Event made when a trade offer job fails and will not be tried again.

`TRADE_ERROR_EVENT`

- `type` - `trades.error`
- `data`
  - `job` - The job that failed
  - `error` - Error message
  - `response` - Response body associated with the error. May be null.

## TF2

Use these events to know when items are added to or removed from the TF2 backpack of the bot, and when TF2 has a new schema.

### tf2.gained (bot)

Event made when an item is added to the backpack.

`TF2_GAINED_EVENT`

- `type` - `tf2.gained`
- `data` - a `TF2Item` object, see the type in the data library

### tf2.lost (bot)

Event made when an item is removed from the backpack.

`TF2_LOST_EVENT`

- `type` - `tf2.lost`
- `data` - a `TF2Item` object, see the type in the data library

### tf2.schema (bot)

Event made when TF2 tells the bot which schema version it uses.

`TF2_SCHEMA_EVENT`

- `type` - `tf2.schema`
- `data`
  - `version` - The version of the current schema
  - `itemsGameUrl` - The URL to the items game file of the schema

## Prices

### prices.created (item-service)

Event made when a price is saved.

`PRICE_CREATED_EVENT`

- `type` - `prices.created`
- `data` - a `Price` object, see the type in the data library

### prices.deleted (item-service)

Event made when a price is deleted.

`PRICE_DELETED_EVENT`

- `type` - `prices.deleted`
- `data` - a `Price` object, see the type in the data library

## Schema

### schema.updated (item-service)

Event made when the item-service has updated its TF2 schema.

`SCHEMA_EVENT`

- `type` - `schema.updated`
- `data`
  - `version` - The URL to the items game file
  - `time` - The time that the item-service started to fetch the schema
  - `consistent` - `true` if the schema version did not change while the schema was fetched
