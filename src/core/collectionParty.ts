// What the players at the screen have found in a world (core/collection.ts), for the games that show
// it: the horses that walk into Ponnyhagen, the village in Blockkaos, the robots riding on the train.
//
// Several can be playing, and the world on the screen is one: it shows the finds of whoever among
// them has found most. Finds come in one order, so those are everyone's finds and more.
import { collectionWorld, foundCount, type CollectionWorldId, type Find } from "./collection";
import { getParty } from "./party";
import { worldHits } from "./players";

export function partyFound(worldId: CollectionWorldId): Find[] {
  const world = collectionWorld(worldId);
  if (!world) return [];
  let hits = 0;
  const seats = Math.max(1, Math.min(4, getParty().count));
  for (let seat = 0; seat < seats; seat++) hits = Math.max(hits, worldHits(seat, worldId));
  return world.finds.slice(0, foundCount(world, hits));
}
