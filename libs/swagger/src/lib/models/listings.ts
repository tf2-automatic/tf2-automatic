import { ApiProperty } from '@nestjs/swagger';
import {
  DesiredListing,
  ListingError,
  ListingLimits,
} from '@tf2-automatic/bptf-manager-data';
import { AddListingDto } from '@tf2-automatic/dto';

export class DesiredListingModel implements DesiredListing {
  @ApiProperty({
    description: 'A unique hash for the listing, used to identify it',
  })
  hash!: string;

  @ApiProperty({
    description: 'The id of the listing on backpack.tf if one is created',
    example: '123456789',
    nullable: true,
  })
  id!: string | null;

  @ApiProperty({
    description: 'The steamid64 of the agent that owns the desired listing',
    example: '76561198120070906',
  })
  steamid64!: string;

  @ApiProperty({
    description: 'The raw listing object to send to backpack.tf',
    type: AddListingDto,
  })
  listing!: AddListingDto;

  @ApiProperty({
    description:
      'The priority of the listing. The higher the number the lower the priority.',
    required: false,
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 1,
  })
  priority?: number;

  @ApiProperty({
    description:
      'An error message indicating the error that occurred when the listing last failed to be created',
    required: false,
    enum: ListingError,
  })
  error?: ListingError;

  @ApiProperty({
    description:
      'The message backpack.tf returned when the listing last failed to be created',
    required: false,
    example: 'Item could not be resolved',
  })
  errorMessage?: string;

  @ApiProperty({
    description:
      'The timestamp of when the listing was last attempted to be created',
    required: false,
  })
  lastAttemptedAt?: number;

  @ApiProperty({
    description: 'The timestamp of when the desired listing was last updated',
  })
  updatedAt!: number;
}

export class ListingLimitsModel implements ListingLimits {
  @ApiProperty({
    description: 'How many listings can be created',
  })
  cap!: number;

  @ApiProperty({
    description: 'How many listings are currently created',
  })
  used!: number;

  @ApiProperty({
    description: 'How many listings can be promoted',
  })
  promoted!: number;

  @ApiProperty({
    description: 'When the limits were last updated',
  })
  updatedAt!: number;
}
