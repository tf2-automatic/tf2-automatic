# Inventories and trades

This page explains how to load inventories, how to manage trades, and how to safely send a request again. For all requests that you can make, see the [API documentation](usage.md#apis).

## Inventories

Use the bot-manager to load inventories as Steam returns them. If you want TF2 items that are already parsed, use the item-service instead. It loads the inventories using the bot-manager.

The bot-manager chooses a bot to load the inventory from Steam, tries again if the request fails, and caches the result. Steam returns an inventory in pages of up to 1000 items. The bot-manager loads one page at a time, so other inventories can load between the pages of a large one. By default, an inventory stays in the cache for 10 minutes.

If the inventory is private, the bot-manager tries again using a running bot that is a friend of the user, because the inventory may be visible to friends only. If you choose the bot yourself, the bot-manager only uses that bot.

There are two ways to get an inventory from the bot-manager.

### Get an inventory with one request

This is the easiest way. Send a request to fetch the inventory, and the bot-manager responds with the items.

![Fetch inventory diagram](./diagrams/fetch-inventory.svg)

If the inventory is in the cache, you get it right away. If not, the bot-manager loads it first and you wait for the response. The request fails if this takes more than 10 seconds, but the bot-manager continues to load the inventory. Large inventories can take longer than this, so use events for them.

If the inventory is already loading, your request waits for that load. If you skip the cache with `useCache=false` and that load started before your request, the bot-manager loads the inventory one more time, so that you do not get older data.

### Get an inventory using events

Use this if you load many inventories, or if you do not want to wait for a response.

![Load inventory diagram](./diagrams/load-inventory.svg)

1. Subscribe to the inventory events in RabbitMQ.
2. Ask the bot-manager to load the inventory. It adds a job to a queue and responds right away.
3. The bot-manager loads the inventory using a bot, saves it in the cache, and publishes `inventories.loaded`.
4. When you receive the event, get the inventory from the cache of the bot-manager.

If the inventory can't be loaded, the bot-manager publishes `inventories.failed` and tries again. If it can't try again, it publishes `inventories.error` instead.

### How cached inventories are updated

The bot-manager updates the inventories that are in its cache, so you do not need to load them again after each trade:

- When a trade is accepted, the items are removed from the inventory of the account that sent them and added to the inventory of the account that received them. If the trade is rolled back, the items are moved back.
- When a bot loses a TF2 item in another way, for example because the item was used, it is removed from the inventory of the bot.

If items are traded or lost while an inventory loads, the bot-manager corrects the result when the load is done. Items that already left the inventory are not added back.

The bot-manager only sees the trades of your bots. If an account trades with someone else, its cached inventory does not change until it is loaded again.

When a bot gets a new TF2 item without a trade, the item is not added, because TF2 describes items in a different format than Steam inventories. Because of this, load the inventory again from time to time.

## Trades

The bot-manager handles trades using a queue of jobs. If a job fails, the bot-manager tries again. You can add a job even if the bot is offline. The job waits for the bot, but it fails if it is older than `maxTime`, which is 2 minutes by default. See the [retry options](design.md#queues).

These are the types of jobs:

- `CREATE` - Send a new offer
- `ACCEPT` - Accept an offer that the bot received
- `CONFIRM` - Accept the mobile confirmation of an offer
- `COUNTER` - Answer an offer with a different offer
- `DELETE` - Decline an offer that the bot received, or cancel an offer that it sent
- `REFRESH` - Get the current state of an offer from Steam, and publish it again even if it did not change

### Send a trade

![Send trade diagram](./diagrams/send-trade.svg)

1. Add a job to the bot-manager to create the trade. The bot-manager responds with the id of the job before the trade is sent.
2. The bot-manager uses the bot to send the offer. The bot-manager publishes `trades.completed` when the job succeeds, and the bot publishes `trades.sent`. These two events can arrive in any order.
3. If the offer needs a confirmation, the bot publishes `trades.confirmation_needed`. Add a job to confirm the trade.
4. When the state of the offer changes, for example because the other person accepts it, the bot publishes `trades.changed`.

To know which offer belongs to your job, use `trades.completed`. It contains the job, with the id that you got in step 1, and the offer that was sent. All later events contain the offer, so use the id of the offer from then on.

`trades.completed` only means that the job is done. The other person accepted the offer when you receive `trades.changed` and the `state` of the offer is `3` ([`Accepted`](https://github.com/DoctorMcKay/node-steam-tradeoffer-manager/blob/master/resources/ETradeOfferState.js)).

If a job fails, the bot-manager publishes `trades.failed` and tries again. If it can't try again, it publishes `trades.error` instead. See the [list of events](events.md) for the contents of each event.

## Send a request again safely

If a request to a bot fails or times out, you do not always know if the bot handled it. If you send the request again, the bot can do the same thing twice, for example send the same trade offer twice.

To prevent this, add an `X-Idempotency-Key` header with a unique value to `POST` requests to the bot. If you send the request again, use the same key. The bot then responds with the first result and does not do the work again. If the first request is still running, the second one waits for it.

- Use a new key for each new action. If you use a key again with a different request, the bot responds with status 400.
- The bot remembers a key for one hour, and forgets all keys when it restarts.
- If the first request failed with a 5xx error, the result is not saved, so the bot tries again.

Only the bot supports this header. If you send trades using the bot-manager, you do not need it, because the bot-manager adds the key itself when it creates an offer.

## Continue reading

Continue with the [design](design.md).
