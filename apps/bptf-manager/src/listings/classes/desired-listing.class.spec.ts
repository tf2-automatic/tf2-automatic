import { ListingError } from '@tf2-automatic/bptf-manager-data';
import { DesiredListing } from './desired-listing.class';
import SteamID from 'steamid';

function createDesired(): DesiredListing {
  return new DesiredListing(
    new SteamID('76561198120070906'),
    {
      currencies: {
        keys: 0,
        metal: 0,
      },
    },
    0,
  );
}

describe('DesiredListing', () => {
  it('should update values using setters', () => {
    const desired = createDesired();

    desired.setID('1234');
    desired.setPriority(1);
    desired.setError(ListingError.Unknown);
    desired.setLastAttemptedAt(1);

    expect(desired.getID()).toBe('1234');
    expect(desired.getPriority()).toBe(1);
    expect(desired.getError()).toBe(ListingError.Unknown);
    expect(desired.getLastAttemptedAt()).toBe(1);
  });

  it('should return undefined for unset values', () => {
    const desired = createDesired();

    expect(desired.getID()).toBeNull();
    expect(desired.getPriority()).toBeUndefined();
    expect(desired.getError()).toBeUndefined();
    expect(desired.getLastAttemptedAt()).toBeUndefined();
  });

  it('should work with toJSON', () => {
    const desired = createDesired();

    expect(desired.toJSON()).toEqual({
      id: null,
      hash: '323217f643c3e3f1fe7532e72ac01bb0748c97be',
      steamid64: '76561198120070906',
      listing: {
        currencies: {
          keys: 0,
          metal: 0,
        },
      },
      priority: undefined,
      error: undefined,
      lastAttemptedAt: undefined,
      updatedAt: 0,
    });
  });

  it.each([
    ['nothing', {}, false, false],
    ['the price', { currencies: { keys: 2 } }, true, false],
    ['the details', { details: 'new' }, true, false],
    ['the quantity', { item: { defindex: 5021, quantity: 2 } }, true, true],
  ])('compares listings when %s changed', (_, change, different, recreate) => {
    const create = (changes: object) =>
      new DesiredListing(
        new SteamID('76561198120070906'),
        {
          item: { defindex: 5021 },
          currencies: { keys: 1 },
          ...changes,
        } as never,
        0,
      );

    const before = create({});
    const after = create(change);

    expect(after.isDifferent(before)).toBe(different);
    expect(after.needsRecreate(before)).toBe(recreate);
  });
});
