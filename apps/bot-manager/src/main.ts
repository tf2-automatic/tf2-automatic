import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { Config } from './common/config/configuration';
import { setupApp } from '@tf2-automatic/nestjs';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  setupApp(app, {
    title: 'Bot manager API Documentation',
    description: 'The documentation for the bot manager API',
  });

  const configService: ConfigService<Config> = app.get(ConfigService);

  const port = configService.getOrThrow<number>('port');

  await app.listen(port);

  Logger.log(`Application is running on: http://localhost:${port}/`);
}

bootstrap();
