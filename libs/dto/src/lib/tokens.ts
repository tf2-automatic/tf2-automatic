import { ApiProperty } from '@nestjs/swagger';
import { Token } from '@tf2-automatic/bptf-manager-data';
import { IsSteamID } from '@tf2-automatic/is-steamid-validator';
import { IsString } from 'class-validator';

export class SaveTokenDto implements Token {
  @ApiProperty({
    example: '76561198120070906',
    description: 'The SteamID64 of the account associated with the token',
    type: String,
  })
  @IsSteamID()
  steamid64!: string;

  @ApiProperty({
    description: 'A backpack.tf API token',
    type: String,
  })
  @IsString()
  value!: string;
}
