# Setup

## Minimum setup

The minimum setup, consists of a bot and RabbitMQ.

RabbitMQ can be set up locally using Docker. See the [docker compose file](../apps/bot/docker-compose.yml).

The bot is configured using environment variables. There are many different environment variables, some are required and some are optional. All environment variables can be found [here](https://github.com/tf2-automatic/tf2-automatic/blob/main/apps/bot/src/common/config/validation.ts).

As a minimum, you need to set the following environment variables:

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
- STORAGE_TYPE - Choose "local"
- STORAGE_LOCAL_PATH - Full path to folder with where files will be saved

A sample docker compose file can be found [here](../examples/minimum-setup/).

## Recommended setup

The recommended setup consists of one or more bots, the bot manager, Redis, RabbitMQ, and an S3 bucket.

A sample docker compose file can be found [here](../examples/recommended-setup/).

### Move from MinIO to SeaweedFS

Earlier versions of the sample used MinIO, but its Docker images are no longer available. The sample now uses SeaweedFS, which starts with an empty bucket. If you have data in MinIO, copy it before you start the bots:

1. Stop the bots and the item service. Keep the `minio` container running.
2. Update the compose file, and then run `docker compose up -d seaweedfs`. Do not use `--remove-orphans`, because it removes the `minio` container.
3. Copy the data. Replace `<network>` with the Docker network of the project, and replace the credentials if you changed them:

   ```sh
   docker run --rm --network <network> rclone/rclone:1 copy \
     ":s3,provider=Minio,endpoint='http://minio:9000',access_key_id=minioadmin,secret_access_key=minioadmin:tf2-automatic" \
     ":s3,provider=SeaweedFS,endpoint='http://seaweedfs:8333',access_key_id=test,secret_access_key=test:tf2-automatic"
   ```

4. Run `docker compose up -d` to start the other services.
