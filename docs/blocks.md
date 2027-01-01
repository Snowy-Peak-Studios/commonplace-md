# Block reference

[README](../README.md) · [Markdown basics and live examples](markdown-and-blocks.md)

Blocks turn a part of a Markdown note into a view, a capture box or a named section. Write three backticks, the block name, its contents, and a closing line of three backticks. In Commonplace.md, switch to **Read** to use it. On GitHub and in other Markdown readers, app-specific blocks show their source.

In **Edit**, **Insert** in the editing row beside the formatting controls, lists every block here, with a preview of how it looks, and adds it at the cursor. Block names are case insensitive. In **Read**, each block has a fold button; its folded state is saved on this device for this note. Headings fold their section too. PDF export includes folded content. Put app blocks directly in the note; views inside an embedded page may keep their source instead of becoming interactive. Task and sprint views need the project's task settings and matching notes. Being able to see a view does not grant permission to change its files.

| Block | What it shows |
| --- | --- |
| [top-tasks](#top-tasks) | Tasks to work on and Claim |
| [needs-attention](#needs-attention) | Reviews, questions, mentions and assignments |
| [new-tasks](#new-tasks) | Ideas for a person's agent to sort |
| [inbox-overview](#inbox-overview) | A private overview of selected inboxes |
| [subtasks](#subtasks) | A task's children and progress |
| [relations](#relations) | Links between tasks |
| [github-issue](#github-issue) | Read-only details for one issue, loaded when you ask |
| [task-history](#task-history) | Work notes, commit links and saved field changes in one timeline |
| [commits](#commits) | A task's saved commit links |
| [assets](#assets) | The files and assets a task expects to occupy |
| [occupied](#occupied) | The assets tasks in progress occupy now, and overlaps |
| [local-only-links](#local-only-links) | Links from shared notes into a `_local_only` folder |
| [sprint-chart](#sprint-chart) | Historical burndown or velocity, with a data table |
| [sprint](#sprint) | A sprint's progress and tasks |
| [board](#board) | Task cards in status columns |
| [delivery-plan](#delivery-plan) | Tasks on a timeline of sprints, one row per epic or area |
| [calendar](#calendar) | Notes and tasks on their dates, by day, week or month |
| [meal-plan](#meal-plan) | A week's meals from your recipe notes, and one shopping list for them |
| [recipe-suggestions](#recipe-suggestions) | Recipes you haven't cooked for a while, from the cooking dates you write down |
| [ready-tasks](#ready-tasks) | Tasks that can start now, what each unblocks, and what waits |
| [date-reminders](#date-reminders) | Open tasks due today or overdue, from their due dates |
| [ai-work-time](#ai-work-time) | Recorded AI work time grouped as a chart |
| [base](#base) | Tables with filters, formulas and views |
| [rating](#rating) | The note's 0 to 5 stars, to press |
| [toc](#toc) | The page's headings, as links |
| [subpages](#subpages) | The pages under this one, from their `parent` property |
| [mermaid](#mermaid) | A diagram written as text |
| [review](#review) | What a task changed and what to test, for its reviewer |
| [description](#description), [acceptance-criteria](#acceptance-criteria), [comments](#comments), [work-history](#work-history) | Named sections containing Markdown |

## top-tasks

Shows the work queue, including tasks already claimed for the person and free tasks they can start. **Claim** assigns a free task to the block's owner. Questions, placeholders, dependencies and postponed tasks affect which work is ready. Reviews belong in `needs-attention`.

```top-tasks
range: 3
areas: Features, Docs
order: priority-oldest
sprint: current-only
owner: Your name
fields: parent, state, priority, area
```

| Option | Values and default |
| --- | --- |
| `range` | Number of free suggestions, clamped to 1–20. Default: 3. Older blocks may use `count`. Claimed tasks can make the box longer. |
| `areas` | Comma-separated areas, optionally in brackets. Empty or omitted: any area. |
| `order` | `priority-newest`, `priority-oldest`, `newest`, `oldest`, `rice`. Default: `priority-newest`. Priority orders put the highest priority first; the second word breaks ties. `rice` puts the highest RICE score first, unscored tasks last. |
| `sprint` | `current-only`, `current-then-next`, `off`. Default: `off`. The second option uses the next sprint when the current one has no work left. |
| `owner` | The person Claim assigns work to. Required for claiming: with no owner, nothing can be claimed. There is no fallback to the page's owner or signed-in user. |
| `fields` | Comma-separated detail names, in display order. Default: `state, priority, area`. `parent` shows the parent task, `state` shows readiness and `rice` the RICE score; other names select task fields or properties. An empty `fields:` line shows no extra details. Name and Claim always remain. |

**RICE scoring.** A task's score is `reach x impact x confidence% / effort`, from its `reach`, `impact`, `confidence` and `effort` properties: how much it serves per sprint, how much it matters (0.5–3), how sure the estimate is (percent) and the effort in days. An agent that knows the values fills them in; a task without all four isn't scored and ranks last with `order: rice`. Add `rice` to `fields` to show the score in the box.

The box indicates when range, order or fields use defaults. Options belong in the block, rather than in the page's front matter. See [Use your inbox](../example-vault/How%20To/Use%20your%20inbox.md#tasks-for-today) for queue actions.

Unassigned tasks form a shared backlog: give each person a `top-tasks` block with their own `owner`, the shared `areas`, and `sprint: off` to include unplanned tasks too. Claim saves In Progress and the block owner together. When someone else took the task first, it says who has it and changes nothing. Starting an unassigned task through its status, a board or the editor assigns the signed-in person (their inbox name, or GitHub handle). Existing assignees and epics stay unchanged. Local vaults use the explicitly configured own inbox owner; without an identity the assignee stays empty. This also works with Sprint disabled.

## needs-attention

Shows items that wait on a person. Reviews appear first when selected, each with its task's [review](#review) summary; they remain until the task leaves its review status. Questions come from task `question` properties. Mentions use a GitHub login, and include `@all` and `@allhumans` when an inbox of the vault has that login. Seen can dismiss mentions and assignments, but cannot approve a review.

```needs-attention
show: reviews, questions, mentions, assignments
review-statuses: Testing
owner: Your name
login: your-github-login
```

| Option | Values and default |
| --- | --- |
| `show` | Any comma-separated selection of `reviews`, `questions`, `mentions`, `assignments`; `all` selects all four. Default: `questions, mentions`. `both` also means questions and mentions. Singular names are accepted. |
| `review-statuses` | Comma-separated statuses to review. Default: `Testing`. Used when `reviews` is selected. A declared reviewer takes precedence over the assignee; the assignee is the fallback. |
| `owner` | The person's name for questions, reviews and assignments. Write it explicitly; it is separate from `login`. |
| `login` | GitHub login for mentions, with or without `@`. Omitted or empty: no mention identity. |

No owner identity is inferred from the page's `owner` property. A missing or unrecognised `show` uses the default selection.

## new-tasks

To include context, put the cursor on the intended idea in the multiline box and paste an image or file when the clipboard provides file data, or choose **Attach file** (desktop and phone). The file is saved in this vault's Attachments folder, or beside the inbox when none is configured. Its Markdown link is added to that line; pictures have a preview and other files keep a readable filename. **Add** saves the note with the link; after **Keep changes**, press **Save**. Files are limited to 10 MiB, and PDFs and recordings to 25 MiB. A failed upload keeps your text and offers **Retry attachment**. When an agent turns the idea into a task, it carries the link into the new task note; the attachment stays in the vault after the capture is cleared.

Captures ideas on any page. Use the multiline box to write or paste several ideas, one per line (bullets are optional), then press **Add**: it saves the note at once, with any other unsaved changes in it (a commit in a GitHub vault, the file in a folder on this device). If that fails, the ideas stay in the list as an unsaved change: press **Save** to try again. **Enter** adds a line. **Edit list** puts all items in the same box so you can revise or delete several at once; each item also has Edit and Remove. After **Keep changes** or Remove, press **Save**. The block keeps its `owner:` line, and agents still read one idea per Markdown list item. Your agent turns them into task notes according to your vault's rules. The block itself does not create or assign task notes.

```new-tasks
owner: Your name
- Add a reading list
- Write a short setup guide
```

`owner` is the only setting. It names the person whose agent sorts these items; it does not fall back to the page's owner. With no owner, the box says that no agent sorts it. Write one item per line; use `- ` for clarity. The contents are capture text, not a YAML task definition. Images or attachment links may be part of an item.

## inbox-overview

Combines selected inboxes for reading in a private dashboard. It runs only in the private browser-local note selected in **Settings → This device → Set up inbox overview**. A shared note or an embed cannot run it. Use that setup screen to create source bindings; the example below has none and reads nothing.

```inbox-overview
context: My inbox
show: [reviews, questions, assignments, mentions, new-tasks]
review-statuses: [Testing]
refresh: manual
limit: 50
sources: []
```

| Option | Values and default |
| --- | --- |
| `context` | Display name. Default: `My inbox`. |
| `show` | Non-empty list of `reviews`, `questions`, `assignments`, `mentions`, `new-tasks`. Default: all five. |
| `review-statuses` | Non-empty list of review statuses. Default: `[Testing]`. |
| `refresh` | Only `manual` is supported; also the default. Opening the selected dashboard reads sources; **Refresh selected vaults** reads them again. |
| `limit` | Whole number from 1 to 200. Default: 50. |
| `sources` | Up to 50 explicit, distinct source bindings. Default: `[]`. No automatic discovery. |

Each source is a YAML mapping:

| Source property | Meaning |
| --- | --- |
| `kind` | Required: `github`, `browser` or `folder`. |
| `inbox` | Required: exact relative path to the inbox Markdown file, inside the vault. |
| `person` | Required: the person's name in that vault. |
| `login` | Optional: GitHub login for mentions, with or without `@`. |
| `owner`, `repo`, `branch` | Required for GitHub sources. Exact repository owner, name and branch. |
| `folder` | Optional for GitHub: vault folder within the repository, empty for its root. |
| `vault` | Required for browser/folder sources: the existing local vault ID on this device. |

Bindings must match a vault already configured on the device. Paths cannot be absolute, use parent steps or include dot folders. Unsupported options, invalid limits and duplicate sources are rejected. Do not put tokens in a block. Keep real source bindings in the private dashboard; back it up and configure it separately on each device. Open a row to act in its source vault. [Overview setup and access states](../example-vault/How%20To/Use%20your%20inbox.md#one-overview-of-selected-inboxes).

## subtasks

Shows a task's child tasks, statuses and progress. On the task's own page, **Add subtask** is available when the project and permissions allow it.

```subtasks
```

The optional `task` property selects another task by name, ID or wikilink. On another page the view is for reading; make changes on the task itself.

```subtasks
task: Get set up
```

Default: the current task. The project's parent-task field defines the relationship. Outside a task, an empty block keeps its source; a view with no content on its own task may be hidden.

## relations

Shows a task's links to other tasks and the links back to it. Relations include blocked by, related to, comes after and comes before; the relevant fields must be enabled in the project's task settings.

```relations
task: Add a reading list
```

The only applicable option is `task`: a name, ID or wikilink. Default: the current task. Leave the block empty on its own task page. Views of other tasks are for reading; edit relations on the task itself. An empty block outside a task keeps its source.

## commits

Shows the entries saved in a task's `commits` property, as links. It does not search Git history or populate that property by itself. The optional [Task commits Action](../tools/task-commits/task-commits.yml) can fill it from commit messages.

```commits
task: Get set up
```

The only applicable option is `task`: a name, ID or wikilink. Default: the current task. Leave the block empty on its own task page. A task with this block shows commits here instead of repeating them in its properties box. On a task with its own [task-history](#task-history) block, those links join that timeline and this separate box is hidden.

## task-history

Shows one timeline of saved work notes, commit links and a task note's committed property changes, newest dated entry first. Unknown dates remain visible at the end in their saved order. Field rows show author, old and new values and a commit link; body edits appear as **Text changed**. Custom properties are included; YAML formatting alone does not count as a change.

```task-history
task: Get set up
```

Use the block on its own task for saved work notes and commit links:

~~~markdown
```task-history
- 2026-01-03: Checked the new layout.
- 2026-01-02T10:00:00Z · [abcdef0](https://github.com/example/notes/commit/abcdef0123456789) Update the guide
```
~~~

Work entries contain Markdown, including indented continuation paragraphs. A top-level bullet or dated line starts an entry. Use ISO dates (`YYYY-MM-DD`, or a timestamp with a time zone) for sorting. Another block inside an entry shows as code. An optional `task:` line instead shows another task by name, ID or wikilink; do not combine this option with a work log. **Insert > Task history** adds it. New blank tasks use this one block after Comments. The optional Task commits Action writes links into it. No block means no history requests.

Older tasks keep working: this block also reads the old `work-history` text, `commits` property and `commits` block and replaces those separate visible boxes with this timeline. Duplicate commit links appear once; source text is unchanged. Notes without task-history keep their old sections.

An unfinished task with a saved **Handoff** in its `task-history` or `work-history` also shows the newest one above its text, as **Last handoff**: Done, Next, Open and Checks. **Copy for a new session** copies the task's name, the next step, the open questions and the checks. Start the entry with `**Handoff**`, after its date if it has one; the last one written counts, unless the dates say another is newer. The copy holds only words the box shows. A finished task doesn't show it, and nothing is added to the note. [How a handoff is written](../example-vault/How%20To/Switch%20AI%20agents.md#a-handoff).

GitHub vaults read ten path commits at a time; **Load older** gets the next page. Each commit is compared with its first parent, including field additions and removals. Pages stay pinned to the loaded branch revision; reload the note from GitHub to see newer saves. Only changes committed on that branch are included: drafts, queued offline edits and another branch's work are absent. History follows this exact path, so commits before a rename are not followed. Merge changes are relative to the first parent, rather than a separate timeline of every merged branch. This is Git history, not a tamper-proof audit log; author names and dates come from commits.

A local vault shows its stored work notes and commit links, explains that GitHub field history is unavailable, and makes no GitHub call. No path history shows an empty message. Connection, read-access, rate-limit and historical parsing errors show **History unavailable** with **Retry history**. Reads use the vault owner's token and never replace the note's device copy. Loading another task stays in the same vault.

## sprint-chart

Draws saved sprint history as a chart with an expandable **Chart data** table. Add it with **Insert → Sprint chart**. No block means no chart or history requests.

```sprint-chart
show: burndown
sprint: current
```

Use `show: velocity` and `range: 6` for the six most recent ended sprints. Burndown defaults to the sprint whose page contains the block, otherwise the current sprint. The `sprint:` option accepts a name or wikilink as well as `current` or `next`. The latter reports when the sprint has not started yet. Velocity ignores `sprint:`. `range` is 1–12, default 6; it applies only to velocity. An invalid option shows a message.

**Burndown** starts with open work immediately before the first day (UTC), then shows open work at each UTC day's end. Today includes only committed work reachable from the loaded branch revision; future days have no actual values. The dashed ideal runs from the starting open work to zero at the end of the last day. A sprint lasts 1–90 days. New, removed, reassigned or re-estimated tasks change the actual line. If the starting scope is zero, the ideal is zero too.

**Velocity** is successful completion at each past sprint's end, oldest to newest. A later reopening or deletion does not change that earlier saved snapshot. Epics are excluded from both charts. Cancelled work leaves the burndown but is not completed velocity. Successful completion uses the last configured task status. Velocity flags completed notes with no sprint in its historical snapshots. Bars reflect sprint links saved then, so later backfills do not rewrite them; check unlinked completions before treating velocity as total throughput.

Estimates are summed only when all relevant historical tasks have finite, nonnegative estimates. Otherwise the entire chart uses task counts and says why. Zero is a valid estimate. The current task folder, field names, status list and sprint definitions apply to historical notes; older schemas are not migrated automatically.

GitHub vaults read branch commits, historical trees and task blobs through the vault owner's token. Snapshots stay inside the vault folder, never overwrite the editable device copy, and include tasks that no longer exist today. Reload from GitHub for newer history. Drafts and queued offline saves are absent. Git commit timestamps are the source, not a tamper-proof activity log.

Local browser and local folder vaults say history is unavailable: the browser has no local Git reader. Remote vaults with a folder copy still use the GitHub API. Missing access, offline/API failures, malformed historical YAML, incomplete trees and oversized snapshots show a message and **Retry chart**, never a partial chart. The reader allows up to 2000 task notes per snapshot and 5000 distinct task revisions per chart. Repeated trees and blobs are reused within the chart.

## github-issue

Prepares a task to link to an existing GitHub issue. Add it with **Insert → GitHub issue**. Nothing loads until you press **Load issue**. There is no issue creation, import, editing or automatic status synchronization.

```github-issue
issue: example-owner/example-project#123
```

The one option, `issue:`, accepts `owner/repo#number` or an HTTPS `github.com/owner/repo/issues/number` address. An empty block uses the note's `issue` front matter property instead. An explicit empty `issue:` overrides that property with no link. No reference gives **No issue linked**, with no request. No block gives no card or requests. A block in an embedded note stays as source.

The canonical link opens on GitHub. **Load issue** reads its title, open/closed state, assignee logins and label names, using your token for that repository owner (or your main token). **Refresh issue** checks again. The card keeps only those details in memory for the open note; it does not save them to the task, send task text to GitHub, or change either task or issue. A resize keeps the loaded card; changing connected credentials resets it. GitHub Issues read access may be needed on the token: [GitHub's endpoint and permissions](https://docs.github.com/en/rest/issues/issues#get-an-issue). Contents access alone is not always enough.

Invalid references, pull request numbers returned by the Issues API, missing permissions, missing issues and connection failures show a message. **Retry issue** retries an explicit read; it never creates an issue. A token is required even for public issue details. Local vaults keep the link but do not load issue details or make API calls. Only github.com issues are supported, not other hosts or enterprise installations.

To prepare without any real issues, leave the block and the note's issue property empty. The example task uses this state. Tests use fictional issues with all requests intercepted; no tracker setup or real issue is needed.

## assets

Lists the files and assets a task expects to occupy: the plan, written before the work by the person or the agent. One path per line, from the repo's root; a folder ends with `/`; a note can follow after ` # `. A line starting with `#` is a comment.

```assets
Source/Game/Player.cpp # movement
Content/Maps/Level 1.umap
Content/Characters/
```

On its task page it shows as *Occupied assets*: a file in the vault links to its page, and in a GitHub vault any other path links to the file on GitHub. What the task really changed is in its [commits](#commits). When the paths are in another GitHub repo than the vault's, for example a vault of notes about an app whose code lives elsewhere, start the block with `repo: owner/name` (and `branch: dev` for a branch other than its default): the paths then link to that repo. On a page that isn't a task the block stays as code. New tasks don't get this block by themselves: add it where it helps, for example for game engine assets two tasks shouldn't change at once.

## occupied

Lists the assets that tasks in progress occupy now, from their [assets](#assets) blocks, with the tasks on each. Where two or more tasks plan to change the same file (in any case), or a file inside a folder another task lists, the row shows a warning. Put it on a board or a home page.

```occupied
show: conflicts
```

| Option | Values and default |
| --- | --- |
| `show` | `conflicts` lists only the assets more than one task occupies. Default: every occupied asset. |

A task occupies its assets while it's in progress (its status is In Progress, or in a project without that status its second one, like Doing), or while it's claimed (it has an assignee) and not in review (Testing), paused (Paused, or the older Waiting) or finished. So a task claimed for an agent that hasn't started yet counts. Handing it to Testing, unclaiming it, pausing it or finishing it frees them, and editing its block changes them: the list is worked out from the saved tasks each time. Paths in different repos (a `repo:` line) never overlap. The same warning shows on a task's *Occupied assets* box and in the **Claim** dialog. It's a warning, not a lock: nothing stops a save.

## local-only-links

Lists every link from a note into a `_local_only` folder that isn't its own, with the note, its line, the link as written and where it leads. A `_local_only` folder (at any depth, in any case) is for notes that stay on one device: list it in the repo's `.gitignore` (`_local_only/`), so its notes are never committed. Other people and devices never have them, so a link into it leads nowhere for them. Notes inside a `_local_only` folder may link to each other.

```local-only-links
```

No option lines. It finds wikilinks, embeds and Markdown links, with relative paths, a leading `/` or encoded names (`%20`), and also links to a file that isn't there. While you edit a note, the warning bar above it names the same links in that note. A warning, not a lock: nothing stops a save. Agents can run the same check with `grep` (see the example vault's `AGENTS.md`).

## sprint

Shows a sprint's goal, dates, progress and tasks grouped by status. Under the tasks' bar, a second bar in another colour shows how much of the sprint's time is gone ("Day 6 of 14 · 9 days left"), so the two can be compared. On its own sprint page, leave the block empty:

```sprint
```

The optional `sprint` property selects `current`, `next`, a sprint name or a wikilink. Default: the current sprint note, not the current date's sprint. A named sprint remains available after its dates pass.

```sprint
sprint: Sprint 1
```

To show only how the sprint is going, for example above the top tasks in an inbox, add `show: progress`. It keeps the head, the goal and the two bars (tasks done and time gone) and leaves out the task list. `owner` adds a line with that person's share of the sprint (tasks assigned to them or to their agent), and `login` also counts tasks assigned to their GitHub login:

```sprint
sprint: current
show: progress
owner: Your name
login: your-github-login
```

**Capacity per person.** To see who has more than they can do, add `capacity` to the sprint note's properties, with each person's name and a number in the estimate's unit. A list or a map works:

```yaml
capacity: ["Alex 8", "Sam 5"]
```

```yaml
capacity:
  Alex: 8
  Sam: 5
```

The block then lists each person's planned estimate against their capacity ("10 planned of 8 points"), and marks who is over with a warning sign and by how much. It counts all their tasks in the sprint, done ones too, but not paused ones.

- Names match a task's assignee as elsewhere: any case or accents, with or without an agent (`Alex (Claude)` counts for Alex). For tasks assigned to a GitHub login, write the login: `"@alex-example 8"`.
- Someone with a capacity and no tasks shows 0. Someone with tasks and no capacity shows their estimate and is never over.
- A task without an estimate adds nothing to the sum; the line says how many there are. An assignee is read as one person, so a task with several people in it gets a line of its own and isn't added to each of them. Tasks nobody has aren't in the list.
- The number is the entry's last word, with a point for decimals (`Alex 7.5`, not `7,5`).
- An entry the app can't read, or a second one for the same person, is named under the list; the rest still count.
- Without `capacity` the block shows no such list, and neither does `show: progress`. **Start the next sprint** doesn't copy it.

| Option | Values and default |
| --- | --- |
| `sprint` | `current`, `next`, a sprint name or wikilink. Default: the sprint page the block is on. |
| `show` | `progress` for the head, goal and progress bar only. Default: everything, with the tasks by status. |
| `owner` | A person's name: adds their share of the sprint. Default: no share line. |
| `login` | A GitHub login, with or without `@`: counted as that person too. |

With no sprint going on today, a `sprint: current` block says so. Sprints and the task sprint field must be enabled and configured for the project. A block targeting another sprint is for reading. [Sprint setup](../example-vault/How%20To/Run%20sprints.md).

## board

Shows task cards in one column per status. Drag a card or use its status control to move it when you have write permission. Cards and the table views share the same task files.

```board
columns: To Do, In Progress, Testing, Done
areas: Features, Docs
type: Story, Bug
assignee: Your name
sprint: current
```

| Option | Values and default |
| --- | --- |
| `columns` | Comma-separated statuses, in display order. Default: all statuses from the project's status field. |
| `areas` | Comma-separated areas. Empty or omitted: any area. |
| `type` | Comma-separated task types. Empty or omitted: any type. |
| `assignee` | One assignee to filter by. Empty or omitted: anyone. |
| `sprint` | `current`, `next`, a sprint name or wikilink. Empty or omitted: any sprint. |
| `swimlanes` | `assignee`, `area`, `type` or `epic`. Omitted: no lanes. An empty-value lane is always present. |
| `limits` | Column names and nonnegative whole limits, comma-separated: `In Progress 5, Testing 3`. Omitted: no limits. Names match columns without case differences. |

All supplied filters apply together. Put this block directly in a note, outside embeds. Column and filter lists are comma-separated text, not YAML bracket lists. Leave out filters you do not need.

With no cards at all, the board shows *Nothing on the board.* instead of its columns. If you can write and the board has no filters, **Add task** there makes a task in the tasks folder, in the board's first column unless a new task already starts in another of its columns.

A card in progress with an agent in its assignee, like `Your name (Claude)`, also shows its last update: how long ago the task's note last changed, whoever changed it, and the newest line in its history. After 3 hours without one the card says **Check this**; its status doesn't change. The task's own page shows the same line. The time comes from the note's last commit on GitHub or a time in its history, so work the agent hasn't written down yet doesn't count. While GitHub doesn't give the commit's time, nothing is marked. A vault on the device has no commits: it uses the history's dates, and a date without a time is marked 3 hours after that day ends.

Swimlanes use the configured property names. Assignee lanes keep the saved assignee value, including any agent suffix. Area cards with multiple values appear in each matching lane. Type lanes include configured non-epic types; epics themselves are not board cards. Epic lanes follow parent links to an ancestor epic, and include empty epics as drop targets once the board has a card. A card with no matching epic appears in No epic.

With lanes, the column names, their counts and their limits stand once above all the lanes, and stay at the top while the page scrolls. All the lanes scroll sideways together, and a lane with no cards is only a thin strip you can drop a card on. Printed or as a PDF, each lane lists only its columns that have cards.

A red border around a column (with lanes: around its name) and **Over limit** mean the visible column total exceeds its limit. Counts cover all lanes and count each task once, even when it appears in several area lanes. Filters and Assigned to me reduce the visible total; this is not a repository-wide limit. Nothing blocks moving a card over the limit.

Drag to another lane and/or status column to save both changes in one note commit. On a phone, or with a keyboard, use the card’s lane and status selectors. A move to an area replaces its source area while preserving other areas; moving to No area clears all areas. No assignee, No type and No epic clear that field. Moving to an epic writes the parent link directly to that epic. Cycles, stale fields and save conflicts are refused without applying half a move. Other properties and body text are preserved. Read-only boards show the same lanes and limits without change controls.

## delivery-plan

A delivery plan, like Azure DevOps' Delivery Plans: the sprints are columns on a timeline, oldest first, and each epic (or area) is a row. Each card shows the task's ID, title, status and assignee, and opens the task. The running sprint is marked, with a **Today** line where today falls in it, and each sprint's end is marked as its release. Long titles wrap, so the columns stay narrow; when there are more sprints than fit, the timeline scrolls sideways and the row names stay in view. A done task has a check mark before its status; a cancelled one doesn't.

```delivery-plan
rows: epic
sprints: 4
past: 1
```

| Option | Values and default |
| --- | --- |
| `rows` | `epic` (a row per epic, found by following parent links up; tasks under none go to No epic) or `area` (a task with two areas shows in both rows). Default: `epic`. |
| `sprints` | How many sprints to show, 1 to 12. Default: 4. |
| `past` | How many sprints before the running one (or the next one, when none runs) to show, 0 to 12. Default: 1. With no sprint running or planned, the latest sprints show. |
| `areas` | Comma-separated areas, to show only their tasks. Empty or omitted: any area. |
| `unplanned` | `yes` adds an Unplanned column of open tasks with no sprint, to plan from. Default: `no`. |

Sprints are the notes in the sprints folder, with `start` and `end` dates ([sprint](#sprint)). A task sits in the sprint its sprint property links to. A task with no sprint but a due date sits in the sprint that holds that day, and its card says so. Epics are rows, not cards. A sprint without a start date isn't on the timeline, and the block says how many tasks are planned in sprints outside the view.

A card is flagged when a task in its `blocked_by` is still open and lands in a later sprint, or isn't planned at all.

To change the plan, drag a card to another sprint in the same row, or pick a sprint in the card's menu (on a phone, or with a keyboard). The new sprint saves in one commit; **No sprint** (or Unplanned) clears it. A task in progress stays in the running sprint: change its status first to plan it elsewhere. A task that changed since the plan was drawn isn't moved. Read-only plans show the same timeline without the menus. Put this block directly in a note, outside embeds, with sprints turned on in the task fields.

## ai-work-time

Charts the average AI work time, sample count and observed range from completed tasks in this vault. `work_time` is whole, non-negative AI minutes. It is never a measure of human work and does not promise a finish time. Invalid values, cancelled tasks and epics are excluded.

```ai-work-time
group: area-type
```

The only supported setting is `group`: `area-type` (default), `area` or `type`. Tasks need the corresponding grouping properties and valid AI time records. The block uses the project's task settings and stays inert in embedded pages.

## ready-tasks

Shows the order the tasks can be done in, from each task's **Blocked by** field:

- **Can start now:** the tasks nobody has taken that wait for no other. Each shows how many open tasks it unblocks, and which ones. The tasks that unblock the most come first, then the highest priority and the newest.
- **Waiting:** the open tasks that wait, each with the open tasks it waits for, their status and who has them.

```ready-tasks
```

It has no options. A task can start by the same rules as in [top-tasks](#top-tasks): a finished blocker doesn't count, and claimed or paused tasks and epics aren't offered. One difference: a paused task that `top-tasks` offers again after its waiting days stays out of this list until someone resumes it. Free tasks that still need a decision, or aren't written out yet, are left out, and a line says how many. A task counts as unblocked when it names this one in its Blocked by, even if it waits for others too.

Two or more tasks that block each other can never start, so a warning at the top names them. A Blocked by that leads to no task doesn't block; the row says which name it is.

The block follows the project's Task fields, so renamed properties, another tasks folder and your own statuses work. It needs the Blocked by field, which **Set up task fields** turns on. It only reads, and works offline with the notes this device has. A task whose note can't be read isn't offered, since it may be taken or done, and a task that names it waits. Put it directly in a note, outside embeds.

## date-reminders

Lists the open tasks that are overdue or due today, from each task's due date. Overdue tasks come first, oldest first, then the tasks due today. Each row links to the task, with its ID, name, due date and status.

```date-reminders
days: 3
```

| Option | Values and default |
| --- | --- |
| `days` | Also lists the tasks due in the next N days, soonest first. A whole number from 0 to 30. Default: 0 (only overdue and due today). |

Tasks that are finished (Done, Cancelled, or the last status in Task fields) and epics are left out, and so are tasks with no due date or due later. The block follows the project's Task fields, so a renamed due date property, another tasks folder and your own statuses all work. Turning on the due date in **Set up task fields** makes the task form offer a due date; the block reads the due property either way. "Today" is the device's own day.

The block only reads: it changes no task. It works inside the app only and sends no notifications to your device, so it reminds you when you open the note. Put it directly in a note, outside embeds.

## calendar

Shows the notes and tasks that have a date, by day, week or month. **Today** and the arrows move between dates, and **Day**, **Week** and **Month** change the view. Each entry links to its note.

```calendar
view: month
folder: Tasks
dates: due, start
week: monday
```

| Option | Values and default |
| --- | --- |
| `view` | The view it opens with: `day`, `week` or `month`. Default: `month`. |
| `folder` | Only the notes in this folder and the folders inside it. Default: the whole vault. |
| `dates` | Comma-separated property names, to show only those dates. Default: every property that holds a date, except when a note was made or changed (`created`, `updated`, `modified`). |
| `week` | The day a week starts on: `monday` or `sunday`. Default: `monday`. |

A date is written `2026-12-10`, or `2026-12-10 14:30` with a time, which shows before the name. A note with two dates shows on both days. A start and an end date make one entry over all the days between: `start` and `end`, `starts` and `ends`, `begin` and `end`, or `from` and `to`, also with the same words around them (`start_date` and `end_date`). Notes with no date aren't shown, and a property that holds a list of dates is left out.

Tasks have their own colour. A done task has a green edge and a ✓, and an open task past its due date a red edge and a **!**. The due date and status follow the project's Task fields. A month shows three entries on top of each other; **+2 more** opens that day with everything on it. On a phone, a month shows thin bars instead of names: tap a day to open it.

With a keyboard, Tab goes to the buttons and to one day of the month. There, the arrow keys move between days, Page Up and Page Down between months, and Enter opens the day.

The block only reads: it changes no note, and it sends no reminders. Today is the device's own day. Write times without a time zone: they show as written. A time with one (`2026-12-10T14:30:00+01:00`) shows in UTC, unless you put it in quotes. The app remembers the view and date you moved to until you close it. Put the block directly in a note, outside embeds.

## meal-plan

Plans a week's meals, Monday to Sunday, from your own recipe notes, and adds up their ingredients in one shopping list. Each line of the list opens to show its sum, with the recipes it comes from.

```meal-plan
week: 2026-12-07
Mon: [[Lemon chickpea bowls]] for 4 bowls
Tue: Breakfast: [[Apple oat jars]] x2
Wed: Leftovers
have: 200 g rolled oats
checked: 2026-12-06
same: scallion = spring onion
```

| Line | What it means |
| --- | --- |
| `week` | Any day of the planned week, as `2026-12-07`. Without it, the block shows the present week. |
| `Mon` to `Sun` | One meal: a link to its recipe, or plain words for a meal with nothing to buy. Repeat the day for a second meal. Words before the link, such as `Breakfast:`, show before it. A link to a heading (`[[Soups#Leek soup]]`) uses only that part of the note. |
| `for 4` | After the link: cook for that many people. The amounts change only when the recipe says with one clear number how many people, servings or portions it makes. |
| `for 4 bowls` | After the link: make that many of what the recipe makes, here bowls. |
| `x2` | After the link: the recipe that many times, also `x1½`. This always works. `2x` and `for 4` may stand before the link too. |
| `have` | One thing you have at home, with its amount. Repeat the line for more. |
| `checked` | The day you last looked at what you have at home. |
| `same` | Names for the same ingredient, with `=` between them. |

You can write these lines in **Edit**, or change the plan in **Read**: the plus on a day adds a meal, and each meal has Change and Remove. The arrows and the date move the plan to another week, and the meals stay on their days, until you press **Clear meals**; use a second block to keep two weeks. Changes wait for **Save**, as in the editor. A vault you can only read, or a locked note, shows the plan and the list without buttons.

**What a recipe needs.** A recipe is an ordinary note:

- Its ingredients are the list under a heading **Ingredients**; smaller headings, or a line such as "Sauce:" with a list under it, may divide it. A list under another heading counts when it's surely ingredients: the heading has the word "ingredients", or it stands before the steps and is called "For the sauce" or alike, or most of its lines start with an amount. Without a heading Ingredients, it's the first bulleted list before the steps.
- When another list may hold ingredients, or something under Ingredients can't be read, the block and the written list say so. That includes a note or a tip that names an amount, such as "50 g butter for the tin". Equipment, nutrition and the like are left out.
- What is struck out (`~~200 g butter~~`) is gone.
- What it makes is its `yield` or `servings` property, or a line such as "Serves 4" or "Makes two bowls". "Serves 4" goes with `for 4`, and "Makes two bowls" with `for 4 bowls`. "Makes 1 loaf" doesn't say for how many people, and "Serves 4–6" isn't one clear number: then the amounts stay as written with `for 4`, and the block says why.
- Its `review` property and its part **Check against Preferences** show in the plan as they are.

**How amounts are added up.** Fractions are exact: three times 1/3 cup is 1 cup.

- An amount counts when the line starts with one clear number: `2`, `1½`, `1 1/2`, `0.5`, `0,5`, `two`, `half a`. A unit may follow, then the ingredient.
- Two amounts are added only when the ingredient's words **and** the unit are the same. Capital letters, extra spaces, "of" and a last full stop don't matter. g and kg count as one unit, and so do ml and l; teaspoons, tablespoons, cups, tins and all others stay apart. A weight never becomes a volume.
- Words for how it's prepared are part of the name: "1 onion" and "1 onion, chopped" stay two lines, and each names the other. To add them up, write `same: onion = onion, chopped`.
- For things you count, one and many are the same: 1 onion and 2 onions are 3 onions.
- Everything else stays as the recipe says it, marked **check this**, and is never changed by `for` or `x2`: "a pinch of salt", "to taste", "1–2 onions", "about 200 g", "1,000 g" (a thousand, or one?), a line with two numbers, packs such as "2 x 400 g tins", a number in a name such as "five spice powder", and a lone "T" or "t", which may be a tablespoon or a teaspoon.

**What you have at home.** Only the block's own `have` lines come off the list, by the same rules, and never below zero. They count only when `checked` is a day in the planned week or the week before it; otherwise the list stays whole and the block says why. Open **At home already** to correct them, and press **I checked these today** after you looked. No other note, such as a pantry page, is used.

**Take it shopping.** Look through the list, tick **I've checked it** and press **Write the list under the plan**. It becomes an ordinary checklist under the block that you can change. A list that is there already stays: the new one goes above it. What you have at home is in it too, ticked, and lines to check say so, with everything else the block warns about.

The list isn't a check for allergies or diets, and the block picks no meals and buys nothing: read each recipe and label yourself. The recipes themselves are only read, never changed. In print and in a PDF every line is open. Put the block directly in a note, outside embeds.

## recipe-suggestions

Shows recipes you haven't cooked for a while, and says why each is there. It goes by the cooking dates you write down in the block, and by nothing else. You choose: the block picks no meal and writes nothing until you press a button.

```recipe-suggestions
from: Recipes
only: #vegan
avoid: peanuts, celery
have: chickpeas, lemon
checked: 2026-12-28
cooked: 2026-12-01 [[Lemon bowls]]
not now: 2026-12-29 [[Oat jars]]
```

| Line | What it means |
| --- | --- |
| `from` | The folder your recipes are in, with the folders under it. Repeat the line for another folder; `from: /` is the whole vault, where notes with no list of ingredients are only counted. Without it, the block asks which folder to use. |
| `only` | Tags a recipe must have, all of them. They're the tags you gave your notes. |
| `avoid` | Words that a suggested recipe must not have. |
| `have` | What you have at home now, with commas between. |
| `checked` | The day you last looked at what you have. |
| `cooked` | A day you cooked a recipe: the date, then a link to it. One line each time. You may add words after the link. |
| `not now` | A suggestion you don't want at the moment. It comes back 7 days after its date. |

You can write these lines in **Edit**, or use the buttons in **Read**. Changes wait for **Save**, as in the editor, and each has **Undo**. A vault you can only read, or a locked note, shows the block without buttons.

**The order.** The recipe you last cooked longest ago comes first; two cooked on the same day go by name. A recipe with no date in the block stands under **No cooking date written here**: you may have cooked it before, the block just doesn't know. The line above each group says how it's ordered. Three recipes of a group show at first. The numbers at the top go to each part, also to **Left out** and **Couldn't be checked**.

**Cooking dates.** Only a `cooked` line counts as a cook. Opening, importing or reviewing a recipe, planning it in a `meal-plan`, or a date in its file never does. Press **I cooked this** and pick the day, today or earlier. Open **Cooking dates** to change, remove or add one. A date that isn't real or is still to come, or a recipe that was renamed or removed, stays there with the reason, and isn't used until you correct it. The same recipe twice on one day counts once. A link to a part of a note counts for the whole note.

**What you have.** Open **At home now**, write what you have and press **I have these today**. Recipes that use the most of these things then come first, and after that the ones cooked longest ago. It counts for 7 days; after that the block says it's old and doesn't use it. Amounts aren't compared, and no other note, such as a pantry page, is used.

**What you avoid.** Open **Words to avoid**, write them with commas between and press **Save these words**. A recipe that names one of the words is under **Left out**, with the line that names it, also when it's outside the ingredients.

- Whole words count, one or many: "tomato" finds "tomatoes", but "nut" doesn't find "hazelnut" or "peanuts". Write each word you mean. Capital letters and accents don't matter: "maslo" finds "masło".
- One and many are matched for English words only. In another language write both: "orzech, orzechy".
- "And", "or", "und", "oder", "i" and "lub" stand between two words, as a comma does.
- A sign or a number beside a word doesn't hide it: `2eggs`, `contains_celery` and `cel**ery**` are found.
- "Gluten-free flour" in the ingredients names gluten, so it's left out too: read the line, and decide yourself. Outside the ingredients, "nut-free" is fine. "Nut free" without the hyphen counts as naming nuts.
- The recipe's part **Check against Preferences** doesn't leave a recipe out, but when it names one of the words the recipe says so. It shows with the recipe, as does its `review` property.
- A recipe that can't be read, or only in part, is under **Couldn't be checked**, not among the suggestions.

This isn't a check for allergies or diets: a recipe can call the same thing by another name. Read each recipe and label yourself.

A recipe is an ordinary note; [meal-plan](#meal-plan) says how its ingredients are found. The recipes are only read, never changed, and your cooking dates stay in the note. In print and in a PDF the parts are open and every suggestion is there. Put the block directly in a note, outside embeds.

## rating

Shows the note's stars, 0 to 5, where the block is written. In Read mode, press a star to give the note that many (or **0**), and the same star again to take the rating out; **Save** keeps it, as with a ticked checkbox. It's the note's `rating` property. A read-only vault shows the stars without changing them. The arrow keys move between them.

```rating
```

No option lines. Without the block a note shows no stars, but its `rating` property still counts: the **Find** page and base views (`rating >= 4`) filter by it either way. Put it in a template (a recipe's, a lesson's) to rate every note made from it. Inside an embedded page it shows its code.

## toc

Lists the page's headings, each a link to its place, nested as they are on the page. It follows the page as its headings change. The page's title (`#`) is left out.

```toc
depth: 3
```

`depth` is the smallest heading it shows: `2` for `##` only, up to `6`. Without it, `##` and `###` show. Only headings directly in the page are listed, not those inside callouts or embedded pages.

## subpages

Lists the pages whose `parent` property leads to this page, as links. A page's `description` property shows after its name, as one line of Markdown. It follows the pages as they change.

```subpages
depth: 2
page: "[[Guides]]"
```

| Setting | Default | Use |
| --- | --- | --- |
| `depth` | `1` | How many levels of pages: `1` to `3`. Deeper pages nest under their parents. |
| `page` | This page | Another page's name or link, to list its subpages instead. |

Pages with an `order` number come first, smallest first; the rest follow by name. The project's tasks aren't listed; the task board shows them. A page shows once, even when parents loop. The block stays as its source in embedded pages.

## base

Draws the same table views as a `.base` file, with the view's YAML stored in the note. Use `![[Bases/Tasks.base]]` instead when several notes should share one file. Only table views are supported.

```base
filters: 'file.inFolder("Tasks")'
formulas:
  rank: 'if(priority == "High", 1, 2)'
properties:
  file.name:
    displayName: Task
views:
  - type: table
    name: Tasks
    filters: 'status != "Done"'
    groupBy:
      property: status
      direction: ASC
    order: [file.name, status, priority]
    sort:
      - property: formula.rank
        direction: ASC
    columnSize:
      file.name: 260
    limit: 20
```

| Property | Meaning and default |
| --- | --- |
| `filters` | Optional filter for all views. A string expression, or nested `and`, `or`, `not` filters. Omitted: no global filter. |
| `formulas` | Mapping of names to expressions. Refer to a result as `formula.name`. Default: none. |
| `properties` | Mapping of column keys to settings. `displayName` sets the label. Default: the column key. |
| `views` | List of view mappings, shown as tabs. Provide at least one to get a table. |
| `views[].type` | `table` (default). Other types are unsupported. |
| `views[].name` | Tab name. Default: `View 1`, `View 2`, and so on. |
| `views[].filters` | Additional filter for this view, combined with the global filter. Default: none. |
| `views[].groupBy` | Mapping with `property` and optional `direction` (`ASC` or `DESC`, default `ASC`). A link in the value, such as an epic in `part_of`, is a link in the group's heading. Default: no grouping. |
| `views[].order` | List of column keys, in display order. Default: `[file.name]`. |
| `views[].sort` | List of mappings with `property` and `direction` (`ASC` or `DESC`, default `ASC`). Default: no explicit sort. |
| `views[].columnSize` | Mapping of column keys to positive widths in pixels. Default: automatic widths. |
| `views[].limit` | Positive maximum row count. Default: no limit. |

Column keys can be note properties such as `status` (or `note.status`), file properties such as `file.name`, or `formula.rank`. Expressions support comparisons, arithmetic, `&&`, `||`, `!`, `if()`, `today()`, `date()`, and methods including `file.inFolder()`, `file.hasTag()`, `.contains()`, `.startsWith()`, `.endsWith()`, `.lower()` and `.isEmpty()`. For example, `file.hasTag("vegan") && rating >= 4` keeps the notes tagged vegan with at least four stars (`rating` is the property the stars on every note set). Unsupported expressions show an error rather than silently drawing a wrong table. See [example base files](../example-vault/Bases/Tasks.base).

## mermaid

Draws a diagram from Mermaid text, using the device's light or dark theme.

```mermaid
flowchart LR
  Idea --> Note --> Task
```

No Commonplace.md option lines are added: the contents are Mermaid diagram syntax. `flowchart LR` means left to right, and `-->` draws an arrow. Other diagram types use Mermaid's own syntax.

## description

A named **Description** section containing Markdown, not configuration options. Use it for the story or explanation.

```description
Keep the project's notes and decisions together.
```

No block properties or defaults. Place the fence directly in the note, not inside another section or list.

## acceptance-criteria

A named **Acceptance Criteria** section. Its contents are Markdown; checkboxes can be ticked in Read mode when the note can be saved.

```acceptance-criteria
- [ ] The setup guide opens from Home.
- [ ] A new person can follow the steps.
```

No block properties or defaults. Place it directly in the note.

## review

A named **Review** section for whoever reviews a finished task: what the work changed and what to check. It can also say where to find the work and show a screenshot. The inbox's *For review* rows (in `needs-attention` and `inbox-overview`) show the first three lines of each list and the pictures in small, with a link to the task for the rest; the overview shows a picture only from a vault that is open already. A task in review without this block says its summary is missing; nothing is made up from its history.

```review
where: Settings › Look
screenshot: ![[Theme setting.png]]
changed:
- The settings page saves the theme.
test:
- Change the theme, reload: it stays.
commit: `a1b2c3d`
result: 24 tests pass on `a1b2c3d`
decision:
```

Each list stands under its label, in any order, with `- ` items, or one line after the label:

- `where:` (or `where to find it:`): the page, setting or note to open. Optional.
- `screenshot:`: an embed of or a link to a picture in the vault (`![[a.png]]`), or `not applicable`. Shown small; a click opens it in full size. Optional.
- `changed:` (or `what changed:`) and `test:` (or `to test:`, `what to test:`).
- `commit:`: the version of the work that was tested, as its ID or a link. Optional.
- `result:` (or `test result:`): how the checks went, or why there were none. Optional, but a finished task without one says so.
- `decision:`: who accepted the work, or what they decided. Optional. When it's there and empty, **Mark as Done** in the inbox fills it with the date, and your name when you're signed in to GitHub.
- `tried:` (or `what was tried:`): what was tried and didn't work, shown last, on the task only. Optional.

When a task with this block becomes Done and has no `result:`, the app says so in its message, and still saves it. With an empty `result:` line, the finished task's Review section says it too. The app doesn't check that the commit exists or that the result is still true for newer code.

A line indented under an item goes on with it. Items are plain text, not checkboxes. Only the first top-level block counts. Write it when you hand a task to review; update it on each later round.

## comments

A named **Comments** section on any note. In Read mode, a writable note offers a comment form here. New comments are saved with a dated header and the author's identity. The previous commenter's mention can be filled in when their login is known and differs from yours.

```comments
```

No option lines. Leave it empty to start a discussion, or keep existing Markdown comments inside. [Comment format and examples](../example-vault/How%20To/Work%20with%20tasks.md#task-sections).

## work-history

A named **Work History** section for Markdown log entries. It starts folded and is displayed at the bottom of the note, even if its fence was written earlier. It does not measure time or generate entries by itself.

```work-history
- Checked the guide's links and examples.
```

This older section remains supported. New task templates put work notes and commit links together in [task-history](#task-history), after Comments. With that block present, the old work-history text joins the single timeline; without it, this section remains folded as before. [Task section examples](../example-vault/How%20To/Work%20with%20tasks.md#task-sections).
