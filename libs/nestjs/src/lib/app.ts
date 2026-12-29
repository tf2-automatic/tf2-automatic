import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupApp(
  app: INestApplication,
  docs: { title: string; description: string },
): void {
  const config = new DocumentBuilder()
    .setTitle(docs.title)
    .setDescription(docs.description)
    .setVersion('current')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  app.enableShutdownHooks([], { useProcessExit: true });

  app.getHttpServer().keepAliveTimeout = app
    .get(ConfigService)
    .getOrThrow<number>('keepAliveTimeout');
}

export async function startApp(app: INestApplication): Promise<void> {
  const port = app.get(ConfigService).getOrThrow<number>('port');

  await app.listen(port);

  Logger.log(`Application is running on: http://localhost:${port}/`);
}
