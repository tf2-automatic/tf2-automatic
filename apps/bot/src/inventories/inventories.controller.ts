import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseBoolPipe,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { InventoriesService } from './inventories.service';
import { INVENTORIES_BASE_URL, INVENTORY_PATH } from '@tf2-automatic/bot-data';
import { ParseSteamIDPipe } from '@tf2-automatic/nestjs-steamid-pipe';
import SteamID from 'steamid';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ItemModel, ApiParamSteamID } from '@tf2-automatic/swagger';

@ApiTags('Inventories')
@Controller(INVENTORIES_BASE_URL)
export class InventoriesController {
  constructor(private readonly inventoriesService: InventoriesService) {}

  @Get(INVENTORY_PATH)
  @ApiOperation({
    summary: 'Get inventory',
    description: 'Get the inventory of a Steam account',
  })
  @ApiParamSteamID()
  @ApiParam({
    name: 'appid',
    description: 'The appid of the game',
    example: 440,
  })
  @ApiParam({
    name: 'contextid',
    description: 'The contextid of the inventory',
    example: 2,
  })
  @ApiQuery({
    name: 'tradableOnly',
    description:
      'Set to false to include non-tradable items in the response. Defaults to true',
    example: true,
    required: false,
  })
  @ApiOkResponse({
    type: [ItemModel],
  })
  @ApiTooManyRequestsResponse({
    description:
      'Too many requests. If Steam rate limits the bot, the Retry-After header is the number of seconds to wait',
  })
  async getInventory(
    @Res({ passthrough: true }) response: Response,
    @Param('steamid', new ParseSteamIDPipe()) steamid: SteamID,
    @Param('appid') appid: number,
    @Param('contextid') contextid: number,
    @Query('tradableOnly', new ParseBoolPipe({ optional: true }))
    tradableOnly?: boolean,
  ) {
    try {
      return await this.inventoriesService.getInventory(
        steamid,
        appid,
        contextid,
        tradableOnly,
      );
    } catch (err) {
      const retryAfter = this.inventoriesService.getRetryAfter();
      if (
        retryAfter > 0 &&
        err instanceof HttpException &&
        err.getStatus() === HttpStatus.TOO_MANY_REQUESTS
      ) {
        response.setHeader('Retry-After', retryAfter);
      }

      throw err;
    }
  }
}
