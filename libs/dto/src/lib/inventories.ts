import { ApiProperty } from '@nestjs/swagger';
import { IsSteamID } from '@tf2-automatic/is-steamid-validator';
import { PRIORITY_LIMIT } from 'bullmq';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  Min,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { QueueRetryDto } from './misc';
import { EnqueueInventory } from '@tf2-automatic/bot-manager-data';
import { RefreshInventory } from '@tf2-automatic/bptf-manager-data';
import { GetInventory } from '@tf2-automatic/item-service-data';
import { Item, Utils } from '@tf2-automatic/tf2-format';

export class EnqueueInventoryDto implements EnqueueInventory {
  @ApiProperty({
    description: 'The steamid64 of the bot to fetch the inventory with',
    example: '76561198120070906',
  })
  @IsSteamID()
  @IsOptional()
  bot?: string;

  @ApiProperty({
    description:
      'The priority of the job. The closer to 1 the higher the priority. Jobs without a priority run before all jobs with a priority.',
    example: 1,
    required: false,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(PRIORITY_LIMIT)
  priority?: number;

  @ApiProperty({
    description: 'The options for the job',
    type: QueueRetryDto,
    required: false,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => QueueRetryDto)
  retry?: QueueRetryDto;

  @ApiProperty({
    description:
      'The time that the inventory will be cached for in seconds. -1 means forever.',
    example: 3600,
    required: false,
  })
  @IsOptional()
  @IsInt()
  @Min(-1)
  @Max(Number.MAX_SAFE_INTEGER)
  ttl?: number;

  @ApiProperty({
    description:
      'The time to wait before starting to fetch the inventory in seconds.',
    example: 1000,
    required: false,
  })
  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(Number.MAX_SAFE_INTEGER)
  delay?: number;
}

@ValidatorConstraint({ name: 'IsKeyOfItem', async: false })
class IsKeyOfItemConstraint implements ValidatorConstraintInterface {
  validate(keys: string[] | undefined): boolean {
    if (!keys) {
      return false;
    }

    const validKeys = new Set(Object.keys(Utils.getDefault()));
    return keys.every((key) => validKeys.has(key as keyof Item));
  }

  defaultMessage(): string {
    return 'each value in $property must be a valid item attribute.';
  }
}

export class GetInventoryDto implements GetInventory {
  @ApiProperty({
    description:
      'Extracts item attributes from the SKU and instead stores them in the `attributes` object.',
    required: false,
    enum: Object.keys(Utils.getDefault()),
    isArray: true,
    example: ['killstreaker', 'sheen', 'paint'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Validate(IsKeyOfItemConstraint)
  @Type(() => String)
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      return value.split(',');
    }
    return value;
  })
  extract: (keyof Item)[] = [];
}

export class FetchInventoryDto extends GetInventoryDto {
  @ApiProperty({
    description: 'Get inventory from cache if available. Default is true.',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  useCache?: boolean;

  @ApiProperty({
    description:
      'The time that the inventory will be cached for in seconds if it is loaded. -1 means forever.',
    example: 3600,
    required: false,
  })
  @IsOptional()
  @IsInt()
  @Min(-1)
  @Max(Number.MAX_SAFE_INTEGER)
  @Type(() => Number)
  ttl?: number;
}

export class RefreshInventoryDto implements RefreshInventory {
  @ApiProperty({
    example: Math.floor(Date.now() / 1000),
    description: 'Time for when the inventory needs to be refreshed after',
    type: Number,
    required: false,
  })
  @IsInt()
  @IsPositive()
  @IsOptional()
  time?: number;
}
