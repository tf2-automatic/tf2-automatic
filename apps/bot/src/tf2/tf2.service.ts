import {
  BadRequestException,
  Injectable,
  OnApplicationShutdown,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { BotService } from '../bot/bot.service';
import TeamFortress2 from 'tf2';
import {
  CraftResult,
  SortBackpackTypes,
  TF2Account,
  TF2GainedEvent,
  TF2Item,
  TF2LostEvent,
  TF2SchemaEvent,
  TF2_GAINED_EVENT,
  TF2_LOST_EVENT,
  TF2_SCHEMA_EVENT,
} from '@tf2-automatic/bot-data';
import fastq from 'fastq';
import type { queueAsPromised } from 'fastq';
import { waitForEvent } from '@tf2-automatic/utils';
import { EventsService } from '../events/events.service';
import { CraftDto, SortBackpackDto } from '@tf2-automatic/dto';

const EVENT_TIMEOUT_MS = 10000;
const GC_DISCONNECTED = {
  event: 'disconnectedFromGC',
  error: 'Disconnected from GC',
};

enum TaskType {
  Craft = 'CRAFT',
  Use = 'USE',
  Delete = 'DELETE',
  Sort = 'SORT',
  Refresh = 'REFRESH',
  Backpack = 'BACKPACK',
}

type Task =
  CraftTask | UseTask | DeleteTask | SortTask | RefreshTask | BackpackTask;

type BaseTask = {
  type: TaskType;
};

type CraftTask = BaseTask & {
  type: TaskType.Craft;
  craft: CraftDto;
};

type UseTask = BaseTask & {
  type: TaskType.Use;
  assetid: string;
};

type DeleteTask = BaseTask & {
  type: TaskType.Delete;
  assetid: string;
};

type SortTask = BaseTask & {
  type: TaskType.Sort;
  sort: SortBackpackTypes;
};

type RefreshTask = BaseTask & {
  type: TaskType.Refresh;
};

type BackpackTask = BaseTask & {
  type: TaskType.Backpack;
};

class ItemNotInBackpackException extends BadRequestException {
  constructor(assetid: string) {
    super('Item is not in backpack (assetid: ' + assetid + ')');
  }
}

@Injectable()
export class TF2Service implements OnApplicationShutdown {
  private readonly logger = new Logger(TF2Service.name);

  private readonly client = this.botService.getClient();
  private readonly tf2 = new TeamFortress2(this.client);

  private readonly queue: queueAsPromised<Task> = fastq.promise(
    this.process.bind(this),
    1,
  );

  private account: TF2Account | null = null;

  private reconnectTimeout: NodeJS.Timeout | null = null;
  private refreshQueued = false;
  private manuallyDisconnectedFromGC = false;
  // The old backpack stays in memory when item updates stop
  private backpackOutdated = false;
  private backpackPromise: Promise<void> | null = null;

  constructor(
    private readonly botService: BotService,
    private readonly eventsService: EventsService,
  ) {
    this.botService.joinGame(440);

    this.tf2.on('connectedToGC', () => {
      this.logger.debug('Connected to GC');
    });

    this.tf2.on('disconnectedFromGC', () => {
      this.logger.debug('Disconnected from GC');
      this.backpackOutdated = true;
    });

    this.tf2.on('backpackLoaded', () => {
      this.backpackOutdated = false;
    });

    this.client.on('appQuit', (appid) => {
      if (appid !== 440) {
        return;
      }

      if (this.manuallyDisconnectedFromGC) {
        // Add timeout to give Steam some time before we open the app again
        setTimeout(() => {
          this.manuallyDisconnectedFromGC = false;
          this.botService.joinGame(440);
        }, 1000);
      } else {
        this.backpackOutdated = true;
      }
    });

    this.tf2.on('accountLoaded', () => {
      this.logger.debug('Account loaded');
      this.accountLoaded();
    });

    this.tf2.on('accountUpdate', () => {
      this.logger.debug('Account update');
      this.accountLoaded();
    });

    this.tf2.on('itemAcquired', (item) => {
      this.refreshInventory();

      this.eventsService
        .publish(TF2_GAINED_EVENT, item satisfies TF2GainedEvent['data'])
        .catch(() => {
          // Ignore error
        });
    });

    this.tf2.on('itemRemoved', (item) => {
      this.refreshInventory();

      // The gc emits null for items missing from its cache
      if (!item) {
        return;
      }

      this.eventsService
        .publish(TF2_LOST_EVENT, item satisfies TF2LostEvent['data'])
        .catch(() => {
          // Ignore error
        });
    });

    this.tf2.on('itemSchema', (version: string, itemsGameUrl: string) => {
      this.eventsService
        .publish(TF2_SCHEMA_EVENT, {
          version,
          itemsGameUrl,
        } satisfies TF2SchemaEvent['data'])
        .catch(() => {
          // Ignore error
        });
    });
  }

  // tf2 has no event for this if there is no GC session
  @OnEvent('bot.disconnected')
  handleBotDisconnected(): void {
    // The appQuit of a refresh may never come, and must not block later joins
    this.manuallyDisconnectedFromGC = false;
    this.backpackOutdated = true;
  }

  private refreshInventory(): void {
    if (this.reconnectTimeout !== null) {
      clearTimeout(this.reconnectTimeout);
    }

    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;

      if (this.refreshQueued) {
        return;
      }

      // Queued so the GC is never disconnected in the middle of a task
      this.refreshQueued = true;
      this.queue.push({ type: TaskType.Refresh }).catch((err) => {
        this.logger.warn('Failed to refresh inventory: ' + err.message);
      });
    }, 10000);
  }

  private async processRefresh(): Promise<void> {
    this.refreshQueued = false;
    this.logger.debug('Reconnecting to GC to refresh inventory');

    // Ignore a backpack that arrives before the game is joined again
    const loaded = this.waitForEvent(
      'backpackLoaded',
      () => !this.manuallyDisconnectedFromGC,
    );
    this.manuallyDisconnectedFromGC = true;
    this.botService.exitGame(440);
    await loaded.catch((err) => {
      this.backpackOutdated = true;
      throw err;
    });
  }

  private async process(task: Task): Promise<unknown> {
    this.logger.debug('Processing task: ' + task.type);

    if (task.type === TaskType.Backpack) {
      // TF2 can be removed from the games while the task is queued
      this.assertTF2Wanted();
    }

    await this.connectToGC();
    if (task.type !== TaskType.Refresh) {
      // A refresh loads a new backpack itself
      await this.waitForBackpack();
    }

    switch (task.type) {
      case TaskType.Craft:
        return this.processCraft(task.craft);
      case TaskType.Use:
        return this.processUseItem(task.assetid);
      case TaskType.Delete:
        return this.processDeleteItem(task.assetid);
      case TaskType.Sort:
        return this.processSortBackpack(task.sort);
      case TaskType.Refresh:
        return this.processRefresh();
      case TaskType.Backpack:
        // The backpack is already loaded at this point
        return;
      default:
        // @ts-expect-error Gives compile-time error if not all task types are handled.
        throw new Error('Unknown task type: ' + task.type);
    }
  }

  private enqueue<T extends (...args: never[]) => unknown>(
    task: Task,
  ): ReturnType<T> {
    return this.queue.push(task) as ReturnType<T>;
  }

  craft(craft: CraftDto): Promise<CraftResult> {
    const task: CraftTask = {
      type: TaskType.Craft,
      craft,
    };
    return this.enqueue<TF2Service['processCraft']>(task);
  }

  private processCraft(craft: CraftDto): Promise<CraftResult> {
    this.logger.debug(
      'Crafting items (recipe: ' +
        craft.recipe +
        ', assetids: [' +
        craft.assetids.join(', ') +
        '])',
    );

    craft.assetids.forEach((assetid) => {
      if (!this.isItemInBackpack(assetid)) {
        throw new ItemNotInBackpackException(assetid);
      }
    });

    this.tf2.craft(craft.assetids, craft.recipe);

    return this.waitForEvent('craftingComplete').then(
      ([recipe, assetids]: [number, string[]]) => {
        this.logger.debug(
          'Crafting complete (recipe: ' +
            recipe +
            ', assetids: [' +
            assetids.join(', ') +
            '])',
        );
        return {
          recipe,
          assetids,
        };
      },
    );
  }

  useItem(assetid: string): Promise<void> {
    const task: UseTask = {
      type: TaskType.Use,
      assetid,
    };

    return this.enqueue<TF2Service['processUseItem']>(task);
  }

  private processUseItem(assetid: string): Promise<void> {
    this.logger.debug('Using item (assetid: ' + assetid + ')');

    if (!this.isItemInBackpack(assetid)) {
      throw new ItemNotInBackpackException(assetid);
    }

    this.tf2.useItem(assetid);

    return this.waitForEvent('itemRemoved', ([item]) => {
      return item?.id == assetid;
    }).then(() => {
      this.logger.debug('Item used (assetid: ' + assetid + ')');
    });
  }

  deleteItem(assetid: string): Promise<void> {
    const task: DeleteTask = {
      type: TaskType.Delete,
      assetid,
    };

    return this.enqueue<TF2Service['processDeleteItem']>(task);
  }

  private processDeleteItem(assetid: string): Promise<void> {
    this.logger.debug('Deleting item (assetid: ' + assetid + ')');

    if (!this.isItemInBackpack(assetid)) {
      throw new ItemNotInBackpackException(assetid);
    }

    this.tf2.deleteItem(assetid);

    return this.waitForEvent('itemRemoved', ([item]) => {
      return item?.id == assetid;
    }).then(() => {
      this.logger.debug('Item deleted (assetid: ' + assetid + ')');
    });
  }

  sortBackpack(sort: SortBackpackDto): Promise<void> {
    const task: SortTask = {
      type: TaskType.Sort,
      sort: sort.sort,
    };

    return this.enqueue<TF2Service['processSortBackpack']>(task);
  }

  async getBackpack(): Promise<TF2Item[]> {
    if (!this.isBackpackLoaded()) {
      this.assertTF2Wanted();

      // Without this, each request waits for its own timeout when TF2 is down
      if (this.backpackPromise === null) {
        this.backpackPromise = this.loadBackpack();
      }

      await this.backpackPromise;
    }

    return this.getLoadedBackpack();
  }

  private async loadBackpack(): Promise<void> {
    try {
      await this.queue.push({ type: TaskType.Backpack });
    } catch (err) {
      throw new ServiceUnavailableException(
        'Backpack not loaded: ' + err.message,
      );
    } finally {
      this.backpackPromise = null;
    }
  }

  private assertTF2Wanted(): void {
    if (!this.botService.isGameWanted(440)) {
      throw new ServiceUnavailableException('Not playing TF2');
    }
  }

  private isBackpackLoaded(): boolean {
    return this.tf2.backpack !== undefined && !this.backpackOutdated;
  }

  private getLoadedBackpack(): TF2Item[] {
    if (!this.isBackpackLoaded()) {
      throw new ServiceUnavailableException('Backpack not loaded');
    }

    return this.tf2.backpack as TF2Item[];
  }

  private async processSortBackpack(sort: SortBackpackTypes): Promise<void> {
    this.logger.debug(`Sorting backpack (type: ${sort})`);

    this.tf2.sortBackpack(sort);

    await this.waitForNoEvent('itemChanged', 1000);
    this.logger.debug('Backpack sorted');
  }

  onApplicationShutdown(): void {
    this.tf2.removeAllListeners();
  }

  private accountLoaded(): void {
    this.account = {
      isPremium: this.tf2.premium,
      backpackSlots: this.tf2.backpackSlots,
    };
  }

  async connectToGC(): Promise<void> {
    // A late welcome can start a session after TF2 was closed
    const connected = this.tf2.haveGCSession && this.isPlayingTF2();

    // A refresh that is leaving the game joins again itself
    if (!connected && !this.manuallyDisconnectedFromGC) {
      // Steam ignores the join while another session plays, so always send it
      const joining = this.botService.joinGame(440);

      if (!joining) {
        throw new ServiceUnavailableException('Not playing TF2');
      }
    }

    if (this.tf2.haveGCSession) {
      // Already connected
      return;
    }

    await this.waitForEvent('connectedToGC');
  }

  isPlayingTF2(): boolean {
    // @ts-expect-error This is a private property
    return (this.client._playingAppIds as number[]).some((game) => game == 440);
  }

  private isItemInBackpack(assetid: string): boolean {
    return this.getLoadedBackpack().some((item) => item.id === assetid);
  }

  private async waitForBackpack(): Promise<void> {
    // The listener in the constructor sees a backpack that loads while connecting
    if (!this.isBackpackLoaded()) {
      await this.waitForEvent('backpackLoaded').catch((err) => {
        if (this.tf2.haveGCSession) {
          // Reconnect to the GC to make it send the backpack
          this.refreshInventory();
        }

        throw err;
      });
    }
  }

  async getAccount(): Promise<TF2Account> {
    if (this.account == null) {
      await this.connectToGC();
      await this.waitForEvent('accountLoaded').then(() => {
        this.accountLoaded();
      });
    }

    // This is magical
    return this.account as NonNullable<typeof this.account>;
  }

  /**
   * Waits for no event to be emitted for a certain amount of time
   * @param filter Filter events based on the arguments array
   * @throws Error if disconnected from GC
   */
  private waitForNoEvent(
    eventName: string,
    timeoutDuration: number,
    filter?: (...args) => boolean,
  ): Promise<void> {
    return waitForEvent(this.tf2, eventName, {
      filter: filter && ((...args) => filter(args)),
      timeout: timeoutDuration,
      rejectOn: GC_DISCONNECTED,
      quiet: true,
    }).then(() => undefined);
  }

  /**
   * Waits for an event to be emitted
   * @returns The arguments of the event
   * @throws Error if the event is not emitted within the timeout
   * @throws Error if disconnected from GC
   */
  private waitForEvent(
    eventName: string,
    filter?: (...args) => boolean,
  ): Promise<unknown[]> {
    return waitForEvent(this.tf2, eventName, {
      filter: filter && ((...args) => filter(args)),
      timeout: EVENT_TIMEOUT_MS,
      rejectOn: GC_DISCONNECTED,
    });
  }
}
