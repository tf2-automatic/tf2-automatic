# Setup

Run these applications and services:

- One bot for each Steam account
- bot-manager
- item-service
- Redis
- RabbitMQ
- An S3 compatible bucket

The [sample docker compose file](../examples/recommended-setup/) contains all of them, with one bot. To use it:

1. Fill in the empty Steam variables of the bot.
2. Run `docker compose up -d` in the folder of the file.
3. To make sure that it works, open `http://localhost:3000/docs`. This is the API documentation of the bot.

The HTTP APIs do not have a login, so anyone who can connect to them can control your Steam accounts. Do not make the ports available on the internet, and change the passwords from the sample.

To also manage listings on backpack.tf, add the [bptf-manager](../apps/bptf-manager). You can also run the bptf-manager without the other applications, and then it only needs Redis.

You configure the applications using environment variables. See the [configuration](configuration.md) page and the README of each application.

## Run only a bot

If you want to try the bot by itself, you only need one bot and RabbitMQ.

The [sample docker compose file](../examples/minimum-setup/) contains both. Fill in the empty Steam variables, and then run `docker compose up -d` in the folder of the file.

If you do not use the sample, you must set at least these environment variables for the bot. If you do not use the Docker image, also set `NODE_ENV` and `PORT`.

- STEAM_USERNAME
- STEAM_PASSWORD
- STEAM_SHARED_SECRET
- STEAM_IDENTITY_SECRET
- RABBITMQ_HOST
- RABBITMQ_PORT
- RABBITMQ_USERNAME
- RABBITMQ_PASSWORD
- RABBITMQ_VHOST
- STORAGE_TYPE - Use `local`
- STORAGE_LOCAL_PATH - Full path to the folder where files are saved

## Move from MinIO to SeaweedFS

You only need this section if you already use an earlier version of the sample. Earlier versions used MinIO, but its Docker images are no longer available. The sample now uses SeaweedFS, which starts with an empty bucket. If you have data in MinIO, copy it before you start the bots:

1. Stop the bots and the item-service. Keep the `minio` container running.
2. Update the compose file, and then run `docker compose up -d seaweedfs`. Do not use `--remove-orphans`, because it removes the `minio` container.
3. Copy the data. Replace `<network>` with the Docker network of the project, and replace the credentials if you changed them:

   ```sh
   docker run --rm --network <network> rclone/rclone:1 copy \
     ":s3,provider=Minio,endpoint='http://minio:9000',access_key_id=minioadmin,secret_access_key=minioadmin:tf2-automatic" \
     ":s3,provider=SeaweedFS,endpoint='http://seaweedfs:8333',access_key_id=test,secret_access_key=test:tf2-automatic"
   ```

4. Run `docker compose up -d` to start the other services.

## Continue reading

Continue with the [usage](usage.md).
