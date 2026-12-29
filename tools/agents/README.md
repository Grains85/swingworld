# Agent tools
Python 3 and bash, no packages. Each script documents its options in its header. No keys are stored here.

- `visual_review.py`: independent image review by `gpt-6.3-astra`. Default backend uses the Codex sign-in. `--backend api` needs `OPENAI_API_KEY` in the environment. Usage is logged to `~/swingworld-handover/review_usage.jsonl`.
- `ask_claude.sh`: Claude Code on the signed-in subscription, `review` or `edit`.
- `unreal_lock.sh`: run one Unreal command while holding the machine-wide lock.
- `start_codex.sh`: start Codex with the right access and the prompt from `HANDOVER.md`.
- `prompts/`: neutral review prompts. Say which image is which, never what you hope to hear.

```
tools/agents/visual_review.py --prompt tools/agents/prompts/flyover.txt --out ~/swingworld-handover/test/fly a.jpg b.jpg ref.jpg
tools/agents/ask_claude.sh task.txt ~/swingworld-handover/test/answer review .
tools/agents/unreal_lock.sh golf COMMAND
```
Use compact JPEG sheets (about 1600 px wide) to save quota.
