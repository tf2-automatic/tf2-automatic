import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import configuration, { Config } from './common/config/configuration';
import { validation } from './common/config/validation';
import { PrometheusModule } from '@willsoto/nestjs-prometheus';
import { RedisModule } from '@liaoliaots/nestjs-redis';
import { ListingsModule } from './listings/listings.module';
import { InventoriesModule } from './inventories/inventories.module';
import { TokensModule } from './tokens/tokens.module';
import { BullModule } from '@nestjs/bullmq';
import { WorkerLoggerModule } from '@tf2-automatic/queue';
import { AgentsModule } from './agents/agents.module';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { NotificationsModule } from './notifications/notifications.module';
import { getUserAgent, Redis } from '@tf2-automatic/config';
import { HttpModule } from '@nestjs/axios';
import { ClsModule } from 'nestjs-cls';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      ignoreEnvFile: true,
      load: [configuration],
      validationSchema: validation,
    }),
    RedisModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Config>) => {
        const redisConfig = configService.getOrThrow<Redis.Config>('redis');
        return {
          readyLog: true,
          config: {
            ...redisConfig,
            keyPrefix: redisConfig.keyPrefix + 'data:',
          },
        };
      },
    }),
    BullModule.forRootAsync({
      // WorkerLoggerModule creates the workers
      extraOptions: { manualRegistration: true },
      inject: [ConfigService],
      useFactory: (configService: ConfigService<Config>) => {
        const redisConfig = configService.getOrThrow<Redis.Config>('redis');
        return {
          prefix: redisConfig.keyPrefix + 'bull',
          connection: {
            ...redisConfig,
            keyPrefix: undefined,
          },
        };
      },
    }),
    WorkerLoggerModule,
    PrometheusModule.register(),
    EventEmitterModule.forRoot(),
    ClsModule.forRoot({
      global: true,
      interceptor: {
        mount: true,
        setup: (cls, context) => {
          // Requests for an account log with its steamid64, like jobs
          const steamid = context.switchToHttp().getRequest().params?.steamid;
          if (typeof steamid === 'string') {
            cls.set('steamid64', steamid);
          }
        },
      },
    }),
    ListingsModule,
    InventoriesModule,
    TokensModule,
    AgentsModule,
    NotificationsModule,
    HttpModule.registerAsync({
      global: true,
      useFactory: () => {
        const headers: Record<string, string> = {};

        const agent = getUserAgent();
        if (agent) {
          headers['User-Agent'] = agent;
        }

        return {
          headers,
        };
      },
    }),
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
