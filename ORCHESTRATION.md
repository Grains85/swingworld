# Orchestration

The process belongs to the repo, not to a provider. Any coordinator that can run shell commands can follow it.

| Role | Who | How |
| --- | --- | --- |
| Coordinator | Codex (earlier Grok) | picks tasks, implements, runs, captures, merges |
| Specialist engineer | Claude Code on the owner's Claude Max subscription | `tools/agents/ask_claude.sh` |
| Visual reviewer | OpenAI `gpt-6.3-astra` | `tools/agents/visual_review.py` |
| Functional check | automated tests | `TESTING.md` |

## Verified on 2026-12-29
**Codex** CLI 0.180.0-alpha.5.1, `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex` (not on PATH), signed in with ChatGPT.

**Claude Code** 2.1.358, bundled with Claude.app; the script finds it. Sign-in method claude.ai, plan Max 20x. A non-interactive run read this repo and answered with `claude-opus-5-6`. The dollar figure in its JSON is a list-price estimate. Subscription use is inferred from the sign-in and the absence of an API key; the usage page was not checked. `ANTHROPIC_API_KEY` overrides the subscription and bills per token, so the script unsets it. Before the handover Claude was called through the paid API (`claude-sonnet-5-6`) with pasted code and no repo access.

**Astra** through two backends:
- `codex` (default): ChatGPT sign-in, no API key, images worked. The CLI does not report which model answered, so only the requested model is known.
- `api`: `POST /v1/responses`, needs `OPENAI_API_KEY`, billed per token ($8 in / $40 out per million; a typical review is about $0.10). Requested and returned model were both `gpt-6.3-astra`, also in all 113 saved earlier responses. Use it when proof of the model matters.

There is no fallback. An unknown model, or a different returned model, exits 4. The `gpt-4o-2024-08-06` entries in OpenAI's analytics match five old scripts from 2026-12-28 that asked for gpt-4o by name. They were never in this repo.

If Astra is unavailable: stop visual approval, say so in `STATUS.md`, and continue with non-visual work. `--list-models` shows what an API key can use. `gpt-6.2-astra` was listed on 2026-12-29 and is the closest candidate, but switching is the owner's decision, and all baselines must then be scored again.

## The visual loop
1. Write the goal and the functional criteria. Implement in the area's worktree.
2. Build and launch through the lock.
3. Capture from the running app: same cameras as last time, before and after.
4. Review with a neutral prompt from `tools/agents/prompts/`, the references, and the frames. Never mention earlier scores, hopes, or what changed.
5. The review gives a 1-10 score per category in `DESIGN.md` and ranked, concrete changes.
6. Below 9, or a functional failure: fix the top causes, capture again, review again.
7. Accept only at 9+ overall, no category below 8, and passing tests.
8. Commit, push, update `STATUS.md`, next task.

Compare scores only within one backend and one prompt. The same flyover sheets got 8.2/8.2 through the API and 7.8/7.2 through Codex.

**No endless loops.** Log each attempt in `~/swingworld-handover/attempts/AREA.md`: date, commit, frames, score, what changed, result. After 3 attempts without +0.3, change method, not parameters: ask Astra exactly what separates the image from a 9, and Claude for the technical root cause. After 3 more, record it as blocked with the best version and evidence, move on, and tell the owner. Never lower the threshold or mark it done.

## Delegating to Claude
Put goal, files, constraints and expected output in a prompt file. `review` is read-only. `edit` allows changes in the given worktree; give Claude a worktree nobody else is using. Results are in `OUT.txt` and `OUT.json` (with session ID). The coordinator reads the diff, tests and commits.

## Codex sandbox (tested)
`tools/agents/start_codex.sh` sets this up. `workspace-write` with network access on, and extra writable folders for `.git`, `~/.claude`, `~/.codex`, `~/swingworld-handover` and the worktrees, is enough for Claude, Astra, Vite and Git. Unreal, its lock and `ps` need escalation; `--approve-for-me` lets Codex's automatic reviewer grant it, and the lock was tested that way. Do not use the bypass flags.

## Limits and failures
| Exit | Meaning | Do |
| --- | --- | --- |
| 2 | setup or sign-in missing | fix setup; ask the owner for sign-in |
| 3 | usage limit, rate limit or credits | save, commit, work on something that does not need it, retry after the reset. Tell the owner at once if OpenAI credits are out |
| 4 | reviewer model missing or wrong | stop visual approval |
| 5 | other error | read the message, retry once |
| 75 | Unreal lock busy | wait or do other work |

Never go around a provider's limits with other accounts, keys or models.

## Autonomy and checkpoints
Pick the highest item in `ROADMAP.md` whose dependencies are met, finish it, continue. Commit work in progress at least every hour and before any risky step, with an honest message. Keep `STATUS.md` true enough that a new coordinator could start from it. Actions that need the owner are listed in `AGENTS.md`.

Note: a Grok routine called "Swingworld PR auto-review & merge" is still enabled and starts when a PR opens in this repo. Until the owner pauses it, opening a PR may start a second agent.
