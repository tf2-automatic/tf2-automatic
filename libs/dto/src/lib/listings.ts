import { ApiProperty } from '@nestjs/swagger';
import {
  AddListing,
  CreateDesiredListing,
  ListingCurrencies,
  RemoveListing,
} from '@tf2-automatic/bptf-manager-data';
import { IsRefined } from '@tf2-automatic/is-refined-validator';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export class ListingCurrenciesDto implements ListingCurrencies {
  @IsInt()
  @Min(0)
  @ValidateIf(
    (o) =>
      o.keys !== undefined || (o.keys === undefined && o.metal === undefined),
  )
  keys?: number;

  @IsNumber()
  @Min(0)
  @IsRefined()
  @ValidateIf(
    (o) =>
      o.metal !== undefined || (o.keys === undefined && o.metal === undefined),
  )
  metal?: number;
}

export class ListingItemDto {
  @ApiProperty({
    description: 'The quantity of the item you want to buy',
    example: 10,
    required: false,
  })
  @IsNumber()
  @IsOptional()
  quantity?: number;
}

export class ListingDto {
  @ApiProperty({
    description:
      'An item object of either the v1 or v2 format of the item you want to buy',
    example: {
      defindex: 5021,
      quality: 6,
    },
    required: false,
  })
  @IsObject()
  @Type(() => ListingItemDto)
  @ValidateNested()
  @ValidateIf((o) => o.id === undefined)
  item?: ListingItemDto;

  @ApiProperty({
    description: 'The assetid of the item you want to sell',
    example: '123456789',
    required: false,
  })
  @IsString()
  @ValidateIf((o) => o.item === undefined)
  id?: string;
}

export class AddListingDto extends ListingDto implements AddListing {
  @IsObject()
  @ValidateNested()
  @Type(() => ListingCurrenciesDto)
  currencies!: ListingCurrenciesDto;

  // backpack.tf ignores details longer than 200 characters
  @IsOptional()
  @IsString()
  @MaxLength(200)
  details?: string;
}

export class RemoveListingDto extends ListingDto implements RemoveListing {
  @IsObject()
  @ValidateIf((o) => o.id === undefined && o.hash === undefined)
  override item?: object;

  @IsString()
  @ValidateIf((o) => o.item === undefined && o.hash === undefined)
  override id?: string;

  @IsString()
  @ValidateIf((o) => o.id === undefined && o.item === undefined)
  hash?: string;
}

export class DesiredListingDto implements CreateDesiredListing {
  @ApiProperty({
    description: 'The raw listing object to send to backpack.tf',
    example: {
      item: {
        defindex: 5021,
        quality: 6,
      },
      details: 'Buying keys for 50.11 refined!',
      currencies: {
        metal: 50.11,
      },
    },
    type: AddListingDto,
  })
  @IsObject()
  @Type(() => AddListingDto)
  @ValidateNested()
  listing!: AddListingDto;

  @ApiProperty({
    description:
      'The priority of the listing. The higher the number the lower the priority.',
    required: false,
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 1,
  })
  @IsNumber()
  @IsOptional()
  priority?: number;

  @ApiProperty({
    description:
      'Whether or not if the listing should be forced to be created even if one is already active and no changes are made to the listing.',
    required: false,
  })
  @IsBoolean()
  @IsOptional()
  force?: boolean;
}
