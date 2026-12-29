import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp, startApp } from '@tf2-automatic/nestjs';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  setupApp(app, {
    title: 'Bot manager API Documentation',
    description: 'The documentation for the bot manager API',
  });

  await startApp(app);
}

bootstrap();
