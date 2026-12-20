"""Adds commits to the tasks they were made for.

A commit is for a task when its message starts with the task's ID: `T-12: ...`, or `T-11, T-12: ...` for
several tasks. A note with a `task-history` block gets a dated Markdown commit link there, using
the commit timestamp. Older notes keep their `commits` property list. Existing records are preserved,
and the same commit link is never added twice. Commonplace.md shows them on the task's page. Commits made from the app itself (their message ends
with "from Commonplace.md": claims, field changes) are left out.

    python task_commits.py --event "$GITHUB_EVENT_PATH"   # the commits of one push (the GitHub Action)
    python task_commits.py --all                          # every commit on the branch (once, to fill old tasks)

Run it at the repo's root. The vault's folder and its tasks folder come from `.commonplace.json` (`folder`,
`tasks.folder`), else the root and `Tasks`. A task is a `.md` file in the tasks folder (or below it) with
an `id` property. Files are written UTF-8 with LF line endings. No packages needed.
"""

import argparse
from datetime import datetime
import json
import os
import re
import subprocess
import sys
from pathlib import Path

APP_SUFFIX = "from Commonplace.md"
ID_RUN = re.compile(r"^\s*([A-Za-z][A-Za-z0-9]*-\d+(?:(?:\s*[,&/]\s*|\s+and\s+)[A-Za-z][A-Za-z0-9]*-\d+)*)(?![\w-])")
ID_SPLIT = re.compile(r"\s*[,&/]\s*|\s+and\s+")
TITLE_MAX = 100


def task_ids(message):
    """The task IDs a commit message starts with, in lower case."""
    first = (message or "").split("\n", 1)[0]
    m = ID_RUN.match(first)
    return [x.lower() for x in ID_SPLIT.split(m.group(1))] if m else []


def entry(repo, sha, message):
    """A commit link, quoted for a legacy YAML list; also decoded for the history block."""
    title = (message or "").split("\n", 1)[0].strip()
    if len(title) > TITLE_MAX:
        title = title[: TITLE_MAX - 1].rstrip() + "…"
    text = f"[{sha[:7]}](https://github.com/{repo}/commit/{sha}) {title}"
    return json.dumps(text, ensure_ascii=False)


def front_matter(lines):
    """The index of the front matter's closing `---`, or None when the note has none."""
    if not lines or lines[0].strip() != "---":
        return None
    for i in range(1, len(lines)):
        if lines[i].rstrip(" \t\r") == "---":
            return i
    return None


def history_block(lines, start):
    """The first standalone task-history fence; fenced examples do not count."""
    fence = None
    opening = None
    lang = ""
    for i in range(start, len(lines)):
        match = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", lines[i])
        if not match:
            continue
        marker, tail = match.groups()
        if fence is None:
            if marker[0] == "`" and "`" in tail:
                continue
            fence, opening = marker, i
            lang = tail.strip().split()[0].lower() if tail.strip() else ""
        elif marker[0] == fence[0] and len(marker) >= len(fence) and not tail.strip():
            if lang == "task-history":
                content = "\n".join(lines[opening + 1:i]).strip()
                ref = re.fullmatch(r"task[ \t]*:[ \t]*([^\r\n]+)", content, re.I)
                if not ref or not re.sub(r"""^["']|["']$""", "", ref[1].strip()).strip():
                    return opening, i
            fence = None
    if fence is not None:
        raise ValueError("An unclosed fence needs review before recording commits.")
    return None


COMMIT_URL = re.compile(r"https://github\.com/[\w.-]+/[\w.-]+/commit/[0-9a-f]{7,40}(?![0-9a-f])", re.I)


def add_commits(text, entries):
    """Append dated links to task-history, or keep the legacy YAML list on old notes.

    Entries are quoted Markdown strings, optionally paired with their ISO commit timestamp.
    Only an existing commit URL counts as recorded; a SHA mentioned in prose does not.
    """
    known = {url.lower() for url in COMMIT_URL.findall(text)}
    pending = []
    for item in entries:
        encoded, stamp = item if isinstance(item, tuple) else (item, "")
        plain = json.loads(encoded)
        link = COMMIT_URL.search(plain)
        if link is None:
            raise ValueError("A commit entry must contain a GitHub commit link.")
        identity = link.group(0).lower()
        if identity not in known:
            known.add(identity)
            pending.append((encoded, plain, stamp))
    if not pending:
        return text
    lines = text.split("\n")
    end = front_matter(lines)
    if end is None:
        return text
    history = history_block(lines, end + 1)
    if history:
        items = [f"- {stamp}: {plain}" if stamp else f"- {plain}" for _, plain, stamp in pending]
        lines[history[1]:history[1]] = items
        return "\n".join(lines)
    items = [f"  - {encoded}" for encoded, _, _ in pending]
    key = next((i for i in range(1, end) if re.match(r"^commits\s*:", lines[i])), None)
    if key is not None:
        rest = lines[key].split(":", 1)[1].strip()
        if rest and rest not in ('""', "''", "[]"):
            items.insert(0, f"  - {rest}")
            lines[key] = "commits:"
            lines[key + 1:key + 1] = items
            return "\n".join(lines)
        lines[key] = "commits:"
        last = key
        while last + 1 < end and re.match(r"^\s*-\s", lines[last + 1]):
            last += 1
        lines[last + 1:last + 1] = items
        return "\n".join(lines)
    after = next((i for i in range(1, end) if re.match(r"^type\s*:", lines[i])), None)
    at = after + 1 if after is not None else next((i for i in range(1, end) if re.match(r"^work_time\s*:", lines[i])), end)
    lines[at:at] = ["commits:"] + items
    return "\n".join(lines)


def settings(root):
    folder, tasks = "", "Tasks"
    marker = root / ".commonplace.json"
    if marker.exists():
        data = json.loads(marker.read_text(encoding="utf-8"))
        folder = (data.get("folder") or "").strip("/")
        tasks = ((data.get("tasks") or {}).get("folder") or tasks).strip("/")
    return root / folder / tasks


def find_tasks(folder):
    """Task ID (lower case) -> path, from each note's `id` property."""
    found = {}
    for path in sorted(folder.rglob("*.md")) if folder.exists() else []:
        lines = path.read_text(encoding="utf-8").split("\n")
        end = front_matter(lines)
        for line in lines[1:end or 0]:
            m = re.match(r"""^id\s*:\s*["']?([^"'\s#]+)""", line)
            if m:
                found.setdefault(m.group(1).lower(), path)
                break
    return found


def commit_timestamp(sha, supplied=""):
    """Use the push's commit date, falling back to the checked-out Git object, never wall time."""
    stamp = supplied
    if not stamp:
        stamp = subprocess.run(["git", "show", "-s", "--format=%cI", sha], capture_output=True,
                               text=True, check=True).stdout.strip()
    parsed = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("A commit timestamp must include its time zone.")
    return parsed.isoformat().replace("+00:00", "Z")


def push_commits(event_path):
    event = json.loads(Path(event_path).read_text(encoding="utf-8"))
    return [(c["id"], c.get("message", ""), commit_timestamp(c["id"], c.get("timestamp", "")))
            for c in event.get("commits", [])]


def all_commits():
    out = subprocess.run(["git", "log", "--reverse", "--format=%H%x00%cI%x00%B%x01"], capture_output=True, check=True).stdout
    commits = []
    for chunk in out.decode("utf-8", "replace").split("\x01"):
        if "\x00" in chunk:
            sha, stamp, message = chunk.strip("\n").split("\x00", 2)
            commits.append((sha.strip(), message.strip(), commit_timestamp(sha.strip(), stamp.strip())))
    return commits


def repo_name():
    if os.environ.get("GITHUB_REPOSITORY"):
        return os.environ["GITHUB_REPOSITORY"]
    url = subprocess.run(["git", "remote", "get-url", "origin"], capture_output=True, text=True, check=True).stdout.strip()
    m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$", url)
    if not m:
        sys.exit(f"Can't tell the GitHub repo from {url}; pass --repo owner/name.")
    return m.group(1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--event", help="the push event's JSON (GITHUB_EVENT_PATH)")
    src.add_argument("--all", action="store_true", help="every commit on the branch")
    ap.add_argument("--repo", help="owner/name (default: GITHUB_REPOSITORY, else the origin remote)")
    args = ap.parse_args()

    root = Path.cwd()
    repo = args.repo or repo_name()
    tasks = find_tasks(settings(root))
    commits = push_commits(args.event) if args.event else all_commits()

    wanted = {}
    for sha, message, stamp in commits:
        if message.split("\n", 1)[0].rstrip().endswith(APP_SUFFIX):
            continue
        for task_id in task_ids(message):
            if task_id in tasks:
                wanted.setdefault(tasks[task_id], []).append((entry(repo, sha, message), stamp))

    changed = []
    for path, entries in wanted.items():
        text = path.read_text(encoding="utf-8")
        new = add_commits(text, entries)
        if new != text:
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(new)
            changed.append(path)
    for path in changed:
        print(path.relative_to(root).as_posix())


if __name__ == "__main__":
    main()
