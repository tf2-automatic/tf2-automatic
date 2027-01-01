import { ApiProperty } from '@nestjs/swagger';
import {
  Action,
  Asset,
  Description,
  Inventory,
  InventoryPage,
  Item,
  Tag,
} from '@tf2-automatic/bot-data';
import { InventoryResponse } from '@tf2-automatic/bot-manager-data';
import { InventoryStatus } from '@tf2-automatic/bptf-manager-data';

export class AssetModel implements Asset {
  @ApiProperty({
    example: 440,
    description: 'The appid of the game the item is from',
  })
  appid: number;

  @ApiProperty({
    example: '2',
    description: 'The id of the inventory context the item is inside',
  })
  contextid: string;

  @ApiProperty({
    example: '1234567890',
    description: 'The assetid of the item',
  })
  assetid: string;

  @ApiProperty({
    example: 0,
    description: 'The amount of items in the stack',
  })
  amount: number;
}

export class ItemModel extends AssetModel implements Item {
  @ApiProperty()
  classid: string;

  @ApiProperty()
  instanceid: string;

  @ApiProperty({
    example: 0,
    description: 'The position of the item in the inventory',
  })
  pos?: number | undefined;

  @ApiProperty({
    type: Number,
  })
  currency?: number | undefined;

  @ApiProperty({
    type: Boolean,
  })
  is_currency?: boolean | undefined;

  @ApiProperty({
    example: false,
    description:
      'If the offer has state `InvalidItems` then this is set for all items missing from the inventory',
  })
  missing?: boolean | undefined;

  @ApiProperty({
    example: '228',
    description: 'The estimated price of the item in USD cents',
  })
  est_usd: string;

  @ApiProperty({
    description: 'Part of the url to an image of the item',
  })
  icon_url: string;

  @ApiProperty({
    description: 'Part of the url to an image of the item',
  })
  icon_url_large: string;

  @ApiProperty({
    type: String,
  })
  icon_drag_url?: string | undefined;

  @ApiProperty()
  name: string;

  @ApiProperty({
    description: 'The name of the item',
  })
  market_hash_name: string;

  @ApiProperty()
  market_name: string;

  @ApiProperty({
    description: 'The color of the name of the item as seen on Steam',
  })
  name_color: string;

  @ApiProperty({
    description: 'The color of the background of the item as seen on Steam',
  })
  background_color: string;

  @ApiProperty({
    description: 'The type of the item',
  })
  type: string;

  @ApiProperty({
    example: true,
    description: 'The tradable state of the item',
  })
  tradable: boolean;

  @ApiProperty({
    example: true,
    description: 'The marketable state of the item',
  })
  marketable: boolean;

  @ApiProperty()
  commodity: boolean;

  @ApiProperty({
    type: String,
  })
  market_fee_app?: string | undefined;

  @ApiProperty()
  market_tradable_restriction: number;

  @ApiProperty()
  market_marketable_restriction: number;

  @ApiProperty({
    description: 'A list of descriptions of the item',
  })
  descriptions: Description[];

  @ApiProperty({
    description: 'A list of actions that can be performed on the item',
  })
  owner_actions?: Action[] | undefined;

  @ApiProperty({
    description: 'A list of tags that the item has',
  })
  tags: Tag[];

  @ApiProperty()
  id: string;

  @ApiProperty({
    description: 'A list of fraud warnings',
  })
  fraudwarnings: string[];

  @ApiProperty()
  owner_descriptions?: Description[] | undefined;

  @ApiProperty({
    description: 'A list of actions that can be performed on the item',
  })
  actions: Action[];

  @ApiProperty()
  market_actions?: Action[] | undefined;

  @ApiProperty({
    description: 'An object containing additional data about the item',
  })
  app_data?: Record<string, unknown> | undefined;
}

export class InventoryPageModel implements InventoryPage {
  @ApiProperty({
    type: [ItemModel],
    description: 'The items on the page',
  })
  items: Inventory;

  @ApiProperty({
    example: '1234567890',
    description: 'Used to get the next page. It is null on the last page',
    type: String,
    nullable: true,
  })
  cursor: string | null;

  @ApiProperty({
    example: 1071,
    description: 'The number of items in the whole inventory',
  })
  total: number;
}

export class CachedInventoryModel implements InventoryResponse {
  @ApiProperty({
    example: true,
    description: 'If the inventory was cached',
  })
  cached: boolean;

  @ApiProperty({
    example: Math.floor(Date.now() / 1000),
    description: 'The timestamp of when the inventory was fetched',
  })
  timestamp: number;

  @ApiProperty({
    example: 3600,
    description: 'The time to live of the cache in seconds',
  })
  ttl: number;

  @ApiProperty({
    type: [ItemModel],
    description: 'The items in the inventory',
  })
  items: Inventory;
}

export class InventoryStatusModel implements InventoryStatus {
  @ApiProperty({
    example: Math.floor(Date.now() / 1000),
    description: 'The current time according to backpack.tf',
    type: Number,
  })
  current_time!: number;

  @ApiProperty({
    example: Math.floor(Date.now() / 1000),
    description: 'The last time the status changed',
    type: Number,
  })
  last_update!: number;

  @ApiProperty({
    example: Math.floor(Date.now() / 1000),
    description: 'The last time the inventory was refreshed',
    type: Number,
  })
  timestamp!: number;

  @ApiProperty({
    example: Math.floor(Date.now() / 1000),
    description: 'The next time the inventory needs to be updated',
    type: Number,
  })
  next_update!: number;

  @ApiProperty({
    example: 180,
    description: 'The minimum time in seconds between inventory refreshes',
    type: Number,
  })
  refresh_interval!: number;
}
