import { Test, TestingModule } from '@nestjs/testing';
import { EscrowController } from './escrow.controller';
import { BotService } from '../bot/bot.service';
import { EscrowService } from './escrow.service';

describe('EscrowController', () => {
  let controller: EscrowController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EscrowController],
      providers: [
        {
          provide: EscrowService,
          useValue: {},
        },
        {
          provide: BotService,
          useValue: {},
        },
      ],
    }).compile();

    controller = module.get<EscrowController>(EscrowController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
