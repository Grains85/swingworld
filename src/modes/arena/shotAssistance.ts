import { getParty } from "../../core/party";
import { playerAssistLevel } from "../fantasy/course/roundSetup";

/** Each seat gets its own sequence of corrections, even in alternating turns. */
export class ShotAssistance {
  private readonly standardAttempts = new Uint32Array(4);
  private readonly juniorAttempts = new Uint32Array(4);
  private seat = 0;
  private juniorShot = false;

  get junior(): boolean { return this.juniorShot; }

  reset(): void {
    this.standardAttempts.fill(0);
    this.juniorAttempts.fill(0);
    this.juniorShot = false;
  }

  // The active player has already advanced. Bowling can resolve much later.
  beginShot(): void {
    this.seat = getParty().shooter;
    this.juniorShot = playerAssistLevel(this.seat) >= 3;
  }

  /** Only count eligible off-target shots. Preserve the existing 50% / 75% rates. */
  correctMiss(): boolean {
    if (this.juniorShot) return ++this.juniorAttempts[this.seat] % 4 !== 0;
    return ++this.standardAttempts[this.seat] % 2 !== 0;
  }
}
