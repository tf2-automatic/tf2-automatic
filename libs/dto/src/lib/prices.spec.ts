import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Utils } from '@tf2-automatic/tf2-format';
import { SavePriceDto } from './prices';

describe('SavePriceDto', () => {
  const skin = { defindex: 15000, paintkit: 1, wear: 2 };

  async function isValid(item: object): Promise<boolean> {
    const dto = plainToInstance(SavePriceDto, {
      item,
      buy: { keys: 1, halfScrap: 0 },
    });
    return (await validate(dto)).length === 0;
  }

  it.each([
    ['a strange skin', { ...skin, quality: 11 }],
    ['a strange decorated skin', { ...skin, quality: 15, elevated: true }],
    ['an unusual skin', { ...skin, quality: 5, effect: 701 }],
    ['a strange item with only a wear', { defindex: 1, quality: 11, wear: 2 }],
  ])('accepts %s before and after canonicalize', async (_, item) => {
    const canonical = { ...item };
    Utils.canonicalize(canonical);

    expect(canonical.quality).toBe(-1);
    await expect(isValid(item)).resolves.toBe(true);
    await expect(isValid(canonical)).resolves.toBe(true);
  });

  it.each([
    ['a plain skin with quality -1', { ...skin, quality: -1 }],
    [
      'a strange hat with quality -1',
      { defindex: 1, quality: -1, elevated: true },
    ],
    [
      'a strange skin with quality -2',
      { ...skin, quality: -2, elevated: true },
    ],
    ['a strange skin without a quality', { ...skin, elevated: true }],
    ['an item with quality 0', { defindex: 1, quality: 0 }],
  ])('rejects %s', async (_, item) => {
    await expect(isValid(item)).resolves.toBe(false);
  });
});
