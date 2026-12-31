import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  ESCROW_BASE_URL,
  ESCROW_GET_DURATION,
  GetEscrowResponse,
} from '@tf2-automatic/bot-data';
import { ParseSteamIDPipe } from '@tf2-automatic/nestjs-steamid-pipe';
import SteamID from 'steamid';
import { ApiParamSteamID } from '@tf2-automatic/swagger';
import { ReadyGuard } from '../bot/ready.guard';
import { EscrowService } from './escrow.service';

@ApiTags('Escrow')
@UseGuards(ReadyGuard)
@Controller(ESCROW_BASE_URL)
export class EscrowController {
  constructor(private readonly escrowService: EscrowService) {}

  @Get(ESCROW_GET_DURATION)
  @ApiOperation({
    summary: 'Get escrow duration',
    description:
      'Get the escrow duration of a trade between this bot and a given Steam account',
  })
  @ApiParamSteamID()
  @ApiQuery({
    name: 'token',
    description: 'The token from their trade offer url',
    example: '_Eq1Y3An',
    required: false,
  })
  @ApiQuery({
    name: 'offerId',
    description: 'The ID of an existing trade offer',
    required: false,
  })
  @ApiTooManyRequestsResponse({
    description:
      'Steam rate limits the bot. The Retry-After header is the number of seconds to wait',
  })
  async getEscrowDuration(
    @Param('steamid', ParseSteamIDPipe) steamid: SteamID,
    @Query('token')
    token?: string,
    @Query('offerId')
    offerId?: string,
  ): Promise<GetEscrowResponse> {
    const escrowDays = await this.escrowService.getEscrowDuration(
      steamid,
      token,
      offerId,
    );
    return {
      escrowDays,
    };
  }
}
