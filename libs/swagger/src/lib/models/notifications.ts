import { ApiProperty } from '@nestjs/swagger';
import { Notification } from '@tf2-automatic/bptf-manager-data';

export class NotificationModel implements Notification {
  @ApiProperty({
    description: 'The notification ID',
  })
  id!: string;

  @ApiProperty({
    description: 'The SteamID64 of the user that owns the notification',
  })
  steamid!: string;

  @ApiProperty({
    description: 'The unix timestamp of when the notification was last moved',
  })
  lastMoved!: number;

  @ApiProperty({
    description: 'The type of the notification',
  })
  type!: number;

  @ApiProperty({
    description: 'The bundle of the notification (if any)',
  })
  bundle?: unknown;

  @ApiProperty({
    description: 'The contents of the notification',
  })
  contents!: {
    subject: string;
    message: string;
  };
}
