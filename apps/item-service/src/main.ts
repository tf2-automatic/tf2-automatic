import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { Config } from './common/config/configuration';
import { setupApp } from '@tf2-automatic/nestjs';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  setupApp(app, {
    title: 'Item service API Documentation',
    description: 'The documentation for the item service API',
  });

  const configService: ConfigService<Config> = app.get(ConfigService);

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
    }),
  );

  const port = configService.getOrThrow<number>('port');

  await app.listen(port);

  Logger.log(`Application is running on: http://localhost:${port}/`);
}

bootstrap();
