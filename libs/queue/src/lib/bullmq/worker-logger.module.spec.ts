import { BullModule, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AxiosError, AxiosHeaders } from 'axios';
import { Queue, UnrecoverableError, Worker } from 'bullmq';
import { EventEmitter } from 'events';
import { inspect } from 'util';
import { CustomError, CustomUnrecoverableError } from './errors';
import { WorkerLoggerModule } from './worker-logger.module';

const workers: EventEmitter[] = [];

class FakeWorker extends EventEmitter {
  constructor() {
    super();
    workers.push(this);
  }
}

// Replaces the classes that connect to Redis
BullModule.workerClass = FakeWorker as unknown as typeof Worker;
BullModule.queueClass = class {} as unknown as typeof Queue;

@Processor('test')
class TestProcessor extends WorkerHost {
  async process(): Promise<void> {
    return;
  }
}

function axiosError(response?: { status: number; data: unknown }) {
  const config = { headers: new AxiosHeaders({ 'X-Auth-Token': 'secret' }) };
  const err = new AxiosError('Request failed', 'ECONNREFUSED', config);
  if (response) {
    err.response = { ...response, statusText: '', headers: {}, config };
  }
  return err;
}

function tooOld(cause: Error) {
  return Object.assign(new UnrecoverableError('Job is too old'), { cause });
}

describe('WorkerLoggerModule', () => {
  let print: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let worker: EventEmitter;

  beforeEach(async () => {
    print = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    workers.length = 0;
    const moduleRef = await Test.createTestingModule({
      imports: [
        BullModule.forRoot({
          connection: {},
          extraOptions: { manualRegistration: true },
        }),
        BullModule.registerQueue({ name: 'test' }),
        WorkerLoggerModule,
      ],
      providers: [
        TestProcessor,
        { provide: 'alias', useExisting: TestProcessor },
      ],
    }).compile();
    await moduleRef.init();
    worker = workers[0];
  });

  afterEach(() => jest.restoreAllMocks());

  it('creates and logs each worker once', () => {
    expect(workers).toHaveLength(1);
    expect(worker.listenerCount('failed')).toBe(1);
    expect(worker.listenerCount('error')).toBe(1);
  });

  it('prints worker errors', () => {
    const err = new Error('Connection lost');
    worker.emit('error', err);
    expect(print).toHaveBeenCalledWith(err);
  });

  it('prints an unexpected error with its stack', () => {
    const err = new TypeError('x is undefined');
    worker.emit('failed', { id: '1' }, err);
    expect(warn).toHaveBeenCalledWith('Failed job 1: x is undefined');
    expect(print).toHaveBeenCalledWith(err);
  });

  it('only logs the message when the job was failed on purpose', () => {
    worker.emit('failed', { id: '1' }, new UnrecoverableError('No token'));
    expect(warn).toHaveBeenCalledWith('Failed job 1: No token');
    expect(print).not.toHaveBeenCalled();
  });

  it('prints the cause of a job that was failed on purpose', () => {
    const cause = new TypeError('x is undefined');
    worker.emit('failed', { id: '1' }, tooOld(cause));
    expect(print).toHaveBeenCalledWith(cause);
  });

  it.each([CustomError, CustomUnrecoverableError])(
    'prints the response of %p',
    (type) => {
      worker.emit('failed', { id: '1' }, new type('Boom', { message: 'Hi' }));
      expect(print).toHaveBeenCalledWith({ message: 'Hi' });
    },
  );

  it.each([
    [axiosError({ status: 500, data: 'Oops' }), [500, 'Oops']],
    [axiosError(), ['ECONNREFUSED', undefined]],
    [tooOld(axiosError()), ['ECONNREFUSED', undefined]],
  ])('prints a request error without its headers', (err, expected) => {
    worker.emit('failed', { id: '1' }, err);
    expect(print).toHaveBeenCalledWith(...expected);
    expect(inspect(print.mock.calls, { depth: null })).not.toContain('secret');
  });

  it('logs a stalled job that no longer exists', () => {
    worker.emit('failed', undefined, new UnrecoverableError('Stalled'));
    expect(warn).toHaveBeenCalledWith('Failed job undefined: Stalled');
  });
});
