# Sharing and inboxes

[README](../README.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

## One per project, or one for the whole organization

The app opens as many repos as you add, and you switch between them at the top of the file list. Set it up the way your team works:

- **A vault per project:** keep each project's notes next to its code, in a folder of the project's own repo (say `Wiki/`, on the branch you work on). Add each repo in Settings with its **Folder** and **Branch**, then press **Share with everyone** there: every member who can save to the repo gets it by themselves, with no invite link per project ([Sharing](#sharing)). The notes then move with the code, and a commit can change both.
- **One vault for the organization:** one notes repo for everything: the company wiki, every project's pages and tasks, with a folder per project if you like.
- **Both:** an organization vault beside the projects' own vaults. Each repo keeps its own settings (start page, inboxes, template, vault rules).

A fine-grained token has one resource owner. Select only the repositories you want it to open. For repos owned by another account or organization, add that owner's token in **Settings › Tokens for other owners** ([token setup](getting-started.md#3-make-a-token)).

## Lay out a team vault

A small layout that works for most teams: shared notes in a folder per topic, and each person's drafts in a `_local_only` folder that stays on their own device.

```text
Home.md               the shared start page: a link to each topic
Boards/               the Task Board, the Backlog and other board views, a page each
Product/              one folder per topic, shared with the whole team
Design/
Engineering/
Notes/Inboxes/        one inbox per person
Tasks/
Templates/
_local_only/          drafts, work in progress, notes that needn't be shared
.gitignore            holds the line _local_only/
```

- **Topic folders** hold what the team shares. Give each one a page that `Home.md` links to, and give each note in it a `parent` property, so everyone finds their way from the start page.
- **`_local_only/`** is for your drafts, work in progress and notes no one else needs. Put the line `_local_only/` in the repo's `.gitignore`, so Git never commits it. Its notes stay on the device that has them: they don't go to GitHub or to anyone else's devices, and a new device starts without them. A `_local_only` folder can also sit inside a topic (`Design/_local_only/`), with the same rules.
- **Where it works:** in your clone of the repo, with your editor or your AI agent, and in the app when you open that clone's folder as a local vault (Chrome or Edge on a computer: **Add a vault on this device › Open a folder as a vault**). If the repo's `.commonplace.json` names a `folder`, the app shows only what's in that folder, so put `_local_only/` inside it. A GitHub vault in the app shows only what's in the repo, and saves every note as a commit through GitHub, which `.gitignore` doesn't stop. So don't make local-only notes in the app's GitHub vault.
- **No links into it from shared notes.** For everyone else such a link leads nowhere. While you edit a note, the warning bar above it names any link into a `_local_only` folder, and a [` ```local-only-links ` block](blocks.md#local-only-links) lists every one in the vault. Agents run the same check before they commit (the example vault's [`AGENTS.md`](../example-vault/AGENTS.md#keep-the-vault-in-step)). Notes inside one `_local_only` folder may link to each other.
- **Ready to share?** Move the note out of `_local_only` into its topic folder, then link to it.

## Sharing

Notes are shared the GitHub way: whoever can open the repo on GitHub can open it in the app.

1. **Give them access on GitHub:** add them as a collaborator on the repo (**Settings › Collaborators**), or as a member of the organization that owns it.
2. **Send an invite link:** in **Settings**, open the repo and press **Copy invite link**. It opens the app with the repo's settings filled in:

   ```text
   https://snowy-peak-studios.github.io/commonplace-md/#/join?owner=ann-example&repo=notes&branch=main&label=Our+notes&folder=notes&vault=1&inbox=Notes%2FInbox.md&inboxes=Notes%2FInboxes&home=Home.md&notes=Notes&template=Templates%2FNote.md
   ```

   `owner` and `repo` are required; the rest are the fields in the [Settings reference](settings.md#settings-reference). The link carries no token and no notes.

3. **They make their own token** (the app shows them the steps for that repo) and paste it. The repo is added to their device.

- **Without a link, for a whole team:** in **Settings**, open the repo and press **Share with everyone**. It saves a `.commonplace.json` with the repo's settings at the top of the repo, on its default branch (one commit). From then on, everyone who can save to the repo gets it in the app by themselves, with those settings: the app looks through the repos their token can save to when it opens (at most once an hour, one request to list the repos, then one more only for repos that are new or changed), or at once with **Look for vaults** in Settings. With several tokens it looks with each one: a token that expired doesn't stop the others, and **Look for vaults** says which one to change. A repo someone removes from their list isn't added back. The file looks like this, every field but `label` optional:

   ```json
   {
     "label": "Our notes",
     "branch": "main",
     "folder": "notes",
     "home": "Home.md",
     "inbox": "Notes/Inbox.md",
     "notes": "Notes",
     "template": "Templates/Note.md",
     "vault": true
   }
   ```

- **Read only:** when GitHub says a person can't push to a repo, the app hides Edit, Save, New note and New folder there and shows *Read only*.
- **Organizations:** the token's **Resource owner** must be the organization, and the organization may need to approve the token before it works (see [Make a token](getting-started.md#3-make-a-token)).

## Inboxes

An inbox is a note for things to sort later: new tasks, notes, questions.

- The repo's **Inbox page** (e.g. `Notes/Inbox.md`) gets an **Inbox** button in the toolbar and a shortcut in the file list.
- With an **Inboxes folder** (e.g. `Notes/Inboxes`), each person can have their own inbox there. The app reads the `github` property of the Inbox page and of each note directly in that folder, and the Inbox button opens the one that matches the signed-in GitHub login (any case). With no match, it opens the Inbox page.

  ```yaml
  ---
  owner: Ann Example
  github: ann-example
  ---
  ```

- Notes deeper in the folder are ignored, so `Notes/Inboxes/Local/` can hold inboxes kept off GitHub: add `Notes/Inboxes/Local/` to the notes repo's `.gitignore` and they stay on your computer, for a desktop editor only.
- **Status board:** add a ` ```board ` block to any page. The columns follow the order in `columns` or use the project's Task fields statuses when the line is left out. Optional filters are `areas` and `type` (comma-separated), `assignee` (one name), and `sprint` (a name, link, `current` or `next`). Drag a card or use its status menu to move it. **Edit card** opens Priority and Assignee. The board can also filter to **Assigned to me** when you are signed in. Readers see the same cards and columns.

  ```board
  columns: To Do, In Progress, Done
  areas: Notes, Docs
  ```

- **Top tasks to start:** a ` ```top-tasks ` block (in your inbox, or on any page) shows the free tasks you could start now: notes in a `Tasks` folder with no `assignee` and not *In Progress*, *Blocked* (any case) or *Done*, in the block's `order` (by default the highest `priority` first, *High*, *Medium*, *Low*, then the newest, highest `id`). Everything the box shows is written in the block, one option per line, and nothing is taken from anywhere else:

  ```top-tasks
  range: 3
  areas: Features, Docs
  order: priority-newest
  sprint: current-only
  owner: Your Name
  fields: parent, state, priority, area
  ```

  `range` is how many (up to 20; three when the block doesn't say, and the box says so; older blocks' `count` still works). `areas` keeps only those areas (empty or left out: every area). `order` is `priority-newest` (High, Medium, Low, then none; the newest first within each: also when left out, and the box says so), `priority-oldest`, `newest` or `oldest` (by the number in the task's `id`, priority not counted); it sorts the paused list too. `sprint` is `current-only`, `current-then-next` or `off` (every task, also when left out). `owner` is whom **Claim** claims for: it sets the task's `status` to *In Progress* and its `assignee` to the owner, in one commit; with no `owner`, nothing can be claimed. `fields` is what each task shows besides its name and **Claim** (always there), in that order: `parent` (a link to the task it's part of, from `part_of` or the property your Task fields keep it in), `state` (whether it can be started now), `priority`, `area`, or any other property by its name; left out, `state, priority, area`, and the box says so; empty, the names only. The box's head says every option in use. A page without the block, an inbox too, has no box. Tasks claimed by the owner stay in the box, above the free ones, until they're done: *Claimed* while they wait, or *Claude is on it* once an agent has taken one (its `assignee` is then `<owner> (<agent>)`). Hover over or focus **Claimed** to reveal **Unclaim**. On touch screens it shows **Unclaim** directly. Confirm to return the task to *To Do*. Once an agent takes it, the inbox leaves the assignment in place. **Not now** is available on free tasks. With the example vault's agent rules, a task you claim this way is the first one your agent starts. Each task's **priority** and **area** can be changed right there, from a small picker: one commit that changes only that line, and the box sorts again. **Not now** pauses a task (`status: Paused`, the same as **Pause** in its fields; the older `Waiting` reads the same): it stops being suggested, shows in a folded *Paused* list under the box with your own paused tasks, and **Resume** returns it to the state it left and clears the pause fields. After seven days, a free paused task can show again as **Back from pause** in the free tasks. Set `waiting_days: 14` in the inbox's properties to wait 14 days. A claimed paused task stays on the list until you resume it. Each task also shows whether it can be started now: *Ready*, *Needs a decision* (an open criterion about deciding, or "TBD") or *Placeholder* (not written out yet); its tooltip, or a tap on a phone, says why. A `ready` property (`yes`, `decision`, `placeholder`) settles it by hand. **With sprints** (and `sprint: current-then-next`), the free tasks are the current sprint's, and the box names the sprint; when it has none left, a few from the next sprint show, marked *Next sprint*, and **Claim** on one of those also moves it into the current sprint, in the same commit. With sprints, **Not now** becomes **Push to the next sprint**: it moves the task into the next sprint (one commit of its sprint line); when there's no sprint after the task's yet, it says so and offers to pause it instead. With `sprint: current-only`, it never reaches into the next sprint, and says so when no sprint is running. **On any page** (your Home, a project page, a sprint) the same block shows the same box. Other Markdown editors show the block as plain code.
- **New tasks:** a ` ```new-tasks ` block (in your inbox's *New tasks*, or on any page) holds ideas that should become tasks, one per line (a leading `- ` or `- [ ] ` is fine), and an `owner:` line saying whose they are:

  ```new-tasks
  owner: Your Name
  - Try the app on a second device
  ```

  In Read mode it's a *New tasks* box with the items (links and formatting work) and how many; without `owner:` it says no agent will sort them. Use the multiline box to write or paste several ideas, one per line (bullets are optional), then press **Add**, which saves the note at once. **Enter** adds a line. **Edit list** puts all items in the same box so you can revise or delete several at once; each item also has Edit and Remove. After **Keep changes** or Remove, press **Save**. The block keeps its `owner:` line, and agents still read one idea per Markdown list item. With the example vault's agent rules, your agent finds every block with your name in the vault, turns each item into a task, and takes it out of the block.
- **Mentions:** write `@` and a GitHub login in any note to mention that person; in Edit mode, typing `@` offers the people of the vault (every inbox with a `github` login, by its `owner`). In Read mode, the mention is a link to their inbox. Not in code, and not in an email address or a path.
- **Mention a group:** `@allhumans` means every person of the vault (each inbox with a `github` login), `@allagents` every agent (each `agent_mention`), and `@all` both. They reach only those the vault's inboxes name, not everyone with access to the repository. Typing `@` offers them after the people, and in Read mode, pressing one (or pointing at it) says who is in it. A reply doesn't clear a group mention, because it is one person's: each person presses **Seen** in their own box. (A line that also has your own name counts as a mention of you, so there a reply does.) A group mention you write in a comment isn't shown to you. If someone's login or agent name is one of these three, it means them.
- **Mention your agent:** an inbox's `agent_mention` property names its person's AI agent, like `agent_mention: anns-agent` (not a GitHub login; one already used as a login is left out). `@anns-agent` in any note's text or comments is then a note for that agent: typing `@` offers it as *Ann's agent*, and in Read mode it links to Ann's inbox. The person's own Needs attention leaves these out. The agent finds them when it sorts the inbox: a reply right under one (as with any mention) marks it handled, and an inbox's `agent_handled` property can keep handled ones too, one key each, like `seen_mentions`.
- **Needs attention:** a ` ```needs-attention ` block (in your inbox, under the top tasks, or on any page) shows what waits on you. Everything it shows is written in it, one line each:

  ```needs-attention
  show: questions, mentions, assignments
  owner: Your Name
  login: your-github-login
  ```

  `show` is `questions, mentions` for one box, *Needs your attention*, with both (also when left out, and the box says so), or just `questions` (*Questions for you*) or `mentions` (*Mentions of you*): two blocks make two separate boxes. **Questions** are the tasks with an open question (a `question` property with the question in a few words) for `owner`: the tasks they asked for (`requested_by`), review (`reviewer`) or whose agent has them (`assignee`). Each links to its task, where the question's options are, and shows *Waiting for your answer*. The agent writes a comment in the task's Comments block using the inbox's `agent_mention` as its author, so Reply suggests that agent, and starting its first body line with **Question:**, followed by the options and their pick. Post a fresh dated comment starting with `@your-agent`, using the name in `agent_mention`. It counts only when its author matches the inbox's configured `github` login and the app links it to the current question. Only nonempty text after the agent mention counts; the latest valid reply wins. Older unlinked comments, other authors and replies to an earlier question do not count. Changing the question, options, author/date or `question` property invalidates linked replies; post a fresh reply. An answer folds the task under *Answered, waiting for the agent*. The agent records the author, words and decision, changes the question label to **Question resolved:** and clears `question`. Keep both comments as history. Older *Question* parts and their **Answer:** lines still work until migrated; remove those parts after acting on their answers. Answering alone does not complete a task or bypass review. Such a task shows *Needs a decision* among the top tasks until the agent acts. **Mentions** are every place in the vault that mentions `login`: the note and the heading above, as a link to that place (on a task, starting with its ID, as the review rows do), the line's words, and when the note last changed, newest first, after the questions. The box reads every note once and keeps what it found per note version on the device, so later looks only read what changed. A mention leaves the box when someone replies right under it: the very next line starts with `@` and another person's login. In a Comments block, a reply posted with **Post** counts too: the next comment's words start with `@` and another person's login. **Seen** (or **All seen**) folds it under *Seen*: it's kept in your inbox's `seen_mentions` property, one commit, so every device agrees, and it shows again if its line changes. **Resolve all**, inside the *Seen* fold, marks everything there as resolved, as other apps resolve a thread, and takes it out of the fold in one commit; the items stay seen (kept in `seen_resolved` too), so they never come back as new, and the seen lists drop whatever no longer exists. Without `owner` or `login`, the box says which is missing.

  Add `assignments` to show the open tasks assigned to the inbox's GitHub login or vault name. **Seen** folds an assignment under *Seen* across devices. Changing the assignee through the app creates a new assignment. Email-only labels stay on the task.
- **The Inbox dot:** when your own inbox's ` ```needs-attention ` block has a question waiting for your answer, or a mention with no reply that isn't seen, the Inbox button (and the Inbox row in the sidebar) shows a red dot. It's checked in the background with the box's own look-ups, so it reads nothing new after the first time.

### Close a reviewed task from the inbox

Add `reviews` to a needs-attention block's `show` list and set `review-statuses: Testing` (or your review states). Each row shows the task's `review` block: where to find the work (`where:`), its screenshot (`screenshot:`) in small, what changed (`changed:`), what to test (`test:`), the tested commit (`commit:`) and the test result (`result:`); see [review](blocks.md#review). On writable rows, **Mark as Done** asks for confirmation, then saves only the configured finished status in one commit, with the date and your GitHub name in the block's empty `decision:` line when it has one. A task without a test result says so first. The task name opens the full task. The app rereads the task and refuses a changed revision, reviewer or review state; conflicts leave the row visible for reload. Read-only rows keep their task link without a completion button.

## Optional team chat messages

A vault can run its own GitHub Action to post **Assigned**, **To review** and **Mention** notifications to Slack, Discord or Teams. This is external, opt-in automation: the browser app sends nothing to chat and needs no chat permission. No Commonplace.md server is involved.

1. Copy [`example-vault/Automation/task-chat.yml`](../example-vault/Automation/task-chat.yml) and [`example-vault/Automation/task-chat.mjs`](../example-vault/Automation/task-chat.mjs) into the vault repository's root `.github/workflows/` and `.github/scripts/`. The Automation copies in this app repository do not run. This folder keeps the templates available on GitHub Pages; only the copied .github/workflows version can run. No npm install is needed; the helper uses Node's standard library on GitHub's Ubuntu runner.
2. In that repository's **Settings → Secrets and variables → Actions**, add the webhook URL as the **secret** `CHAT_WEBHOOK_URL`. Never put it in a note, variable or commit. Set repository **variables** `CHAT_PROVIDER` (`slack`, `discord` or `teams`) and `CHAT_ENABLED` (`true`). An unset flag or missing secret skips delivery cleanly.
3. Set `CHAT_BRANCH` to the vault's default branch if needed; otherwise the repository's default branch is used. Only pushes to that branch run; no pull-request trigger exists. Set `CHAT_NOTES_ROOT` to the notes folder from the repository root (for example `Wiki`, empty for the root), `CHAT_TASK_FOLDER` relative to it (default `Tasks`), and `CHAT_REVIEW_STATUS` (default `Testing`). Assignment and review events concern that task folder; mentions concern Markdown notes anywhere in the notes root. Dot folders and `_local_only` folders are excluded. Review uses `reviewer`, falling back to `assignee`, then the label `Reviewer`.
4. First set `CHAT_DRY_RUN=true` and push a small change. The log gives a count without sending or printing the messages. Remove that variable when ready. Disabling `CHAT_ENABLED` stops future delivery. There is no app setup step or app URL setting: links go directly to the note on GitHub at the pushed commit, so teammates get the exact snapshot with their existing GitHub access. A chat message does not grant repository access.

### Set up your provider

- **Slack:** create an incoming webhook for the destination conversation using [Slack's incoming webhook guide](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/). The helper sends plain text with Markdown parsing and unfurls disabled.
- **Discord:** create a channel webhook and use its execution URL as the secret; see [Execute Webhook](https://docs.discord.com/developers/resources/webhook#execute-webhook). Allowed mentions are empty and embeds are suppressed.
- **Teams:** use a Workflows flow with **When a Teams webhook request is received**, accepting an Adaptive Card and posting it to the chosen chat/channel. Use the anonymous trigger option for this unauthenticated sender, keep its trigger URL secret, and add a co-owner so the flow survives its owner's departure. Old Office 365 connectors were retired in May 2026; do not create an old connector URL. Follow [Microsoft's webhook and Workflows guidance](https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook). The helper sends a plain Adaptive Card and an **Open note** action; no mention entities are included.

The chat service receives only notification kind, sanitized/truncated task ID and title, the intended recipient label, and the GitHub note URL. Recipient labels are informational; there is no chat-user mapping or broad channel ping. No note body, comment excerpt, token or webhook URL goes into a message or log. The title still reveals metadata: choose a chat destination whose members may see it, including guests. GitHub and the provider retain data under your team's policies.

### Supported notes and delivery limits

The standalone helper deliberately reads a strict subset of front matter, without installing a YAML library. Notification fields `id`, `title`, `status`, `assignee`, `reviewer` must be single-line plain strings, JSON double-quoted strings, or YAML single-quoted strings (escape `'` as `''`). Plain values cannot use YAML markers, colons, hash comments, aliases, anchors, tags, collections, booleans or null. Use quotes for those characters. Duplicate notification fields, multiline notification values, malformed front matter or unsupported notification syntax abort the entire batch before delivery, with a generic error. Unrelated complex fields are ignored. This is an automation format limit; the app continues to support its full note format. Notes without front matter can still have mentions and use the first H1 as a title.

Mentions are GitHub-style `@login` tokens, compared case-insensitively by occurrence count per note: an increased count sends one message per person, including a new comment for someone mentioned earlier; unchanged counts do not send again on unrelated edits. The group names `@all`, `@allhumans` and `@allagents` aren't turned into people here: each sends one message with that name. Email addresses, path-adjacent tokens, inline code and fenced code are excluded. The app's named prose blocks (`comments`, `description`, `acceptance-criteria`, `review`, `work-history`) are scanned. Replacing an old mention with a new one while keeping the same count is not detected. This simple helper does not implement inbox reply/seen state, Markdown HTML semantics, or chat identity lookup. Assignment compares the exact scalar value; a changed assignee sends once, a cleared assignee sends nothing. Entering the review status sends once even if assignment is unchanged.

The Action checks out complete available history with credentials persistence disabled and only `contents: read`. The helper reads Git blob objects, never filesystem symlink targets, and compares the push's before/after snapshots. A zero-before initial push sends nothing, avoiding a vault-wide flood. A new note on a later push can send its assignment, review and mentions; deleted notes send nothing. Git-detected renames compare against the old path, including modified renames when Git recognizes them; an unrecognized rename is treated as a new note. A missing baseline after a force push fails closed; no guessed comparison or notification flood. Restore the baseline or use the next normal push. At most 100 events per push are allowed; a larger batch fails before sending.

Webhook targets come only from the secret, require HTTPS and refuse redirects. Requests time out after ten seconds. Logs never include provider responses, payloads or delivery error details. A provider failure stops the batch; messages already delivered cannot be recalled. There is no retry store or exactly-once guarantee: rerunning a job can duplicate messages. Dry run and `NODE_ENV=test` never transmit. Test with dry run before changing provider settings.

Only trusted people should be able to change the workflow/helper on the selected branch: they run with access to the webhook secret. Keep the checkout action pinned and review updates. See GitHub's [secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) and [repository Actions secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets). The shipped workflow does not interpolate note or branch text into shell commands and never runs on pull requests.
