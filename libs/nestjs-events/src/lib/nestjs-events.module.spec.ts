import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Test } from '@nestjs/testing';
import { ClsModule } from 'nestjs-cls';
import { NestEventsModule } from './nestjs-events.module';
import { NestEventsService } from './nestjs-events.service';

describe('NestEventsModule', () => {
  it('should publish persistent messages', async () => {
    // Use the real AmqpConnection, but do not connect to RabbitMQ
    jest.spyOn(AmqpConnection.prototype, 'init').mockResolvedValue();

    const module = await Test.createTestingModule({
      imports: [
        ClsModule.forRoot({ global: true }),
        NestEventsModule.forRoot({
          publishingExchange: 'test',
          subscriberExchanges: [],
          config: {
            type: 'rabbitmq',
            host: 'localhost',
            port: 5672,
            username: 'test',
            password: 'test',
            vhost: '',
          },
        }),
      ],
    }).compile();

    const publish = jest.fn();
    module.get(AmqpConnection)['_managedChannel'] = { publish } as never;

    await module.get(NestEventsService).publish('event');

    expect(publish).toHaveBeenCalledWith(
      'test',
      'event',
      expect.any(Buffer),
      expect.objectContaining({ persistent: true }),
    );
  });
});
