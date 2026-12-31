import { DesiredListing } from './desired-listing.class';

export class AddDesiredListing extends DesiredListing {
  private force: boolean | undefined;

  getForce(): boolean | undefined {
    return this.force;
  }

  isForced(): boolean {
    return this.force === true;
  }

  setForce(force: boolean): void {
    this.force = force;
  }

  override isDifferent(other: DesiredListing): boolean {
    return this.isForced() || super.isDifferent(other);
  }

  inherit(other: DesiredListing): void {
    const id = other.getID();
    if (id) {
      this.setID(id);
    }

    const error = other.getError();
    if (error) {
      this.setError(error, other.getErrorMessage());
    }

    const lastAttemptedAt = other.getLastAttemptedAt();
    if (lastAttemptedAt) {
      this.setLastAttemptedAt(lastAttemptedAt);
    }

    if (this.isForced()) {
      return;
    }

    if (this.needsRecreate(other)) {
      this.setForce(true);
    }
  }
}
