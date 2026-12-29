import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { setupApp, startApp } from '@tf2-automatic/nestjs';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  setupApp(app, {
    title: 'Item service API Documentation',
    description: 'The documentation for the item service API',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
    }),
  );

  await startApp(app);
}

bootstrap();
