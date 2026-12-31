import { Controller, Get, Param, ParseBoolPipe, Query } from '@nestjs/common';
import { InventoriesService } from './inventories.service';
import {
  INVENTORIES_BASE_URL,
  INVENTORY_PAGE_PATH,
  INVENTORY_PATH,
  InventoryPage,
} from '@tf2-automatic/bot-data';
import { ParseSteamIDPipe } from '@tf2-automatic/nestjs-steamid-pipe';
import SteamID from 'steamid';
import {
  ApiGoneResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  ItemModel,
  ApiParamSteamID,
  InventoryPageModel,
} from '@tf2-automatic/swagger';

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
  getInventory(
    @Param('steamid', new ParseSteamIDPipe()) steamid: SteamID,
    @Param('appid') appid: number,
    @Param('contextid') contextid: number,
    @Query('tradableOnly', new ParseBoolPipe({ optional: true }))
    tradableOnly?: boolean,
  ) {
    return this.inventoriesService.getInventory(
      steamid,
      appid,
      contextid,
      tradableOnly,
    );
  }

  @Get(INVENTORY_PAGE_PATH)
  @ApiOperation({
    summary: 'Get a page of an inventory',
    description:
      'Get up to 1000 items from the inventory of a Steam account, with one request to Steam. Includes non-tradable items',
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
    name: 'cursor',
    description:
      'The cursor from the previous page. Leave it out to get the first page',
    example: '1234567890',
    required: false,
  })
  @ApiOkResponse({
    type: InventoryPageModel,
  })
  @ApiGoneResponse({
    description:
      'Steam did not accept the cursor. Start again from the first page',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Too many requests. If Steam rate limits the bot, the Retry-After header is the number of seconds to wait',
  })
  getInventoryPage(
    @Param('steamid', new ParseSteamIDPipe()) steamid: SteamID,
    @Param('appid') appid: number,
    @Param('contextid') contextid: number,
    @Query('cursor') cursor?: string,
  ): Promise<InventoryPage> {
    return this.inventoriesService.getInventoryPage(
      steamid,
      appid,
      contextid,
      cursor,
    );
  }
}
