import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp, startApp } from '@tf2-automatic/nestjs';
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

  app.use(json({ limit: '50mb' }));

  await startApp(app);
}

bootstrap();
