import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { FetchInventoryDto } from './inventories';

describe('FetchInventoryDto', () => {
  const parse = (query: object) => {
    const dto = plainToInstance(FetchInventoryDto, query);
    return { dto, errors: validateSync(dto).map((err) => err.property) };
  };

  it('parses the query', () => {
    expect(
      parse({ useCache: 'false', ttl: '-1', extract: 'paint' }),
    ).toMatchObject({
      dto: { useCache: false, ttl: -1, extract: ['paint'] },
      errors: [],
    });
    expect(parse({})).toMatchObject({ dto: { extract: [] }, errors: [] });
  });

  it('rejects invalid values', () => {
    expect(parse({ useCache: 'abc', ttl: '-2' }).errors).toEqual([
      'useCache',
      'ttl',
    ]);
  });
});
