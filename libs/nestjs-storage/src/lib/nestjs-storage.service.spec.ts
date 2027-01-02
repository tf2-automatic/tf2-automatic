import { Test, TestingModule } from '@nestjs/testing';
import { NestStorageService } from './nestjs-storage.service';

describe('NestStorageService', () => {
  let service: NestStorageService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: NestStorageService,
          useValue: {},
        },
      ],
    }).compile();

    service = module.get<NestStorageService>(NestStorageService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});

describe('NestStorageService concurrency', () => {
  it('limits concurrent reads to readConcurrency', async () => {
    const service = new NestStorageService({
      type: 'local',
      directory: '',
      readConcurrency: 4,
      writeConcurrency: 1,
    });

    let active = 0;
    let peak = 0;
    jest.spyOn(service.getEngine(), 'read').mockImplementation(async () => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return null;
    });

    await Promise.all(
      Array.from({ length: 50 }, (_, i) => service.read(`file_${i}`)),
    );

    expect(peak).toBe(4);
  });
});

describe('NestStorageService queued writes', () => {
  it('does not fail a queued write when the write before it fails', async () => {
    const service = new NestStorageService({
      type: 'local',
      directory: '',
      readConcurrency: 1,
      writeConcurrency: 1,
    });

    const write = jest
      .spyOn(service.getEngine(), 'write')
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValue(true);

    const first = service.write('file', 'old');
    const second = service.write('file', 'new');

    await expect(first).rejects.toThrow('disk full');
    await expect(second).resolves.toBe(true);
    expect(write).toHaveBeenLastCalledWith('file', 'new');
  });
});

describe('NestStorageService failed reads', () => {
  it('only gives the error of a failed read to the caller', async () => {
    const service = new NestStorageService({
      type: 'local',
      directory: '',
      readConcurrency: 1,
      writeConcurrency: 1,
    });

    jest
      .spyOn(service.getEngine(), 'read')
      .mockRejectedValueOnce(new Error('read failed'))
      .mockResolvedValue('data');

    await expect(service.read('file')).rejects.toThrow('read failed');
    // Jest fails the test if a rejection has no handler by now
    await new Promise((resolve) => setImmediate(resolve));

    await expect(service.read('file')).resolves.toBe('data');
  });
});
