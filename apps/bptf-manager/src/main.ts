import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { Config } from './common/config/configuration';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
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

  const config = new DocumentBuilder()
    .setTitle('Backpack.tf manager API Documentation')
    .setDescription('The documentation for the backpack.tf manager API')
    .setVersion('current')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const configService: ConfigService<Config> = app.get(ConfigService);

  // Nest exits by signalling itself, which is ignored when node is PID 1 in Docker
  app.enableShutdownHooks([], { useProcessExit: true });

  app.use(json({ limit: '50mb' }));

  const server = app.getHttpServer();
  server.keepAliveTimeout =
    configService.getOrThrow<number>('keepAliveTimeout');

  const port = configService.getOrThrow<number>('port');

  await app.listen(port);

  Logger.log(`Application is running on: http://localhost:${port}/`);
}

bootstrap();
