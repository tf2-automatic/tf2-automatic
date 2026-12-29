import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { Config } from './common/config/configuration';
import { setupApp } from '@tf2-automatic/nestjs';
import { json } from 'express';
import { AccountLogger } from './common/logger';
import { getEnv } from '@tf2-automatic/config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new AccountLogger({
      logLevels: getEnv('DEBUG', 'boolean')
        ? ['log', 'debug', 'error', 'verbose', 'warn']
        : ['log', 'warn', 'error'],
    }),
  });

  setupApp(app, {
    title: 'Backpack.tf manager API Documentation',
    description: 'The documentation for the backpack.tf manager API',
  });

  const configService: ConfigService<Config> = app.get(ConfigService);

  app.use(json({ limit: '50mb' }));

  const port = configService.getOrThrow<number>('port');

  await app.listen(port);

  Logger.log(`Application is running on: http://localhost:${port}/`);
}

bootstrap();
