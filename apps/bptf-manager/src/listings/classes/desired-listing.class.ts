import { AddListingDto } from '@tf2-automatic/dto';
import {
  ListingError,
  DesiredListing as DesiredListingInterface,
} from '@tf2-automatic/bptf-manager-data';
import hash from 'object-hash';
import SteamID from 'steamid';
import hashListing from '../utils/desired-listing-hash';

export class DesiredListing {
  private hash: string;
  private steamid: SteamID;
  private id: string | null = null;
  private listing: AddListingDto;
  private priority: number | undefined;
  private error: ListingError | undefined;
  private errorMessage: string | undefined;
  private lastAttemptedAt: number | undefined;
  private updatedAt: number;

  constructor(steamid: SteamID, listing: AddListingDto, updatedAt: number) {
    this.hash = hashListing(listing);
    this.steamid = steamid;
    this.listing = listing;
    this.updatedAt = updatedAt;
  }

  getHash(): string {
    return this.hash;
  }

  getSteamID(): SteamID {
    return this.steamid;
  }

  getID(): string | null {
    return this.id;
  }

  setID(id: string | null): this {
    this.id = id;

    return this;
  }

  getListing(): AddListingDto {
    return this.listing;
  }

  getPriority(): number | undefined {
    return this.priority;
  }

  setPriority(priority: number): this {
    this.priority = priority;

    return this;
  }

  getError(): ListingError | undefined {
    return this.error;
  }

  getErrorMessage(): string | undefined {
    return this.errorMessage;
  }

  setError(error: ListingError | undefined, message?: string): this {
    this.error = error;
    this.errorMessage = error === undefined ? undefined : message;

    return this;
  }

  getLastAttemptedAt(): number | undefined {
    return this.lastAttemptedAt;
  }

  setLastAttemptedAt(lastAttemptedAt: number): this {
    this.lastAttemptedAt = lastAttemptedAt;

    return this;
  }

  getUpdatedAt(): number {
    return this.updatedAt;
  }

  setUpdatedAt(updatedAt: number): this {
    this.updatedAt = updatedAt;

    return this;
  }

  isDifferent(other: DesiredListing): boolean {
    return (
      hash(this.listing, { respectType: false }) !==
      hash(other.listing, { respectType: false })
    );
  }

  // The quantity of a listing on backpack.tf can't be updated
  needsRecreate(other: DesiredListing): boolean {
    return (
      (this.listing.item?.quantity ?? 1) !== (other.listing.item?.quantity ?? 1)
    );
  }

  toJSON(): DesiredListingInterface {
    const listing: DesiredListingInterface = {
      hash: this.hash,
      id: this.id ?? null,
      steamid64: this.steamid.getSteamID64(),
      listing: this.listing,
      priority: this.priority,
      error: this.error,
      errorMessage: this.errorMessage,
      lastAttemptedAt: this.lastAttemptedAt,
      updatedAt: this.updatedAt,
    };

    if (this.priority === undefined) {
      delete listing.priority;
    }

    if (this.error === undefined) {
      delete listing.error;
    }

    if (this.errorMessage === undefined) {
      delete listing.errorMessage;
    }

    if (this.lastAttemptedAt === undefined) {
      delete listing.lastAttemptedAt;
    }

    return listing;
  }
}
