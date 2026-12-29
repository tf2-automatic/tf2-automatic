import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { Config } from './common/config/configuration';
import { BotService } from './bot/bot.service';
import { ShutdownService } from './shutdown/shutdown.service';
import { setupApp } from '@tf2-automatic/nestjs';
import { NestExpressApplication } from '@nestjs/platform-express';
import { getEnv } from '@tf2-automatic/config';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: getEnv('DEBUG', 'boolean')
      ? ['log', 'debug', 'error', 'verbose', 'warn']
      : ['log', 'warn', 'error'],
  });

  setupApp(app, {
    title: 'Bot API Documentation',
    description: 'The documentation for the bot API',
  });

  const configService: ConfigService<Config> = app.get(ConfigService);
  const botService: BotService = app.get(BotService);

  const port = configService.getOrThrow<number>('port');

  // Subscribe to shutdown event
  app.get(ShutdownService).subscribeToShutdown(() => app.close());

  try {
    await app.init();
  } catch (err) {
    Logger.error('Failed to initialize application');
    console.error(err);
    await app.close();
    process.exit(1);
  }

  // Start bot after everything else to make sure events will be caught and handled properly
  try {
    await botService.start();
  } catch (err) {
    Logger.error('Failed to start bot');
    console.error(err);
    await app.close();
    process.exit(1);
  }

  await app.listen(port);

  Logger.log(`Application is running on: http://localhost:${port}/`);
}

bootstrap();
