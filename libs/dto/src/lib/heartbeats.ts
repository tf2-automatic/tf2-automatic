import { ApiProperty } from '@nestjs/swagger';
import { BotHeartbeat } from '@tf2-automatic/bot-manager-data';
import {
  IsInt,
  IsOptional,
  IsSemVer,
  Max,
  Min,
  IsString,
} from 'class-validator';

export class BotHeartbeatDto implements BotHeartbeat {
  @ApiProperty({
    example: 'x.x.x.x',
    description: 'The host (IP or DNS) that the bot is accessible from',
  })
  @IsString()
  host!: string;

  @ApiProperty({
    example: 12345,
    description: 'The port the bot is listening to',
  })
  @IsInt()
  port!: number;

  @ApiProperty({
    example: 60000,
    description:
      'The interval the bot is sending the heartbeat in milliseconds',
  })
  @IsInt()
  @Max(60000)
  @Min(1000)
  interval!: number;

  @ApiProperty({
    example: '1.0.0',
    description: 'The version of the bot',
  })
  @IsSemVer()
  @IsOptional()
  version?: string;

  @ApiProperty({
    example: 'server-1',
    description:
      'The rate limit group of the bot. Bots in the same group share a rate limit',
    type: String,
    nullable: true,
    required: false,
  })
  @IsString()
  @IsOptional()
  rateLimitGroup?: string | null;
}
