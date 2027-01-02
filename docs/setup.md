# Setup

Run these applications and services:

- One bot for each Steam account
- bot-manager
- item-service
- Redis
- RabbitMQ
- An S3 compatible bucket

The [sample docker compose file](../examples/recommended-setup/) contains all of them, with one bot. To use it:

1. Fill in all the Steam variables of the bot. The bot does not start if one of them is empty.
2. Run `docker compose up -d` in the folder of the file.
3. To make sure that it works, open `http://localhost:3000/docs`. This is the API documentation of the bot.

The HTTP APIs do not have a login, so anyone who can connect to them can control your Steam accounts. Do not make the ports available on the internet, and change the passwords from the sample.

To also manage listings on backpack.tf, add the [bptf-manager](../apps/bptf-manager). You can also run the bptf-manager without the other applications, and then it only needs Redis.

You configure the applications using environment variables. See the [configuration](configuration.md) page and the README of each application.

## Run only a bot

If you want to try the bot by itself, you only need one bot and RabbitMQ.

The [sample docker compose file](../examples/minimum-setup/) contains both. Fill in all the Steam variables, and then run `docker compose up -d` in the folder of the file.

If you do not use the sample, you must set at least these environment variables for the bot. If you do not use the Docker image, also set `NODE_ENV` and `PORT`.

- STEAM_USERNAME
- STEAM_PASSWORD
- STEAM_SHARED_SECRET
- STEAM_IDENTITY_SECRET
- STEAM_API_KEY
- RABBITMQ_HOST
- RABBITMQ_PORT
- RABBITMQ_USERNAME
- RABBITMQ_PASSWORD
- RABBITMQ_VHOST
- STORAGE_TYPE - Use `local`
- STORAGE_LOCAL_PATH - Full path to the folder where files are saved

## Maintenance

Do not delete the data in Redis or in the object storage without a reason. If the data is lost, the system continues to work, and you can create the data again:

- Bots and inventories are loaded again automatically or when they are needed.
- Prices, and the tokens, agents and desired listings of the bptf-manager, must be added again by your own application.
- The TF2 schema must be updated using the API of the item-service. Use the option to force the update.

Queued jobs are lost, and the bot can publish events for old offers again.

## Continue reading

Continue with the [usage](usage.md).
