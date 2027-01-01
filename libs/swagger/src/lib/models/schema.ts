import { ApiProperty } from '@nestjs/swagger';
import {
  AttachedParticle,
  Paint,
  PaintKit,
  Quality,
  Schema,
  Spell,
  StrangePart,
} from '@tf2-automatic/item-service-data';

export class SchemaModel implements Schema {
  @ApiProperty({
    example:
      'http://media.steampowered.com/apps/440/scripts/items/items_game.cab5453ec6f504e4738685f5d0c0468db8feaee1.txt',
    description: 'The URL to the items game',
  })
  version!: string;

  @ApiProperty({
    example: Math.floor(Date.now() / 1000),
    description: 'The time the schema started being fetched',
  })
  time!: number;

  @ApiProperty({
    example: true,
    description:
      'Whether the versions before and after fetching the schema are consistent',
  })
  consistent!: boolean;
}

export class QualityModel implements Quality {
  @ApiProperty({
    example: 6,
  })
  id!: number;

  @ApiProperty({
    example: 'Unique',
  })
  name!: string;
}

export class AttachedParticleModel implements AttachedParticle {
  @ApiProperty({
    example: 'superrare_burning1',
  })
  system!: string;

  @ApiProperty({
    example: 13,
  })
  id!: number;

  @ApiProperty({
    example: true,
  })
  attach_to_rootbone!: boolean;

  @ApiProperty({
    example: 'muzzle',
  })
  attachment?: string | undefined;

  @ApiProperty({
    example: 'Burning Flames',
  })
  name!: string;
}

export class PaintKitModel implements PaintKit {
  @ApiProperty({
    example: 14,
  })
  id!: number;

  @ApiProperty({
    example: 'Night Owl',
  })
  name!: string;
}

export class SpellModel implements Spell {
  @ApiProperty({
    description:
      'The defindexes of the items that could be used to apply this spell',
    example: [8905, 8906, 8907, 8908, 8909, 8910, 8911, 8912, 8913],
  })
  defindexes: number[];

  @ApiProperty({
    description:
      'The name of the spell. It is either the description of the spell attribute, or the name of the item that applies the spell.',
    example: 'Voices from Below',
  })
  name: string;

  @ApiProperty({
    description: 'The attribute defindex associated with the spell',
    example: 1006,
  })
  attribute: number;

  @ApiProperty({
    description: 'The value of the spell attribute',
    example: 1,
  })
  value: number;
}

export class StrangePartModel implements StrangePart {
  @ApiProperty({
    example: 27,
  })
  id!: number;

  @ApiProperty({
    example: 6015,
  })
  defindex!: number;

  @ApiProperty({
    example: 'Kills Under A Full Moon',
  })
  type!: string;
}

export class PaintModel implements Paint {
  @ApiProperty({
    example: 5037,
  })
  defindex!: number;

  @ApiProperty({
    example: 'e7b53b',
  })
  primaryColor!: string;

  @ApiProperty({
    example: null,
  })
  secondaryColor!: string | null;
}
