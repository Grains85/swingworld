# Flyover view fade in Unreal HQ (not built yet)

Web rule (src/modes/fantasy/course/flyoverNearHide.ts): while the hole flyover runs, any tree,
prop or set piece whose projected box covers more than 25 % of the picture shrinks to zero scale
over 0.3 s and grows back over 0.3 s when it no longer does. Only the hole's landmark building
("hole-landmark") standing beyond the green, the green and the flag are kept. Everything is
restored when the flyover ends.

## Packet (web -> Unreal)
- File: src/modes/fantasy/course/hq/hqHole.ts, type `HqFrame`.
- Add `flyover?: boolean` (true while the flyover runs) and set it from the course engine where the
  frame is built (`flyover: !!this.flyover`). `cam`, `look` and `fov` are already sent.

## Unreal
- File: unreal/Source/SwingworldHQ/HqGame.cpp (frame read + Tick) and HqWorld.cpp (instances).
- HqGame: parse `flyover` from the frame JSON into `bFlyoverActive`.
- HqWorld: keep a list of fade-able instances, filled when the hole is built: every
  UInstancedStaticMeshComponent / UHierarchicalInstancedStaticMeshComponent used for trees, crowns,
  trunks and set pieces (CrownISMs, TrunkISM, the set-piece components), with for each instance its
  original transform and world bounds (GetInstanceTransform + mesh bounds). Landmark building
  components beyond the green are tagged and skipped.
- New function `AHqWorld::UpdateFlyoverViewFade(const FVector& Cam, const FRotator& Rot, float FovDeg,
  float Aspect, float Dt, bool bActive)`, called from AHqGame::Tick after the camera is set:
  - if !bActive: restore every instance whose fade < 1 to its original transform, clear state, return.
  - else for each instance: project its bounds sphere into camera space; depth z; half extents
    r / (z tan(fov/2) aspect) horizontally and r / (z tan(fov/2)) vertically; clip to [-1,1];
    coverage = width * height / 4. Target 0 if coverage > 0.25, else 1.
  - move fade toward target by Dt / 0.3; if changed, SetInstanceTransform(i, original scaled by
    max(fade, 0.0001) around its own origin, bMarkRenderStateDirty true).
- Estimated size: about 90-120 lines.
