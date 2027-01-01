import { AxiosError, AxiosHeaders } from 'axios';
import { DelayedError, UnrecoverableError } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { AsyncLocalStorage } from 'async_hooks';
import { CustomWorkerHost } from './processor';
import { DelaysOfflineBotJobs } from './offline-bot-jobs.service';
import {
  CustomError,
  CustomHttpException,
  CustomUnrecoverableError,
  DelayJobError,
} from './errors';
import type { CustomJob, JobData } from './types';

type TestJobData = JobData<unknown>;

class TestProcessor extends CustomWorkerHost<TestJobData> {
  readonly failures: unknown[] = [];

  constructor(private readonly thrown?: unknown) {
    super(new ClsService(new AsyncLocalStorage()));
  }

  async processJob(): Promise<unknown> {
    if (this.thrown !== undefined) {
      throw this.thrown;
    }

    return 'ok';
  }

  override async onJobFailed(
    job: CustomJob<TestJobData>,
    err: unknown,
  ): Promise<void> {
    this.failures.push(err);
  }
}

const offlineBotStatus = { isBotOffline: async () => true };

function makeJob(overrides: Partial<CustomJob<TestJobData>> = {}) {
  return {
    id: '1',
    timestamp: Date.now(),
    attemptsMade: 0,
    data: { metadata: {}, state: {}, options: {} },
    ...overrides,
  } as CustomJob<TestJobData>;
}

function axios404() {
  const err = new AxiosError('Request failed');
  err.response = {
    status: 404,
    statusText: 'Not Found',
    data: { message: 'Not found', statusCode: 404 },
    headers: {},
    config: { headers: new AxiosHeaders() },
  };
  return err;
}

describe('CustomWorkerHost', () => {
  it('runs the job with the user agent and timestamp in the context', async () => {
    const cls = new ClsService(new AsyncLocalStorage());

    class ContextProcessor extends CustomWorkerHost<TestJobData> {
      constructor() {
        super(cls);
      }

      async processJob(): Promise<unknown> {
        return [cls.get('userAgent'), typeof cls.get('timestamp')];
      }
    }

    const job = makeJob();
    job.data.metadata.userAgent = 'test';

    await expect(new ContextProcessor().process(job)).resolves.toEqual([
      'test',
      'number',
    ]);
  });

  it('calls onJobFailed for jobs that are too old to start', async () => {
    const processor = new TestProcessor();
    const spy = jest.spyOn(processor, 'processJob');

    await expect(
      processor.process(makeJob({ timestamp: Date.now() - 200000 })),
    ).rejects.toThrow('Job is too old');

    expect(spy).not.toHaveBeenCalled();
    expect(processor.failures).toHaveLength(1);
    expect(processor.failures[0]).toBeInstanceOf(UnrecoverableError);
  });

  it('uses the default maximum age of the processor unless the job has one', async () => {
    class LongProcessor extends TestProcessor {
      protected override readonly defaultMaxTime = 240000;
    }

    const processor = new LongProcessor();
    const job = makeJob({ timestamp: Date.now() - 200000 });
    await expect(processor.process(job)).resolves.toBe('ok');

    job.data.retry = { maxTime: 10000 };
    await expect(processor.process(job)).rejects.toThrow('Job is too old');
  });

  it('calls onJobFailed exactly once with the transformed 4xx error', async () => {
    const processor = new TestProcessor(axios404());

    await expect(processor.process(makeJob())).rejects.toThrow(
      CustomUnrecoverableError,
    );

    expect(processor.failures).toHaveLength(1);
    const err = processor.failures[0] as CustomUnrecoverableError;
    expect(err).toBeInstanceOf(CustomUnrecoverableError);
    expect(err.response).toEqual({ message: 'Not found', statusCode: 404 });
  });

  it('keeps a transient error retryable while the job is young', async () => {
    const processor = new TestProcessor(new Error('Bot not found'));

    await expect(processor.process(makeJob())).rejects.toThrow('Bot not found');

    expect(processor.failures).toHaveLength(1);
    expect(processor.failures[0]).not.toBeInstanceOf(UnrecoverableError);
  });

  it('retries a retryable 4xx http exception', async () => {
    const processor = new TestProcessor(
      new CustomHttpException('Bot not found', 404, true),
    );

    await expect(processor.process(makeJob())).rejects.toThrow('Bot not found');

    expect(processor.failures[0]).not.toBeInstanceOf(UnrecoverableError);
  });

  it('does not retry a 4xx http exception', async () => {
    const processor = new TestProcessor(
      new CustomHttpException('Bad request', 400),
    );

    await expect(processor.process(makeJob())).rejects.toThrow(
      CustomUnrecoverableError,
    );
  });

  it('reports that the job is too old instead of the last error', async () => {
    const processor = new TestProcessor(new Error('Bot not found'));

    // 90s old, next retry 60s out, past the 120s maxTime
    await expect(
      processor.process(
        makeJob({ timestamp: Date.now() - 90000, attemptsMade: 10 }),
      ),
    ).rejects.toThrow('Job is too old to be retried');

    expect(processor.failures).toHaveLength(1);
    const err = processor.failures[0] as UnrecoverableError;
    expect(err).toBeInstanceOf(UnrecoverableError);
    expect(err.message).toBe('Job is too old to be retried');
  });

  it('counts the failed attempt when it checks if the next retry is too late', async () => {
    const processor = new TestProcessor(new Error('Bot not found'));

    // 5s left, next retry at least 6.4s out
    await expect(
      processor.process(
        makeJob({ timestamp: Date.now() - 115000, attemptsMade: 3 }),
      ),
    ).rejects.toThrow('Job is too old to be retried');
  });

  it('keeps an unrecoverable error instead of rewriting it as too old', async () => {
    const processor = new TestProcessor(axios404());

    // 90s old, next retry 60s out, past the 120s maxTime
    await expect(
      processor.process(
        makeJob({ timestamp: Date.now() - 90000, attemptsMade: 10 }),
      ),
    ).rejects.toThrow('Upstream error: Not found (HTTP 404)');

    expect(processor.failures).toHaveLength(1);
    const err = processor.failures[0] as CustomUnrecoverableError;
    expect(err.response).toEqual({ message: 'Not found', statusCode: 404 });
  });

  it('does not let a failing onJobFailed mask the original error', async () => {
    const processor = new TestProcessor(new CustomError('Boom', {}));
    jest
      .spyOn(processor, 'onJobFailed')
      .mockRejectedValue(new Error('hook exploded'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(processor.process(makeJob())).rejects.toThrow(
      'Upstream error: Boom',
    );
  });

  it('does not call onJobFailed when the job succeeds', async () => {
    const processor = new TestProcessor();

    await expect(processor.process(makeJob())).resolves.toBe('ok');
    expect(processor.failures).toHaveLength(0);
  });

  it('delays a job without failing it', async () => {
    const processor = new TestProcessor(new DelayJobError('Limited', 30000));
    const moveToDelayed = jest.fn().mockResolvedValue(undefined);
    const before = Date.now();

    await expect(
      processor.process(makeJob({ moveToDelayed }), 'token'),
    ).rejects.toBeInstanceOf(DelayedError);

    expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'token');
    const until = moveToDelayed.mock.calls[0][0];
    expect(until).toBeGreaterThanOrEqual(before + 30000);
    expect(until).toBeLessThanOrEqual(Date.now() + 30000);
    expect(processor.failures).toHaveLength(0);
  });

  it('fails a job that is too old after the delay', async () => {
    const processor = new TestProcessor(new DelayJobError('Limited', 30000));
    const moveToDelayed = jest.fn();

    // 20s left
    await expect(
      processor.process(
        makeJob({ timestamp: Date.now() - 100000, moveToDelayed }),
        'token',
      ),
    ).rejects.toThrow('Job is too old to be retried');

    expect(moveToDelayed).not.toHaveBeenCalled();
    expect(processor.failures).toHaveLength(1);
  });

  it('delays a job for an offline bot without attempting it', async () => {
    @DelaysOfflineBotJobs()
    class DelayingProcessor extends TestProcessor {}

    const processor = new DelayingProcessor();
    Object.assign(processor, { botStatus: offlineBotStatus });
    const spy = jest.spyOn(processor, 'processJob');
    const warn = jest.spyOn(processor.logger, 'warn').mockImplementation();
    const log = jest.spyOn(processor.logger, 'log').mockImplementation();

    // The job is flagged the first time and already flagged the second time
    const runCommand = jest
      .fn()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(1);
    Object.defineProperty(processor, 'worker', {
      value: {
        toKey: (type: string) => 'bull:test:' + type,
        client: Promise.resolve({ runCommand }),
      },
    });

    const moveToDelayed = jest.fn().mockResolvedValue(undefined);
    const job = makeJob({ moveToDelayed });
    job.data.bot = '76561198120070906';

    for (let i = 0; i < 2; i++) {
      await expect(processor.process(job, 'token')).rejects.toBeInstanceOf(
        DelayedError,
      );
    }

    expect(spy).not.toHaveBeenCalled();
    expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'token');
    expect(runCommand).toHaveBeenCalledWith('sadd', [
      'bull:test:offline-bot:76561198120070906',
      '1',
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
    expect(processor.failures).toHaveLength(0);
  });

  it('does not delay jobs of processors without the decorator', async () => {
    const processor = new TestProcessor();
    Object.assign(processor, { botStatus: offlineBotStatus });

    const job = makeJob();
    job.data.bot = '76561198120070906';

    await expect(processor.process(job, 'token')).resolves.toBe('ok');
  });

  it('keeps the original error of a job that is too old to be retried', async () => {
    const err = new TypeError('x is undefined');
    const job = makeJob({ timestamp: Date.now() - 110000, attemptsMade: 10 });

    await expect(new TestProcessor(err).process(job)).rejects.toMatchObject({
      message: 'Job is too old to be retried',
      cause: err,
    });
  });
});
