import { BadRequestException } from '@nestjs/common';
import { ETradeOfferState } from 'steam-tradeoffer-manager';
import SteamID from 'steamid';
import { EscrowService } from './escrow.service';

const DAY = 24 * 60 * 60;

const hold = (seconds?: unknown) => ({ escrow_end_duration_seconds: seconds });

describe('EscrowService', () => {
  const steamid = new SteamID('76561198120070906');

  let offer: object;
  let apiCall: jest.Mock;
  let isFriend: jest.Mock;
  let assertNotSelf: jest.Mock;
  let getUserDetails: jest.Mock;
  let service: EscrowService;

  beforeEach(() => {
    offer = {
      isOurOffer: false,
      partner: steamid,
      state: ETradeOfferState.Active,
    };
    apiCall = jest.fn();
    isFriend = jest.fn().mockResolvedValue(true);
    assertNotSelf = jest.fn();
    // The trade offer page answers 7 days, so tests can see which one was used
    getUserDetails = jest
      .fn()
      .mockResolvedValue({ me: { escrowDays: 0 }, them: { escrowDays: 7 } });

    service = new EscrowService(
      {
        getManager: () => ({ _apiCall: apiCall, createOffer: () => ({}) }),
      } as never,
      { isFriend } as never,
      {
        getActualOffer: jest.fn(() => Promise.resolve(offer)),
        getUserDetails,
        assertNotSelf,
      } as never,
    );
  });

  const respond = (response: unknown) =>
    apiCall.mockImplementation((_method, _name, _version, _input, callback) =>
      callback(null, { response }),
    );

  it('uses the longest hold from the WebAPI, rounded up to days', async () => {
    respond({
      my_escrow: hold(0),
      their_escrow: hold(14 * DAY + 1),
      both_escrow: hold(14 * DAY + 1),
    });

    await expect(service.getEscrowDuration(steamid, 'token')).resolves.toBe(15);
    expect(apiCall).toHaveBeenCalledWith(
      'GET',
      'GetTradeHoldDurations',
      1,
      {
        steamid_target: steamid.getSteamID64(),
        trade_offer_access_token: 'token',
      },
      expect.any(Function),
    );
    expect(getUserDetails).not.toHaveBeenCalled();
  });

  it('answers 0 days when both sides have no hold', async () => {
    respond({ my_escrow: hold(0), their_escrow: hold(0) });

    await expect(service.getEscrowDuration(steamid)).resolves.toBe(0);
    expect(apiCall.mock.calls[0][3]).toEqual({
      steamid_target: steamid.getSteamID64(),
    });
  });

  it.each([
    undefined,
    {},
    { my_escrow: hold(0) },
    { their_escrow: hold(0) },
    { my_escrow: hold(0), their_escrow: {} },
    { my_escrow: hold(0), their_escrow: hold('0') },
    { my_escrow: hold(0), their_escrow: hold(-1) },
    { my_escrow: hold(0), their_escrow: hold(0), both_escrow: {} },
  ])('uses the trade offer page for the response %j', async (response) => {
    respond(response);

    await expect(service.getEscrowDuration(steamid, 'token')).resolves.toBe(7);
  });

  it('uses the trade offer page when the WebAPI fails', async () => {
    apiCall.mockImplementation((_method, _name, _version, _input, callback) =>
      callback(new Error('HTTP error 500')),
    );

    await expect(service.getEscrowDuration(steamid, 'token')).resolves.toBe(7);
  });

  it('uses the trade offer page when the WebAPI is slow', async () => {
    jest.useFakeTimers();

    const result = service.getEscrowDuration(steamid, 'token');
    await jest.advanceTimersByTimeAsync(3000);

    await expect(result).resolves.toBe(7);
    jest.useRealTimers();
  });

  it('uses the trade offer page for an offer without a token', async () => {
    await expect(
      service.getEscrowDuration(steamid, undefined, '1'),
    ).resolves.toBe(7);
    expect(apiCall).not.toHaveBeenCalled();
  });

  it.each([
    [{ isOurOffer: true }, 'Offer was made by us'],
    [
      { partner: new SteamID('76561198000000001') },
      'Partner steamid does not match provided steamid',
    ],
    [{ state: ETradeOfferState.Declined }, 'Offer is no longer active'],
  ])('checks the offer before the WebAPI: %#', async (change, message) => {
    Object.assign(offer, change);

    await expect(
      service.getEscrowDuration(steamid, 'token', '1'),
    ).rejects.toThrow(message);
    expect(apiCall).not.toHaveBeenCalled();
  });

  it('rejects the bot itself before the WebAPI', async () => {
    assertNotSelf.mockImplementation(() => {
      throw new BadRequestException();
    });

    await expect(
      service.getEscrowDuration(steamid, 'token'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(apiCall).not.toHaveBeenCalled();
  });
});
