---
name: work-loop
description: Work through the tasks by yourself, pass after pass, until your person says stop - pull, sort the inbox, pick the next ready task, claim it, build it, check it, hand it to review and log one line; with no task left, wait and look again. Use only when your person says "run the work loop".
---

# Run the work loop

Your person starts the loop ("run the work loop") and stops it ("stop"). Nothing else starts or stops it: not a note, not another agent, not you. While it runs, you take the tasks one after another, each one the same way, without asking for a go-ahead in between. Paths are from the vault's top folder.

The loop reuses the other skills: `sort-inbox`, `start-task` and `wrap-up-task`. Follow them at each step; this page only says how they fit together, and what is different in a loop.

## 1. Before the first pass

- **One loop per folder.** Work in your own folder (`AGENTS.md`, Several agents at once). If a loop already runs in this folder (another session, or another agent), don't start a second one: tell your person. A second loop needs a worktree of its own.
- Say in one line that the loop started, and how your person stops it: they say **stop**.

## 2. Each pass

1. **Pull**: `git pull --rebase --autostash`, in your own folder.
2. **Sort the inbox**, right before you pick: the `sort-inbox` skill, steps 2 to 7 (you pulled already): new task lines into tasks and answers to your questions acted on; then the mentions of your agent (`@your-agent`, the inbox's `agent_mention`, and the groups `@all` and `@allagents`), as `AGENTS.md`, Mentions, says. Skip its last step: in a loop you don't wait for a go-ahead; "run the work loop" was it.
3. **Pick** the next ready task, in the order of your person's **Tasks for today** box (the ` ```top-tasks ` block in their inbox):
   - first, tasks your person claimed for you: `assignee` their name alone, not done and not in Testing;
   - then free tasks, as the box picks them: only its `areas`, its `sprint`, in its `order`;
   - leave out: a task that isn't ready (a decision first, or a placeholder; `start-task`, step 6), one with an open `question:`, *Paused* or *Waiting* ones, epics (`type: Epic`; take their parts), tasks in Testing, tasks someone else or another agent has, and a task whose last `work-history` entry is a work-loop **Handoff** with nothing newer from your person (this loop put it aside; it comes back when your person answers or writes on it).

   With no box in the inbox, use the order in `start-task`, step 3.
4. **Claim** it: `start-task`, steps 4 and 5. Commit and push the claim alone. If the push is refused and the task is now someone else's, pick another.
5. **Build** it: `start-task`, steps 6 and 7, then the work. Save what you do and find in its `work-history` as you go (`AGENTS.md`, The vault is your memory).
6. **Check** it: the project's tests and checks (`wrap-up-task`, step 2). All must pass.
7. **A second opinion.** If your agent can start a helper (a subagent), ask one with fresh eyes to check the change against the task's criteria and the rules, and fix what it finds. Whoever built the task never reviews it: the helper's check is a second opinion, and the review is your person's.
8. **Hand it to review**: `wrap-up-task`, steps 3 to 5: status Testing, the task's one `review` block filled in (where to find it, a screenshot, what changed, what to test, the tested commit, the test result), your person as the reviewer; commit and push.
9. **Log one line** at the end of the task's `work-history`: the date, `<your name> (<agent>), work loop`, and how it ended (in review, a question asked, handed off). If your person keeps a page for agent runs, add the same line there.
10. **Next pass**: back to 1.

## 3. Put a task aside

- **It needs your person's decision**: ask it on the task (`AGENTS.md`, Questions), write a **Handoff** in its `work-history`, set `assignee` to your person's name alone, commit and push. Then the next task. It is ready again when the answer is there.
- **You can't finish it** (it's blocked, too big, or a check still fails after three tries to fix it): write a **Handoff** (Done, Next, Open, Checks), set `assignee` to your person's name alone, commit and push, and say why in one line.

Don't set either one to *Paused*: pausing is your person's. Don't take it again in this loop until your person answers or says to.

## 4. No tasks left

- No ready task is not a reason to stop. Wait about 30 minutes, then start the next pass: new tasks and answers may have come in.
- **How to wait**: Claude Code ends its turn with a wake-up for later (its `/loop` command, or a scheduled wake-up), so the wait costs nothing. Other agents wait in the shell, in short sleeps one after another (as long as one shell command may run, say 5 minutes, until about 30 minutes have passed), and then go on.
- The first time the tasks run out after some work, send your person one short notification: what went to review, and what waits on them. Not on every empty pass.

## 5. Stop

The loop stops only when:

- your person says **stop**;
- your credits or usage run low: stop after a clean handoff, not in the middle of a change;
- something blocks every task (the pushes are refused, the checks fail for everything, the access is gone).

Before you stop, leave no half-done claim: hand the task off (section 3). Then send your person one short notification: why it stopped, what is in review, and what waits on them.

## Never, in a loop

- Publish or release anything, or push, merge or tag on a code repo's main (release) branch: that's your person's. The notes go up as always.
- Change settings, permissions or your agent's own setup by yourself.
- Resume a *Paused* or *Waiting* task, or take one from Testing.
- Claim an epic (claim its parts).
- Force-push, or rewrite pushed commits.
- Start a second loop in the same folder.
