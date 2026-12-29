#!/usr/bin/env python3
"""Independent visual review of screenshots by an OpenAI Astra model.

  visual_review.py --prompt FILE --out DIR/NAME image1.jpg [image2.jpg ...]
                   [--backend codex|api] [--model gpt-6.3-astra] [--effort low]

codex  Uses the Codex CLI with its ChatGPT login (plan usage, no API key). Default.
api    Uses the Responses API with OPENAI_API_KEY (billed per token).

There is NO fallback model. If the model is missing, or the API reports another
model than requested, the script fails and the review does not count.
Writes NAME.txt (review), NAME.json (metadata) and one line in the usage log.

Exit codes: 0 ok, 2 bad input or setup, 3 quota or credits exhausted,
4 model unavailable or mismatch, 5 other failure.
"""
import argparse, base64, datetime, json, mimetypes, os, shutil, subprocess, sys, tempfile, time
import urllib.error, urllib.request

PRICE = {"gpt-6.3-astra": (8.0, 40.0)}  # USD per 1M input/output, checked 2026-12-29
BUNDLED = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"
LOG = os.environ.get("SW_REVIEW_LOG", os.path.expanduser("~/swingworld-handover/review_usage.jsonl"))


def die(code, msg):
    print(msg, file=sys.stderr)
    sys.exit(code)


def classify(text):
    low = text.lower()
    if any(w in low for w in ("insufficient_quota", "billing", "usage limit", "credits")):
        return 3
    if "model" in low and any(w in low for w in ("not found", "does not exist", "not supported", "no access")):
        return 4
    return 5


def api(method, path, body=None, tries=4):
    key = os.environ.get("OPENAI_API_KEY") or die(2, "OPENAI_API_KEY is not set (never put it in a file in the repo).")
    for n in range(tries):
        req = urllib.request.Request("https://api.openai.com/v1" + path, method=method,
            data=json.dumps(body).encode() if body else None,
            headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
        try:
            return json.load(urllib.request.urlopen(req, timeout=120))
        except urllib.error.HTTPError as e:
            text = e.read().decode(errors="replace")
            code = classify(text)
            if code != 3 and e.code in (429, 500, 502, 503) and n < tries - 1:
                time.sleep(float(e.headers.get("retry-after") or 15 * 2 ** n))
                continue
            die(code, f"OpenAI HTTP {e.code}: {text[:600]}")
        except (urllib.error.URLError, TimeoutError) as e:
            if method == "POST" or n == tries - 1:
                die(5, f"OpenAI request failed: {e}")
            time.sleep(10)


def run_api(a, prompt):
    content = [{"type": "input_text", "text": prompt}]
    for p in a.images:
        mime = mimetypes.guess_type(p)[0] or "image/jpeg"
        data = base64.b64encode(open(p, "rb").read()).decode()
        content.append({"type": "input_image", "detail": "high", "image_url": f"data:{mime};base64,{data}"})
    r = api("POST", "/responses", {"model": a.model, "background": True, "reasoning": {"effort": a.effort},
            "max_output_tokens": 20000, "input": [{"role": "user", "content": content}]})
    end = time.time() + a.timeout
    while r["status"] in ("queued", "in_progress"):
        if time.time() > end:
            die(5, f"Timed out; response {r['id']} may still finish.")
        time.sleep(5)
        r = api("GET", "/responses/" + r["id"])
    if r["status"] != "completed":
        die(5, f"Response {r['id']} ended as {r['status']}: {r.get('error') or r.get('incomplete_details')}")
    text = "\n".join(c["text"] for o in r["output"] if o["type"] == "message" for c in o["content"] if c.get("text"))
    u = r.get("usage") or {}
    return text, r["model"], u.get("input_tokens", 0), u.get("output_tokens", 0), r["id"]


def run_codex(a, prompt):
    exe = os.environ.get("CODEX_BIN") or shutil.which("codex") or (BUNDLED if os.path.exists(BUNDLED) else None)
    if not exe:
        die(2, "Codex CLI not found. Set CODEX_BIN.")
    # Empty working directory and read-only sandbox: the reviewer sees only the images and the prompt.
    with tempfile.TemporaryDirectory() as tmp:
        cmd = [exe, "exec", "--skip-git-repo-check", "--ephemeral", "-s", "read-only", "-C", tmp, "-m", a.model,
               "--effort", a.effort, "--json"]
        for p in a.images:
            cmd += ["-i", os.path.abspath(p)]
        env = {k: v for k, v in os.environ.items() if k not in ("OPENAI_API_KEY", "CODEX_API_KEY")}
        try:
            r = subprocess.run(cmd + ["-"], input=prompt + "\n\nJudge only the attached images. Run no commands.",
                               text=True, capture_output=True, timeout=a.timeout, env=env)
        except subprocess.TimeoutExpired:
            die(5, "Codex review timed out.")
    text, tin, tout, errs = "", 0, 0, []
    for line in r.stdout.splitlines():
        try:
            e = json.loads(line)
        except ValueError:
            continue
        item = e.get("item") or {}
        if e.get("type") == "item.completed" and item.get("type") == "agent_message":
            text = item.get("text", "")
        if e.get("type") == "turn.completed":
            u = e.get("usage") or {}
            tin, tout = u.get("input_tokens", 0), u.get("output_tokens", 0)
        if e.get("type") in ("error", "turn.failed"):
            errs.append(json.dumps(e))
    if r.returncode or not text:
        msg = "\n".join(errs) or r.stderr[-800:]
        die(classify(msg), f"Codex exited {r.returncode}: {msg[:800]}")
    # The CLI does not report which model answered, so only the request is known.
    return text, None, tin, tout, None


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("images", nargs="*")
    p.add_argument("--prompt")
    p.add_argument("--out")
    p.add_argument("--backend", choices=("codex", "api"), default="codex")
    p.add_argument("--model", default="gpt-6.3-astra")
    p.add_argument("--effort", default="low")
    p.add_argument("--timeout", type=int, default=600)
    p.add_argument("--list-models", action="store_true", help="list models the API key can use, then exit")
    a = p.parse_args()
    if a.list_models:
        print("\n".join(sorted(m["id"] for m in api("GET", "/models")["data"])))
        return
    if not (a.prompt and a.out and a.images):
        p.error("--prompt, --out and at least one image are required")
    for f in [a.prompt] + a.images:
        if not os.path.isfile(f):
            die(2, "Missing file: " + f)
    text, actual, tin, tout, rid = (run_api if a.backend == "api" else run_codex)(a, open(a.prompt).read())
    if actual and actual != a.model and not actual.startswith(a.model + "-20"):
        die(4, f"MODEL MISMATCH: asked for {a.model}, got {actual}. Review rejected.")
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    cost = None
    if a.backend == "api" and a.model in PRICE:
        i, o = PRICE[a.model]
        cost = round((tin * i + tout * o) / 1e6, 4)
    meta = {"time": datetime.datetime.now().astimezone().isoformat(timespec="seconds"), "backend": a.backend,
            "requested_model": a.model, "returned_model": actual, "input_tokens": tin, "output_tokens": tout,
            "estimated_usd": cost, "response_id": rid, "prompt": a.prompt, "images": a.images}
    open(a.out + ".txt", "w").write(text + "\n")
    json.dump(meta, open(a.out + ".json", "w"), indent=2)
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    with open(LOG, "a") as f:
        f.write(json.dumps(meta) + "\n")
    print(json.dumps(meta), file=sys.stderr)
    print(text)


main()
