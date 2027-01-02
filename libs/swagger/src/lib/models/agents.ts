import { ApiProperty } from '@nestjs/swagger';
import { Agent } from '@tf2-automatic/bptf-manager-data';

const now = Math.floor(Date.now() / 1000);

export class AgentModel implements Agent {
  @ApiProperty({
    example: '76561198120070906',
    description: 'The SteamID64 of the agent',
  })
  steamid64!: string;

  @ApiProperty({
    example: 'github.com/tf2-automatic/tf2-automatic',
    description: 'The user-agent used to register the agent',
    nullable: true,
  })
  userAgent!: string | null;

  @ApiProperty({
    example: now,
    description: 'When the agent was last updated',
  })
  updatedAt!: number;
}
