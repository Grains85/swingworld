# Swingworld: instructions for coding agents

Swingworld is an open-source (Apache-2.0, PUBLIC repo) golf simulator game for impact screens. Real golf shots, read by a launch monitor, control golf courses, mini-games and menus. TypeScript runs the rules, physics and score. Unreal Engine 5.9 draws golf and the Blockkaos worlds in its own app window. Mini-golf, horse and kids arcade games are Three.js scenes shown in the same app.

Read in this order: this file, `HANDOVER.md`, `STATUS.md`, `ORCHESTRATION.md`, then `ROADMAP.md`. Read `ARCHITECTURE.md`, `DESIGN.md` and `TESTING.md` before touching the area they cover.

## Rules that always apply
1. Never commit secrets, `.uasset`, `.umap`, `.fabresume`, `.glb`, `.gltf`, `Fab/`, Megascans, or files over 10 MB. Never commit third-party reference screenshots (GSPro). Do not buy assets without the owner's approval.
2. Leave `work/swi109/` in the main checkout untouched. It is the owner's uncommitted work.
3. Only one Unreal process at a time on this 24 GB Mac. Use `tools/agents/unreal_lock.sh`. Never `pkill` Unreal; stop only processes you started.
4. One writer per worktree. Never let two agents edit the same worktree or the same hot-spot file (list in `ARCHITECTURE.md`) at once.
5. Keep golf physics and ball collision predictable. Visual work must not change ball behaviour.
6. Nothing visual is approved by the agent that made it. Follow the review loop in `ORCHESTRATION.md`. Threshold: 9/10 plus the functional criteria.
7. Never call something finished because a file exists or because it compiles. Report failures as failures.
8. Fix root causes across all courses and styles, not one screenshot.
9. Do not loosen a test to make it pass. If a test is stale, say why in the commit.
10. Do not substitute another model for the visual reviewer.

## Product decisions (from the owner)
- Name in the UI: **SWINGWORLD**, subtitle "Golf Simulator". Not "HQ", not "Nordic".
- Bright midday light on every course. No dark shadows across tees or fairways: they turn ugly on a projector. Strong saturated colours; pale ones wash out.
- Quality floor is GSPro/OPCD. Swingworld must never look worse.
- Four course styles, by their in-app names: Sommar, Höst, Block, Tecknat.
- Plain click aims at the clicked point; Shift+click plays a shot by hand. Same behaviour in all games through one central handler. Driving Range is a deliberate exception.
- Ball Data is always visible on golf courses. In Kids mode it is collapsed but reachable.
- Same menus and back-button placement everywhere.
- UI text is Swedish. The owner writes and reads Swedish; answer him in Swedish.

## Commands
```
npm ci && npm run build            # typecheck + web build
npm run test:hq                    # and the other scripts in TESTING.md
npm start                          # whole game, Unreal window
npm run web                        # browser only
npm run hq:setup                   # build Unreal + generated content
tools/agents/unreal_lock.sh NAME CMD...
tools/agents/visual_review.py --prompt FILE --out PATH IMG...
tools/agents/ask_claude.sh PROMPT OUT review|edit WORKTREE
```

## Approval from the owner is required for
Purchases, production deployment or public release, credential changes, deleting data or branches, force-push or history rewrite, and messages or posts to other people. Ordinary commits and pushes of tested work to this repo are approved.

After every finished part: commit, push, update `STATUS.md`, and leave the owner's app running on the latest `main`.
