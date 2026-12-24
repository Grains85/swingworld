// What the players at the screen have found in a world (core/collection.ts), for the games that show
// it: the horses that walk into Ponnyhagen, the village in Blockkaos, the robots flying beside the
// train, and the boards that show a world's finds (modes/shared/findBoard.ts).
//
// Several can be playing, and the world on the screen is one: it shows the finds of whoever among
// them has found most. Finds come in one order, so those are everyone's finds and more.
import { collectionWorld, foundCount, type CollectionWorldId, type Find } from "./collection";
import { getParty } from "./party";
import { worldHits } from "./players";

/**
 * @param seats how many are playing, for a game that keeps its own count (a golf round); left out: the party's
 */
export function partyFound(worldId: CollectionWorldId, seats?: number): Find[] {
  const world = collectionWorld(worldId);
  if (!world) return [];
  let hits = 0;
  const count = Math.max(1, Math.min(4, Math.round(seats ?? getParty().count)));
  for (let seat = 0; seat < count; seat++) hits = Math.max(hits, worldHits(seat, worldId));
  return world.finds.slice(0, foundCount(world, hits));
}
