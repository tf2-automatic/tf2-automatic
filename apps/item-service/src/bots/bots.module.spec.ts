import { HttpModule, HttpService } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { BotsModule } from './bots.module';
import { BotsService } from './bots.service';

describe('BotsModule', () => {
  it('gives BotsService the global HttpService', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ manager: { url: 'http://manager' } })],
        }),
        HttpModule.register({ global: true, timeout: 1234 }),
        BotsModule,
      ],
    }).compile();

    const service = module.get(BotsService) as unknown as {
      httpService: HttpService;
    };

    expect(service.httpService.axiosRef.defaults.timeout).toBe(1234);

    await module.close();
  });
});
