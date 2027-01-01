import { ApiProperty } from '@nestjs/swagger';
import { CreateAgent } from '@tf2-automatic/bptf-manager-data';
import { IsOptional, IsString } from 'class-validator';

export class CreateAgentDto implements CreateAgent {
  @ApiProperty({
    example: 'github.com/tf2-automatic/tf2-automatic',
    description: 'The user-agent used to register the agent',
    required: false,
  })
  @IsString()
  @IsOptional()
  userAgent?: string;
}
