# Working with AI agents

[README](../README.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

## Working with AI agents (optional)

<img src="images/illustrations/people-and-agents.png" alt="A pixel-art friendly blue flame spirit beside a handwritten note, a quill and an ink bottle" width="240" height="240">

AI agents that can run git (Claude Code, Codex and others) can work in your vault beside you. The example vault comes with the rules for them: `AGENTS.md`, which any agent reads, and `CLAUDE.md`, which loads it for Claude Code, plus [step-by-step skills](#the-skills) for the jobs they do. With them, an agent:

- pulls first, and reads the **current goals** on the Task Board, so what it picks and proposes serves them;
- reads **your inbox**, and every ` ```new-tasks ` block with your name anywhere in the vault, and turns what you wrote there into task notes, with IDs and acceptance criteria;
- picks a free task and **claims** it (status and assignee, committed and pushed) before it changes anything, so two agents never work on the same task;
- **works beside other agents** at the same time, each in its own git worktree, so no one's pull or commit touches another's work ([Several agents at once](#several-agents-at-once));
- keeps the Task Board and the other notes up to date, and writes what it did and the commit into the task when it's done;
- **saves its memory in the vault**: reports, decisions and checks on the task, what you told it in the project's note when there's no task, and a handoff before it stops, so [another agent can carry on](#switch-agents) without its chat;
- asks you on the task when it needs a decision, with a line under **Needs attention** in your inbox that links to it, and works on something else while it waits.
- when you say **run the work loop**, takes the tasks one after another and hands each to you for review, until you say stop ([The work loop](#the-work-loop)).
- **uses fewer credits** on ordinary work: scripts and fixed commands first, searching instead of reading the whole vault, a code graph before changing code, and bookkeeping handed to a subagent on a smaller model, if your agent has one.

No git, or just asking from a chat? The [AI app connector](connector.md) lets Claude, Codex and other AI apps on your computer read your vault, see your inbox, claim tasks and comment, the same way.

This is how the makers of Commonplace.md use it with their own agents: these are our rules and skills, made general. Change them to fit how you work.

### The skills

Each skill is one file, `.agents/skills/<name>/SKILL.md`, that walks an agent through one job step by step. Agents that know skills (Codex, Claude Code and others) find them there; Claude Code through the short pointers in `.claude/skills/`. Any other agent can be told to read the file.

| Skill | What it does |
| --- | --- |
| [`move-in`](../example-vault/.agents/skills/move-in/SKILL.md) | Moves exported notes and tasks into a new or existing vault, preserving links, attachments and task relationships, with a loss report. |
| [`sort-inbox`](../example-vault/.agents/skills/sort-inbox/SKILL.md) | Starts a session: pulls, reads the current goals, turns your New tasks into task notes, acts on your answers, commits and pushes. |
| [`start-task`](../example-vault/.agents/skills/start-task/SKILL.md) | Picks or makes a task, claims it before any other change, checks it still fits, and plans it. |
| [`wrap-up-task`](../example-vault/.agents/skills/wrap-up-task/SKILL.md) | Checks every acceptance criterion, marks the task Done (or splits off what's left), keeps the notes in step, commits and pushes. |
| [`public-check`](../example-vault/.agents/skills/public-check/SKILL.md) | Before a push to a public repo: checks the files and the commits for names, emails, tokens, private repo names and task IDs. |
| [`work-loop`](../example-vault/.agents/skills/work-loop/SKILL.md) | When you say "run the work loop": takes the tasks one after another (sorts the inbox, picks, claims, builds, checks, hands to review), and waits and looks again when none are left, until you say stop. |

Not using the example vault? Copy the `.agents` and `.claude` folders and [`AGENTS.md`](../example-vault/AGENTS.md) into your repo, and change the paths in them to yours.

### Set it up

1. Keep `AGENTS.md`, `CLAUDE.md` and the `.agents` and `.claude` folders at the top of the notes repo, where agents look for them. If the vault is in a folder (say `notes/`), move them up to the repo's top and put the folder in front of the paths in them and in the skills (`notes/Home.md`, `notes/Tasks/`, ...).
2. Give each person an inbox in `Notes/Inboxes/` (or use the shared `Notes/Inbox.md`), with `owner` their name and `github` their GitHub login.
3. Set the agent's git `user.name` (`git config user.name`) to the inbox's `owner`, so the agent finds its person's inbox.
4. Optional: fill in the **Areas** table on the Task Board, so each person's agents pick only their own tasks.
5. **The first time** an agent works in the vault, it asks one question: quick or advanced set-up?
   - **Quick** keeps all the rules and [skills](#the-skills) as they are, with no questions about them.
   - **Advanced** asks up to six short questions in one message: which tasks the agent may start, who closes a finished task, when it pushes, how many agents work here, which extras you don't want, and any rules of your own. Each has a default, so "rest default" is a fine answer. A rule of your own can be **local** (this vault) or **global** (your agent's own user-level rules, for all your projects).

   Your answers go in a short list at the top of `AGENTS.md`, **Our choices**, which wins over the rules and skills below it. No rule is deleted, so you can change your mind any time: ask your agent, or edit the list.

### Move in from another tool

Use the [move-in skill](../example-vault/.agents/skills/move-in/SKILL.md) with a Markdown folder, Azure DevOps wiki/Boards export, Jira export or wiki HTML export. It follows the existing [setup prompt](getting-started.md#set-it-up-with-github) for a new repo or a repo that needs a vault, and preserves an existing vault's files and settings. The app has no built-in importer for these sources.

Copy this prompt into your agent, replacing the brackets:

```text
Use the move-in skill at .agents/skills/move-in/SKILL.md to move my exported notes/tasks
from [source tool and export location] into Commonplace.md. Ask whether to use a new
private notes repo or an existing repo, and agree on its branch, vault folder and task-ID scheme.
For setup, use the Commonplace.md getting-started guide's existing setup prompt.
Keep raw exports outside the target and preserve existing files. Show mappings and any
missing content or broken links, then validate the pages, attachments and Task Board.
Keep the source unchanged. Do not publish or push until I authorize the destination and branch.
Never ask me to paste a token.
```

The [how-to](../example-vault/How%20To/Move%20in%20from%20another%20tool.md) is also included in the Feature guide vault. Review the migration's mapping and loss report before retiring the source workflow.

### Every day

1. You write in your inbox from the app, on your phone or anywhere: new tasks, notes, answers.
2. The agent pulls, sorts the inbox into tasks, claims one and works on it.
3. When it needs you, it writes the question on the task, with a line under **Needs attention** linking to it. You answer on the task, and the agent picks it up next time.
4. The agent pushes after every commit, so the app shows its changes on your phone at once.
5. Each task an agent has in progress shows its last update, on the board and on the task: how long ago, and its last step. After 3 hours without one it says **Check this**: the session may have stopped. Any saved change to the task's note counts, also yours ([how it's counted](blocks.md#board)).

To start a session, open the agent in the notes repo and paste:

```text
Read AGENTS.md and follow it: pull, read the current goals and my inbox, and sort my new tasks into
task notes. Then tell me which task you'd pick next and why, and wait for my go-ahead before you start it.
```

### The work loop

You can let your agent work through the tasks by itself. Say **run the work loop**, and it follows the [`work-loop`](../example-vault/.agents/skills/work-loop/SKILL.md) skill until you say **stop**; nothing else starts or stops it. It works the same with Claude Code, Codex or another agent.

- **Pass after pass**, it pulls, sorts your inbox (new tasks, your answers, mentions of it), picks the next ready task in the order of your inbox's **Tasks for today** box (tasks you claimed for it first), claims it, builds it, runs the checks, and hands it to you in **Testing** with a review block. If it can start a helper, the helper checks the work first: whoever built a task never reviews it. Then one line in the task's Work History, and the next pass.
- **Put aside**: a task that needs your decision gets a question on the task; one it can't finish gets a handoff. It goes on with another.
- **No tasks left** isn't a reason to stop: it waits about 30 minutes and looks again. Claude Code sets a wake-up for later; other agents wait in the shell.
- **It stops** when you say stop, when its credits run low, or when something blocks every task. It sends you one short notification then, and one when the tasks first run out.
- **Never** in a loop: publish or release, push to a code repo's main branch, change settings or permissions, resume a task you paused, claim an epic, force-push, or run twice in the same folder.

How to start and stop one: [Run a work loop](../example-vault/How%20To/Run%20a%20work%20loop.md). A vault on this device that starts with the example vault has it; untick **The work loop for AI agents** in the dialog to leave it out.

### Several agents at once

You can run two agents at the same time (Claude Code and Codex, say), or one agent while you edit on your computer. Each needs a folder of its own, so one's pull or commit never touches the other's unsaved work. Git does this with **worktrees**: more folders of the same repo, each on its own branch. The rules are in [`AGENTS.md`](../example-vault/AGENTS.md#several-agents-at-once); in short:

1. **Each agent gets its own worktree of the vault**, made once next to it, and works, pulls and commits only there:

   ```sh
   git worktree add -b codex-work ../my-vault-codex origin/main
   git push origin HEAD:main      # from that folder, after each commit
   ```

2. **Claims and changes to a task's `assets` block are pushed at once**, so the other agent sees what's taken before it claims. Two tasks that plan the same file wait for each other.
3. **Code next to the vault** gets a worktree and a branch for each task. At the end the branch is rebased onto the working branch and that branch moves forward to it; the agent that finishes second sorts out any clash:

   ```sh
   git worktree add -b task-12 ../my-app-task-12 dev   # start
   git rebase dev                                       # done: in ../my-app-task-12
   git merge --ff-only task-12                          # then in the app's own folder, and push
   git worktree remove ../my-app-task-12 && git branch -d task-12
   ```

4. **Keep files a tool makes out of git** (builds, code graphs, version numbers raised in every commit): every pair of branches clashes on them.

Nobody pulls with `--autostash` in a folder where someone else is working: it puts their unsaved changes away for a moment.

### Switch agents

*Don't rely on your agent's memory: make your own vault with all the answers.* An agent's chat and its own memory end with the session, and another agent never sees them. So the rules have every agent keep the project's facts in the vault: what it did and found in the task's Work History, what to test in its Review block, questions and decisions on the task, lasting knowledge on the page about the topic. Before it stops in the middle of a task, it writes a **handoff** (Done, Next, Open, Checks) and gives the task back to you; the next agent, Claude Code, Codex or another, reads the task and starts from **Next**. An unfinished task shows its last handoff above its text, and **Copy for a new session** copies the next step, the open questions and the checks.

[Switch AI agents](../example-vault/How%20To/Switch%20AI%20agents.md) shows where each thing goes, the handoff, and what to paste into the new agent; [Try the app on a phone](../example-vault/Tasks/Try%20the%20app%20on%20a%20phone.md) has a saved handoff. Agents save short facts, not chats, and a vault only on one device stays there.

## Helping someone suggest an improvement

Only prepare a suggestion when the person explicitly asks to share it. Use the idea they provide for sharing; do not attach vault text, paths, repository names, credentials, personal details or diagnostic data automatically. Offer a short draft about their goal, difficulty and proposed improvement. Let the person review and submit it.

The [suggestion form](https://forms.gle/g1jpgpvoDM7g3xpC6) requests no name or email. Google processes responses and the maintainer reads them; do not promise anonymity. Use the plain link unless you have an actual Google Forms **Get pre-filled link** URL from the form owner. Do not invent field IDs or append guessed parameters to the short link. Check that the generated link still works signed out. A pre-filled URL exposes its text to the provider when opened; get approval for that text first. The plain link is the fallback.

The alternative is the [GitHub issue composer](https://github.com/Snowy-Peak-Studios/commonplace-md/issues/new): an account is needed and the issue and profile are public. After approval of the draft, its URL can use URL-encoded title and body parameters. Keep a plain composer link as a fallback and never submit it for the person. The floating box's destination changes only through a maintainer release; do not switch channels or publish a release yourself.
