import { Logger } from '@nestjs/common';
import { AxiosError, AxiosHeaders } from 'axios';
import { Job, UnrecoverableError } from 'bullmq';
import { inspect } from 'util';
import { CustomError, CustomUnrecoverableError } from './errors';
import { LoggingWorkerHost } from './logging-worker-host';

class TestProcessor extends LoggingWorkerHost {
  async process(): Promise<void> {
    return;
  }

  fail(err: Error, job?: Job): void {
    this.onFailed(job, err);
  }
}

const job = { id: '1' } as Job;

function axiosError(response?: { status: number; data: unknown }) {
  const config = { headers: new AxiosHeaders({ 'X-Auth-Token': 'secret' }) };
  const err = new AxiosError('Request failed', 'ECONNREFUSED', config);
  if (response) {
    err.response = { ...response, statusText: '', headers: {}, config };
  }
  return err;
}

describe('LoggingWorkerHost', () => {
  let print: jest.SpyInstance;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    print = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('prints an unexpected error with its stack', () => {
    const err = new TypeError('x is undefined');
    new TestProcessor().fail(err, job);
    expect(warn).toHaveBeenCalledWith('Failed job 1: x is undefined');
    expect(print).toHaveBeenCalledWith(err);
  });

  it('only prints the message when the job was failed on purpose', () => {
    new TestProcessor().fail(new UnrecoverableError('Job is too old'), job);
    expect(warn).toHaveBeenCalledWith('Failed job 1: Job is too old');
    expect(print).not.toHaveBeenCalled();
  });

  it.each([CustomError, CustomUnrecoverableError])(
    'prints the response of %p',
    (type) => {
      new TestProcessor().fail(new type('Boom', { message: 'Details' }), job);
      expect(print).toHaveBeenCalledWith({ message: 'Details' });
    },
  );

  it.each([
    [axiosError({ status: 500, data: 'Oops' }), [500, 'Oops']],
    [axiosError(), ['ECONNREFUSED', undefined]],
  ])('prints a request error without its headers', (err, expected) => {
    new TestProcessor().fail(err, job);
    expect(print).toHaveBeenCalledWith(...expected);
    expect(inspect(print.mock.calls, { depth: null })).not.toContain('secret');
  });

  it('logs a stalled job that no longer exists', () => {
    new TestProcessor().fail(new UnrecoverableError('Stalled'));
    expect(warn).toHaveBeenCalledWith('Failed job undefined: Stalled');
  });
});
