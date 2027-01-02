# The AI app connector

[README](../README.md) · [Working with AI agents](ai-agents.md) · [Settings reference](settings.md)

The connector lets an AI app on your computer, like the Claude desktop app, Claude Code or Codex, read and change your vault without git or a terminal. You ask in the chat: "what's in my inbox?", "claim T-12 for you", "add this to Ben's inbox". The app calls the connector, and the connector does it the way Commonplace.md does.

It is a small program in the app's repo (`connector/`). It runs on your computer and works on one vault: a folder on this computer, or a GitHub repo. It talks to nothing else: only your files, or `api.github.com` with your own token.

> [!NOTE]
> **Only apps on your computer.** This is a local connector (an MCP server that the app starts on your computer). Claude in the browser, the phone apps and ChatGPT can't start programs on your computer, so they can't use it yet.

## What it can do

| Tool | What it does |
| --- | --- |
| `vault_info` | The vault's name, task statuses and fields, its inboxes, and who the connector acts for |
| `find_notes` | Finds notes by words in their name, path or text. Notes with every word come first; up to 10 with only some of the words follow when `limit` leaves room, each marked with the words it's `missing` |
| `read_note` | Reads one note: its properties and its Markdown |
| `list_tasks` | The tasks, as the Backlog page lists them, by status, words or assignee |
| `read_task` | Reads one task by its ID (`T-12`), name or path |
| `related_notes` | Suggests up to 5 pages, 5 tasks and 3 decisions that may matter for a task ([more](#choose-the-notes-for-a-task)) |
| `my_inbox` | What waits for you: reviews, questions, tasks claimed for you or your agent, lines in your inbox's new-tasks box, and free tasks |
| `add_to_inbox` | Adds lines to your inbox's new-tasks box, or to someone else's inbox |
| `comment_on_task` | Adds a comment to a task's Comments box, signed with your GitHub login |
| `claim_task` | Claims a free task for the agent: status **In Progress**, assignee `Your Name (Agent)`, and the current sprint |
| `set_task_context` | Saves the notes you chose for a task, as links in its `context` property |
| `set_task_status` | Changes a task's status to one of the vault's statuses; **Paused** saves the status it left, and leaving it adds up the paused time |

The writes follow the app's rules:

- A claim is refused when someone else has the task, when it's an epic (claim its parts) and when it's in review or finished.
- When other tasks in progress plan to change the same files (their `assets` blocks), a claim says which and stops, as the app's Claim dialog warns. The app asks you, and claims only if you say so.
- A change is refused when the note changed since the connector read it. Ask again and it reads the new one.
- In a GitHub vault each change is one commit, starting with the task's ID (`T-12: claimed by Ann Example (Claude)`). In a folder the files change, and you commit them yourself, if the folder is a git repo.

The connector doesn't give the app your vault's rules. An agent that works in the vault still follows its `AGENTS.md` (see [Working with AI agents](ai-agents.md)). With **read only** on, the app gets only the reading tools. You can also [choose which changes it may make](#choose-what-it-may-change).

## Set it up

You need [Node.js](https://nodejs.org) 20 or newer, and the app's repo on your computer:

```sh
git clone https://github.com/Snowy-Peak-Studios/commonplace-md.git
cd commonplace-md/connector
npm install
```

Then tell your AI app to start it. In the examples, change the paths to yours: where you cloned the repo, and your vault's folder (the one with `.commonplace.json`).

### Claude desktop app

Build the one-click extension, then open it with the Claude desktop app:

```sh
npm run pack
```

This makes `connector/dist/commonplace-md.mcpb`. Double-click it (or drag it onto **Settings › Extensions** in the app), press **Install**, and fill in the settings: your vault's folder (or a GitHub repo and token), your name, and your GitHub login.

Packing needs Node 20 or newer, the same as running the connector. The packer's version is pinned in the repo, and after building, the bundle's server is started once with your Node as a check: when `npm run pack` finishes, the one-click install is proven to start on your machine.

### Claude Code

```sh
claude mcp add commonplace --scope user -e COMMONPLACE_NAME="Ann Example" -e COMMONPLACE_LOGIN=ann-example -- node /path/to/commonplace-md/connector/server.mjs --folder "/path/to/vault"
```

Leave out `--scope user` to use it in the current project only. `claude mcp list` shows whether it started.

### Codex

Add this to `~/.codex/config.toml` (the Codex app and the `codex` command both read it):

```toml
[mcp_servers.commonplace]
command = "node"
args = ["/path/to/commonplace-md/connector/server.mjs", "--folder", "/path/to/vault"]
env = { COMMONPLACE_NAME = "Ann Example", COMMONPLACE_LOGIN = "ann-example" }
```

On Windows, write the paths with `/` (`D:/Notes/My vault`) or double the backslashes.

### Other apps

Any app that can use a local (stdio) MCP server can start it the same way: the command `node`, the arguments `/path/to/commonplace-md/connector/server.mjs --folder /path/to/vault`, and the settings below.

## A vault on GitHub

Use `--github owner/repo` instead of `--folder`, and give the connector a token in `COMMONPLACE_TOKEN`:

```toml
args = ["/path/to/commonplace-md/connector/server.mjs", "--github", "owner/notes"]
env = { COMMONPLACE_NAME = "Ann Example", COMMONPLACE_TOKEN = "github_pat_..." }
```

Make a fine-grained token for that repo only, with **Contents** read and write (read only is enough with read only on), like the [one the app uses](getting-started.md). The app's config file keeps it in plain text, so don't use a token that opens more than the notes. The first look at a big vault takes a few seconds; after that only what changed is read again. The connector finds your GitHub login from the token.

## Settings

| Argument | Or in the environment | What it is |
| --- | --- | --- |
| `--folder <path>` | `COMMONPLACE_FOLDER` | The vault's folder on this computer |
| `--github <owner/repo>` | `COMMONPLACE_REPO` | A vault on GitHub (instead of a folder) |
| `--branch <name>` | `COMMONPLACE_BRANCH` | The repo's branch, `main` if not given |
| | `COMMONPLACE_TOKEN` (or `GITHUB_TOKEN`) | The GitHub token, for `--github` |
| | `COMMONPLACE_NAME` | Your name as the vault writes it: an inbox's `owner`, a task's assignee |
| | `COMMONPLACE_LOGIN` | Your GitHub login, which signs your comments |
| `--read-only` | `COMMONPLACE_READ_ONLY=true` | Only the reading tools, whatever `--write` says |
| `--write <tools>` | `COMMONPLACE_WRITE` | The changing tools the app may use, with commas between, or `none`. Not given, or left blank in the environment: all of them |
| `--check` | | Shows what the app may read and change, then stops |

Without a name, the connector takes the `owner` of the unique inbox whose `github` property matches your configured login or authenticated GitHub account. The default Inbox page does not establish identity. Explicit configuration can bind a local identity without an inbox. Conflicting name/login properties and multiple matching inboxes are refused; ask the person to correct them. Writes require a known identity. A claim needs a name, and a comment needs a login.

An existing claim by a different agent of the same person is also protected. Ask the person to arrange a handoff and release the existing claim before claiming it. `anyway` only overrides asset conflicts. When changing the status of an agent's claimed task, pass your own `agent` name; it must match the claim. An explicitly assigned reviewer may mark a human-assigned task finished from Testing, Review or In Review. This exception does not allow reopening the task or changing another agent's claim.

The vault's own settings, like its folder, inboxes and task fields, come from its `.commonplace.json`, as in the app ([Settings reference](settings.md)).

## Choose what it may change

Name the changes you allow. This app may comment on tasks and add to inboxes, but not claim a task or change a status:

```sh
node /path/to/commonplace-md/connector/server.mjs --folder "/path/to/vault" --write comment_on_task,add_to_inbox --check
```

`--check` shows what the app may read and change, and stops. When it says what you want, use the same arguments without `--check` in your AI app's settings (in the Claude desktop app's extension: **Allowed changes**). The app can also tell you itself: `vault_info` lists the changes that are on and off.

- The names are `add_to_inbox`, `comment_on_task`, `claim_task`, `set_task_context` and `set_task_status`. Write them with commas and no spaces. A name or an option the connector doesn't know stops it with a message, so a typo in its arguments doesn't allow more than you meant. A misspelled name of an environment setting can't be noticed: check with `--check` or `vault_info`.
- A tool you didn't allow isn't offered to the app. If it's called anyway, the call is refused with the reason and nothing changes.
- The app can still read every note in the vault. You can't choose folders yet.

> [!WARNING]
> This limits the connector, not the agent. An agent that can open the vault's folder itself, or read the connector's settings and token, can still change the notes that way.

## Choose the notes for a task

An agent that gets a task sees only that task's note. Before you give it one, say: "Suggest notes for T-12." The app shows pages, tasks and decisions that share words with the task, each with those words. Tell it what to take out or add, and it saves your choice in the task:

```yaml
context: ["[[Garden plan#Spring]]", "[[Decisions#2026-03-01|Rain water only]]"]
```

Every agent that reads the task finds the links there, also one without the connector if it opens the links itself. You can change the list by hand in the app, like any property.

- **It's a list to check, not everything the agent needs.** Tried on 85 finished tasks of one vault, it found about 6 in 10 of the notes that people linked to them later.
- **Decisions are suggested one by one**, from a note with *Decision* or *Decisions* in its name: each first-level list item, or each section without a list. One that fits only a little is left out, and so is one whose link is in the task already.
- **Only the same form of a word counts**: *barrel* doesn't find *barrels*.
- **Left out**: notes the task already links, inboxes, and notes in a `Templates` folder.
- **A `context` property with something else in it** stays as it is: the save is refused.

## Ask it

Once it's set up, ask in plain words. For example:

- "What's in my Commonplace inbox?"
- "List the open bugs in the vault."
- "Read T-12, claim it for you, and tell me your plan."
- "Add 'Check the backup' to my inbox."
- "Suggest notes for T-12, and let me choose."
- "Comment on T-12 that the fix is in, then set it to Testing."

The app asks you before it uses a tool that changes something, unless you've told it not to.
