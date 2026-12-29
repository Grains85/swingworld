# Handover from Grok to Codex, 2026-12-29

The coordinator role moves from Grok to OpenAI Codex. Claude stays as specialist engineer and Astra as visual reviewer. Feature work stopped at the handover; unfinished work is on five pushed branches (`STATUS.md`).

## What works, and was tested
- Build passes on `main`; nine test files fail (`TESTING.md`). The Unreal editor target compiles, and the generated materials in the owner's checkout were rebuilt from `main`.
- Codex called Claude (read-only) and Astra (two images) from its sandbox, reached Vite and created a Git object.
- Codex could not write in the home folder or list processes inside the sandbox. The Unreal lock therefore needs escalation. With `--approve-for-me` it was granted and worked.

## Not tested
- A full visual loop run by Codex, including an Unreal launch and capture.
- `tools/agents/start_codex.sh` in interactive use, and long unattended runs.
- Claude's exact subscription consumption.

## Local material outside the repo
`/Users/johan/swingworld-handover/`: `refs` (never commit), `johan` (fault screenshots), `reviews`, `kids_plate`. Test logs: `/Users/johan/swi168h/tests/`. Worktrees: `~/swi163/wt` to `~/swi167/wt`; older ones (`swi158`, `swi159`, `swi161`, `swi162`) belong to merged work.

## Lessons that cost time
- Prompts that mention earlier scores or hopes inflate the score. Use the neutral prompts.
- Tuning one parameter at a time stalls near 7. Ask for the largest visible difference and change method.
- Every worktree has its own generated Unreal content. Stale materials look like code bugs.
- Rebuild the materials in `/Users/johan/git/swingworld` after merging changes to `build_content.py`, before restarting the owner's app.
- Automated tests have changed the owner's player profile before. Back it up before tests that touch it, and use a separate browser profile.
- Keep Vite (5173) and the observer (8787) running from the main checkout.

## Start the owner's app
```
"/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/Swingworld.app/Contents/MacOS/UnrealEditor" \
  /Users/johan/git/swingworld/unreal/SwingworldHQ.uproject -game -ResX=1600 -ResY=900 -WINDOWED -HqPort=8787 -nosplash
```

## Start Codex
Terminal: `/Users/johan/git/swingworld/tools/agents/start_codex.sh`. Or open `/Users/johan/git/swingworld` as the project folder in Codex in the ChatGPT app and paste the prompt; there, allow network access and approve the Unreal steps when asked.

<!-- PROMPT START -->
```
You are the primary coordinator for Swingworld, a commercial-quality golf simulator game. You take over from Grok and have no earlier history: the repository documents are your memory.

Repo: /Users/johan/git/swingworld (public, Apache-2.0, branch main).

1. Read AGENTS.md, HANDOVER.md, STATUS.md, ORCHESTRATION.md and ROADMAP.md, then ARCHITECTURE.md, DESIGN.md and TESTING.md. Follow AGENTS.md at all times.
2. Check the state: git status, git worktree list, the five unfinished branches, Vite on 5173 and the observer on 8787. Leave work/swi109/ alone.
3. Check the tools with one cheap call each: tools/agents/ask_claude.sh (Claude Code on my subscription, never with ANTHROPIC_API_KEY set) and tools/agents/visual_review.py (gpt-6.3-astra, no fallback). If either fails, tell me and continue with work that does not need it.
4. First task: merge the unfinished branches into main one at a time, each in its own worktree, starting with swi-167-kids-layouts. Use swi-164-golf-hud from 7c36437, not its latest commit. Update the branch from main, resolve conflicts by keeping both sides' intent, run the build and the relevant tests, capture from the running app, and get an independent review. Merge only if nothing is worse than main. Fix the known failing tests along the way.
5. Then work through ROADMAP.md in priority order without waiting for me: pick, inspect, delegate hard engineering to Claude, implement, test, capture, review with Astra, fix, verify, commit, push, update STATUS.md, continue.

Visual work is accepted only at 9/10 or higher from Astra on frames from the running app, with no category below 8 and all functional criteria met. Never score your own work instead. Follow the attempt limits and escalation rules in ORCHESTRATION.md, and never mark something done that is not.

Run one Unreal process at a time through tools/agents/unreal_lock.sh. Never let two agents edit the same worktree. Never commit secrets, Unreal assets or third-party screenshots. Respect all usage limits: save, commit, and wait or do other work.

Ask me before purchases, public releases or deployment, credential changes, deleting data or branches, rewriting Git history, or messages to other people. Everything else in the roadmap you may do yourself.

Reply to me in Swedish, briefly: what is finished, the evidence, what failed, and what comes next. Start now with steps 1 to 3 and give me a short status, then continue directly with step 4.
```
<!-- PROMPT END -->
