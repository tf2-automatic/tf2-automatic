import {
  SchemaOptions,
  SchemaRefresh,
  SchemaRefreshAction,
  SchemaSearch,
} from '@tf2-automatic/item-service-data';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class SchemaOptionsDto implements SchemaOptions {
  @IsInt()
  @Min(0)
  @IsOptional()
  @Type(() => Number)
  time?: number;

  @IsBoolean()
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  items_game = false;
}

export class SchemaSearchDto implements SchemaSearch {
  @IsString()
  @IsDefined()
  name: string;
}

export class SchemaRefreshDto implements SchemaRefresh {
  @IsEnum(SchemaRefreshAction)
  @IsOptional()
  action: SchemaRefreshAction = SchemaRefreshAction.DEFAULT;
}
