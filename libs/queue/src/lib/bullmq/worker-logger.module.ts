import { BullRegistrar, WorkerHost } from '@nestjs/bullmq';
import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';
import { isAxiosError } from 'axios';
import { UnrecoverableError } from 'bullmq';
import { CustomError, CustomUnrecoverableError } from './errors';

// Creates the workers and logs their errors and failed jobs.
// BullModule must use manualRegistration, or the workers are created twice.
@Module({ imports: [DiscoveryModule] })
export class WorkerLoggerModule implements OnModuleInit {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly registrar: BullRegistrar,
  ) {}

  onModuleInit(): void {
    this.registrar.register();

    // The same instance can be provided more than once
    const hosts = new Set<WorkerHost>(
      this.discovery
        .getProviders()
        .map((wrapper) => wrapper.instance)
        .filter((instance) => instance instanceof WorkerHost),
    );

    for (const host of hosts) {
      const logger = new Logger(host.constructor.name);

      host.worker.on('error', (err) => {
        logger.error('Error in worker');
        console.error(err);
      });

      host.worker.on('failed', (job, err) => {
        logger.warn(`Failed job ${job?.id}: ${err.message}`);
        printErrorDetails(err);
      });
    }
  }
}

function printErrorDetails(err: unknown): void {
  if (isAxiosError(err)) {
    // The error itself contains the request headers, which can hold a token
    console.error(err.response?.status ?? err.code, err.response?.data);
  } else if (
    err instanceof CustomError ||
    err instanceof CustomUnrecoverableError
  ) {
    console.error(err.response);
  } else if (!(err instanceof UnrecoverableError)) {
    // The message alone does not show where the error comes from
    console.error(err);
  } else if (err.cause !== undefined) {
    printErrorDetails(err.cause);
  }
}
