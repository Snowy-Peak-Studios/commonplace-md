---
parent: "[[Home]]"
owner: Your name
github: your-github-login
agent_mention: your-agent
---

# Inbox

The shared inbox: write here first, sort it later. The Inbox button opens it, unless you have an inbox of your own in `Notes/Inboxes/` (see [[Your name]]).

## Tasks for today

Put your GitHub login in `github` above to make this one yours. First, how the current sprint is going and your share of it: the ` ```sprint ` block with `show: progress`. Below it, the top three free tasks you could start; **Claim** makes one yours. It's the ` Free tasks are shared until someone claims them. Claim assigns this inbox owner; starting an unassigned task assigns the current person. Use `sprint: off` in the top-tasks block to include the whole backlog.

```top-tasks ` block, and its lines say what it shows (the [[Home]] page says what each means): change them, move the block, or put one on any page.

```sprint
sprint: current
show: progress
owner: Your name
login: your-github-login
```

```top-tasks
range: 3
areas:
order: priority-newest
sprint: current-then-next
owner: Your name
fields: parent, state, priority, area
```

Each field has its own column, including an empty space for tasks without a parent. Long parent names show in full on hover; on a narrow screen, fields sit below the title.

## Needs attention

*What waits on you: tasks assigned to you, questions on tasks, and the places that mention you, in one box. Answer a question on its task.*

```needs-attention
show: reviews, questions, mentions, assignments
review-statuses: Testing
owner: Your name
login: your-github-login
```

`show: reviews` puts For review first. Reviews stay until their task leaves Testing; Seen does not dismiss them. A declared reviewer takes precedence over the assignee. `review-statuses: Testing` can name other review statuses, separated by commas. [[Review the example vault]] shows one.

`show:` is what the box shows: `questions, mentions` in one box, or add assignments as above. A separate block makes another box, as in [[Your name]]. `owner:` is whose questions (your name), `login:` whose mentions (your GitHub login).

## New tasks

*Write anything that should become a task: your agent turns each item into a task note. The block works on any page.*

```new-tasks
owner: Your name
- Try the app on a second device
- Add three books to the [[Reading list.csv|reading list]]
```

## Notes

*Thoughts that aren't tasks. They stay here.*

- The [[Guide]] shows everything a note can hold.
