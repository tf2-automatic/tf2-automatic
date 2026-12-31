import { OnWorkerEvent, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import { CustomError, CustomUnrecoverableError } from './errors';

// Logs worker errors and failed jobs the same way for every worker
export abstract class LoggingWorkerHost<
  WorkerType extends Worker = Worker,
> extends WorkerHost<WorkerType> {
  readonly logger = new Logger(this.constructor.name);

  @OnWorkerEvent('error')
  protected onError(err: Error): void {
    this.logger.error('Error in worker');
    console.error(err);
  }

  @OnWorkerEvent('failed')
  protected onFailed(job: Job | undefined, err: Error): void {
    this.logger.warn(`Failed job ${job?.id}: ${err.message}`);
    this.logErrorDetails(err);
  }

  protected logErrorDetails(err: unknown): void {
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
    }
  }
}
