---
parent: "[[How To]]"
---

# Run a work loop

> [!TIP]
> **tl;dr:** Tell your agent **run the work loop**. It takes your tasks one after another and hands each to you for review, until you say **stop**.

In a work loop your AI agent (Claude Code, Codex or another) works through the tasks by itself. It follows the `work-loop` skill in `.agents/skills/work-loop/SKILL.md`, with the [rules for AI agents](../AGENTS.md#the-work-loop). You start it and you stop it; nothing else does.

## Start it

1. Open your agent in the notes repo, in a folder of its own ([several agents at once](../AGENTS.md#several-agents-at-once)).
2. Put the tasks in order: your inbox's **Tasks for today** box sets which tasks come first, and **Claim** gives your agent a task before the free ones ([Use your inbox](Use%20your%20inbox.md#tasks-for-today)).
3. Say:

```text
Run the work loop.
```

## What it does

Pass after pass, your agent:

1. pulls, and sorts your inbox: new tasks, your answers, mentions of `@your-agent`;
2. picks the next ready task in the order of your Tasks for today box, and claims it;
3. builds it and runs the project's checks; if it can start a helper, the helper checks the work too;
4. hands it to you for review: the task goes to Testing with a review block, and shows under *For review* in your inbox;
5. writes one line in the task's Work History, then starts the next pass.

A task that needs your decision gets a question, which shows in your inbox's *Needs attention*; your agent puts it aside and goes on. A task it can't finish gets a [handoff](Switch%20AI%20agents.md#a-handoff). With no task left, it waits about 30 minutes and looks again.

You get one short notification when the tasks run out, and one when the loop stops.

## Stop it

Say **stop**. Your agent finishes or hands off the task it's on, and tells you what is in review. It also stops by itself when its credits run low, or when something blocks every task.

## What it never does

- Publish or release anything, or push to a code repo's main branch: those stay yours.
- Change settings or permissions.
- Resume a task you paused, or take one from review.
- Claim an epic (it claims the epic's parts), or force-push.
- Run twice in the same folder.

Don't want a loop? Delete the `work-loop` skill (and its pointer in `.claude/skills/`) and the *The work loop* part of `AGENTS.md`.
