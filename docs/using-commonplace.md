# Using Commonplace.md

[README](../README.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

## How to use it

<img src="images/illustrations/notes-and-wiki.png" alt="A pixel-art open book with a red ribbon beside a steaming cup of coffee" width="240" height="240">

- 🗂️ **Your vault for everything**: a project's wiki, your own notes, your recipes.
- 🤖 **Your agents' rules and reports** live in the project, as notes you own.
- ✅ **A task board** for you and your agent, or a whole team.
- 🧩 **Built from blocks**: every feature that lives in a note (a task list, your inbox, stars, a sprint's progress) is a block you put where you want it. A note shows only the blocks you write in it ([below](#blocks-you-choose-what-a-note-shows)).
- **Fold long notes as you read**: fold any heading's section or a block with its arrow. A section has one arrow: a block that is all there is under a heading, like a task's Description, folds with the heading's arrow, and an empty block has none. Your device remembers each note's folds; PDF export downloads the full expanded note.
- 🛠️ **Yours to change**: the rules, skills, task fields and code. Choose the views a note shows through its blocks and properties ([block reference](blocks.md); [Markdown examples](markdown-and-blocks.md)).
- 🆓 **Free, and only yours**: no account of ours, no payments. You need only GitHub and a token you make.

### How I use it

```mermaid
flowchart LR
    write["✍️ I write my thoughts<br/>in my inbox"]:::me --> sort["🤖 My agent turns<br/>them into tasks"]:::agent
    sort --> claim["👆 I claim the ones<br/>I want done now"]:::me
    claim --> work["🤖 My agent<br/>works on them"]:::agent
    work -. "meanwhile: new thoughts, repeat" .-> write
    classDef me fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
```

<sub>🟦 you &nbsp; 🟪 your agent</sub>

### Not sure it's for you?

Ask your AI agent whether it would help you:

```text
Read the README of Commonplace.md: https://github.com/Snowy-Peak-Studios/commonplace-md
It's a free notes app: a wiki, notes and a task board, kept as Markdown files in my own GitHub repo,
made to be used by people and AI agents together.
Ask me a few short questions about how I work, what I keep notes on and which AI agents I use.
Then tell me plainly whether it would help me, what I'd use it for, and what it would cost me in time.
Don't set anything up yet.
```

## Why

I was frustrated with the work tools I had to use, so I started making this for my own daily use. It grew until it became my main focus. Now I'm sharing it with everyone who has struggled with those tools like I did.

## Blocks: you choose what a note shows

Every feature that lives inside a note is a **block**: three backticks, its name, and a closing line of three backticks. Put it where you want it, on any page, and the app draws the feature there in **Read** mode. A note shows only the blocks written in it; the app adds nothing to every note by itself. In **Edit**, **Insert** lists every block with a preview. On GitHub and in other Markdown editors a block shows as its source, so your notes stay plain Markdown.

~~~markdown
```rating
```
~~~

That one gives a note 0 to 5 stars. Put it in a template and every note made from it has them; leave it out and none do.

| For | Blocks |
| --- | --- |
| Your inbox and ideas | ` ```needs-attention ` (reviews, questions, mentions, assignments), ` ```top-tasks ` (tasks to start, with Claim), ` ```new-tasks ` (ideas for your agent to sort), ` ```inbox-overview ` (a private overview of several inboxes) |
| A task | ` ```subtasks `, ` ```relations `, ` ```task-history `, ` ```assets ` (the files it will change) |
| A task's text | ` ```description `, ` ```acceptance-criteria `, ` ```review ` (where to find the work, a screenshot, what changed and what to test), ` ```comments `; work notes go in ` ```task-history ` (` ```work-history ` remains supported for older notes) |
| The whole project | ` ```board ` (task cards by status), ` ```delivery-plan ` (tasks on a timeline of sprints, one row per epic), ` ```ready-tasks ` (what can start now, and what waits), ` ```date-reminders ` (open tasks due today or overdue), ` ```calendar ` (notes and tasks on their dates, by day, week or month), ` ```sprint ` (a sprint's progress), ` ```occupied ` (files tasks in progress plan to change), ` ```ai-work-time ` (AI time by area and type), ` ```local-only-links ` (links from shared notes into a `_local_only` folder, which stays on one device) |
| Any page | ` ```rating ` (stars), ` ```base ` (a table of notes), ` ```toc ` (this page's headings), ` ```subpages ` (the pages under this one), ` ```mermaid ` (a diagram) |

Keep each project view on a page of its own, together in one folder: the example vaults have `Boards/` with the Task Board, a Backlog (a ` ```base ` of the open tasks), the Delivery plan and the sprint charts, so each page stays short to open.

Board blocks can group cards into assignee, area, type or epic swimlanes and show advisory per-column work limits; the column names stand once above the lanes, which scroll sideways together. Drag between lanes or use a card’s lane selector; status and lane changes save together ([options](blocks.md#board)). A delivery plan puts the tasks on a timeline of sprints: drag a card to another sprint, or use its sprint menu, to plan it. Long titles wrap, so the sprints stay narrow and side by side; done tasks have a check mark ([options](blocks.md#delivery-plan)).

Blocks inside a larger fenced code example or YAML properties are examples, so block lookup and connector edits leave them alone. Tilde fences and longer closing fences work too.

Each block's options, with examples: the [block reference](blocks.md).

## What it does

- Your notes are plain Markdown files in your own GitHub repo or locally on your PC.
- Read and edit them on a computer or a phone, and install it as an app.
- **Export:** open the note, then **More (⋯) > Export**. The chooser offers **Plain text (.txt)**, **Markdown (.md)** and **PDF (.pdf)**. Choose a format or Cancel; cancellation or an error leaves the note, draft and fold state unchanged.
- **PDF (.pdf):** choose PDF in the Export chooser. A complete, expanded light-theme PDF downloads directly, including formatted content, images, tables, diagrams and current unsaved edits; no print dialog opens. The export waits up to 15 seconds for boxes and pictures that are still loading, also those far down the page; one that doesn't come by then is named in the PDF and doesn't stop it. The browser's own Print can't wait: it takes the page as it is, and names what isn't loaded yet. Rendering stays local and nothing is uploaded. The original note, its draft and fold state are unchanged. Pages break between lines: no line of text or code is cut in half, a table row, picture or callout shorter than a page moves whole to the next page, a table that continues onto another page repeats its header row there, a picture or diagram taller than a page is drawn smaller so it fits one, and a heading starts the next page with its text rather than ending a page alone. The PDF comes out the same on a phone as on a computer: a task's fields box keeps its two columns, and diagrams keep their own size. Short words in table cells stay whole; only long links, hashes and paths may break. A code chip or highlight that wraps onto the next line is drawn as one box per line; one with other formatting inside it (a link, bold text) is left as it is and may show one box around both lines. PDF pages are images, so text cannot be selected or searched. Very long notes show a message and are refused; export smaller sections. Browser Print remains available separately from the browser menu or Ctrl+P.
- **Plain text (.txt) and Markdown (.md):** choose either format in the Export chooser. Both keep the full raw note source, including properties and Markdown; images remain links. Where supported, choose a destination in the native save dialog; otherwise the browser uses its configured download location. The copy includes current unsaved edits; the original note and draft stay unchanged, and cancel or error keeps them.
- Wikilinks, embeds, callouts, diagrams, checklists, and tables of your notes from `.base` files.
- Inboxes, invite links and read-only mode for working as a team, and rules for AI agents if you like.
- Free: no server, no account of ours, nothing to install.

- **Local vaults:** a vault only on this device, with no GitHub at all: a new folder in a place you pick, or a folder of notes you already have, opened as it is (Chrome and Edge: real `.md` files your agent can change too), or kept in the browser elsewhere, with **Download a copy** as a zip ([more](getting-started.md#a-local-vault)).
- **Changes from other tools:** before saving offline, the app checks the current file contents against the version opened. If an agent or another editor changed, deleted or created that file meanwhile, the save stops and keeps your draft. Copy your unsaved text before reloading to open the current folder version, then combine your changes. The same check protects local vault saves.
- **Boards offline:** tasks you change or make with no connection keep their fields on every board. When a task can't be read just then, the board says so, keeps the fields it last knew and reads it again later. A repo's own task fields are kept on the device too, so they stay the same offline.
- **A block that fails:** when one block in a note can't be shown, a short message stands in its place and the rest of the note shows as always.
- **Several tabs:** the app can be open in more than one tab. A vault you add, rename or remove in one shows in the others' list of vaults.
- **Offline:** every GitHub vault is kept on the device too, so it opens with no connection (a line above the note says it's the copy). The copy is kept in the browser, or (Chrome and Edge on a computer) in a folder you pick, like the repo's clone, so other tools and agents read the same files and each commit updates them ([more](getting-started.md#a-copy-on-this-device)). When GitHub gives a save no answer for 20 seconds, the save waits on the device and the app tries again every few minutes. Dropping the copy or moving it asks first when a save still waits to upload.
- **Up to date:** a Reload button beside Save (on a phone, in **More (⋯)**), and a quiet banner when GitHub has newer notes than the ones you have open (checked when you come back to the tab and every few minutes, cheaply).
- **Files:** a folder tree of the chosen repo, Back and Forward buttons (also in the installed app, which has no browser buttons; Forward is disabled until you go back, and a new page clears forward history; on a phone, Forward is in **More (⋯)**), an Up button to the note's `parent` page, shortcuts to the Inbox and start page, recent files, a file-name filter, and a search inside notes: under each page it finds is the part of the line around the found words. The words you searched for are marked, also in page names and task IDs. A task shows its ID before its name in the list (its `id` property; the file keeps its name), and the search finds a task by its ID too, in any case, whole or by its start (`t-12`, `T-`), the newest first.
- **Tags and stars:** a note's `tags` show as chips, and a ` ```rating ` block shows 0 to 5 stars (the note's `rating`) to press in Read mode; a note without the block shows no stars. **Find**, beside New note in the file list, filters the vault's notes by tags and by at least N stars, the best rated first; the filter is in the address, so it can be linked.
- **Markdown:**
  - Read and Edit modes. On a wide screen, Edit shows the preview beside the editor (CodeMirror 6).
  - In Edit, the formatting row above the note applies bold, italic, headings, lists, checklists, quotes, code and web links to selected text or the cursor. Ctrl/Cmd+B and Ctrl/Cmd+I work in the editor; Undo restores the previous text. Italic adds or removes italics on a single simple bold span while keeping it bold, whether you select the words or include their Markdown markers. For selections containing several bold spans or nested Markdown, select the words inside each span separately. Insert and Add media stay beside these controls. On a phone the row scrolls sideways, and Insert always stays on the screen. Properties and generated navigation remain protected.
  - `[[Wikilinks]]` work, with headings and aliases. A bare name finds the page in any folder.
  - `[Why](#why)` goes to that heading in the same note, as on GitHub, so a list of contents works. It opens the sections folded around the heading.
  - `![[image.png]]` embeds show, and so do callouts and the front matter as properties. `|300` after the name sets a width. For pixel art add `|pixel`: `![[cabin.png|pixel|128]]` is drawn sharp, at the nearest whole multiple of its size that fits. In a Markdown picture it goes after the description, in the same square brackets. In **Edit**, paste or drop an image, or use **Add media** in the editing row on a phone. A PDF (up to 25 MiB) is added the same way and gets a link, such as `[[report.pdf|Report.pdf]]`: it opens the PDF on its own page, not inside the note. `![[lesson.mp3]]` or `![[clip.mp4]]` shows a small player for audio or video kept in Attachments: play and pause, 5 seconds back and on, the speed and Repeat.
  - `@login` mentions a person (typing `@` offers everyone with an inbox); `@allhumans` mentions all of them, `@allagents` their agents and `@all` both.
  - A task ID like `C-42` in a task's description, comments or other task sections shows as a link to that task (an ID no task has stays plain text; the note itself isn't changed). Typing an ID's prefix, like `C-`, offers the vault's tasks: go on with the number (`C-12`) or words of the name (`C-link`), pick one with the arrow keys and Enter, or tap it, and it writes `[[Task name]]`. Escape closes the list.
  - `![[Page]]` and `![[Page#Heading]]` show that page, or that heading's section, inside the note.
  - Checkboxes can be ticked in Read mode.
  - A point with subpoints (bullets, numbers or checkboxes) has an arrow in Read mode that folds them away; only the view changes, never the note.
- **Base views:** `.base` files show as tables, embedded with `![[X.base]]` or opened from the tree. A ` ```base ` block writes a view right in the page, with what a `.base` file holds, and shows the same table. Their views are tabs, with filters, sorting, groups and formulas (with `if()`, `today()` and `date()`); "Last modified" is the date of the note's last commit.
- **CSV and TSV:** opens as an editable table (add or delete rows and columns) or as text, and saves back as it was: quotes, line breaks in cells, `,` `;` or tab separators, Excel's byte order mark and `sep=` line. A big table shows 500 rows at a time.
- **Other files:** JSON, YAML, TOML, HTML, CSS, JavaScript, Python, shell and other code open as text with colours, any other text file as plain text. PDFs show in the page on a computer, with **Open in a new tab** and **Download** everywhere. Anything else (audio, video, Word, Excel, archives) offers a **Download**.
- **Files that aren't UTF-8:** some older text and CSV files show � in place of some letters. The app shows them read only, so it can't damage those letters, and says so. To change one here, press **Download**, save it as UTF-8 in another program (in Excel: *CSV UTF-8*), and put it back in the vault. When another program changes such a file in your copy, **Upload** sends it exactly as it is.
- **Saving:** one commit per save. If a note changed on GitHub in the meantime, edits on different lines or different top-level front-matter fields merge and save automatically; the note says **Combined changes**. Real clashes show both versions side by side. **Combine** lets you choose each overlapping section and edit the result before explicitly saving it. A missing original, an unsupported front-matter layout or a large rewrite needs review. Repeated remote changes stop automatic retries and open the comparison; newer edits you type while saving stay in your draft.
- **Drafts:** unsaved changes stay in the browser and are offered back after the page closes. They stay until you choose **Restore them** or **Discard**, also if you only look at the note, or write something new in it. If the browser has no room to keep a draft, the note says so: save it before you leave. Leaving a note with unsaved changes asks first: **Save**, **Keep as a draft** or **Discard** (or **Stay**).
- **New notes:** pick a name, kind and folder, or set a repo's New notes folder and Note template so a new note needs only a title. The new note opens in Edit mode with the cursor under its title, so you can start typing at once.
- **New folders:** press **New folder**, beside **Files** in the file list, and give the folder a name, where it goes and its first note. The folder is saved with that note, in one commit: Git keeps no empty folders, and no placeholder file is added.
- **Move a note to another folder:** drag it in the file list onto a folder, or onto **Files** for the top level (a closed folder opens when you rest on it). Without a mouse: open the note and choose **Move to a folder** in the **More** menu, or in the menu of the page's name. The app asks before it moves anything. The note keeps its text and properties, and its links, and the links to it in other notes, still lead to the same pages: wikilinks, embeds, Markdown links, and links in properties. It's all one save, one commit on GitHub. The app says why when it can't: a note of that name is there already, the vault's settings name the page (Home, the note template) or it's someone's inbox, there are unsaved changes or text you haven't posted, or GitHub can't be reached (a move never waits to upload). Not changed: paths written in code blocks and in code on one line, in `.base` and `.canvas` files, and in a block's options, such as a folder name.
- **A note that isn't there:** an old link or address to a missing note offers **Create this note**, at that address, and **Go to Home**. In a vault that allows one page of a name, a page that was moved is offered instead.
- **An app of its own:** installs on a computer or a phone, with its own window and icon ([how](getting-started.md#5-install-it-as-an-app-optional)). Works at phone width, and with no connection: notes saved offline go to GitHub when it's back.
- **Help:** the question mark in the top bar (on a phone, **More (⋯) > Help and FAQ**) opens the guides and the [FAQ](faq.md) inside the app, also offline and before anything is set up; the first page links it too. They are the same Markdown files as in `docs/`, so people and AI agents read the same text ([Using Help](help.md#using-help)).
- **Look:** light and dark, following the device.
- **Settings in tabs:** **Vaults**, **Look**, **GitHub**, **This device** and **About**, one at a time, by click, tap or keyboard ([more](settings.md#settings-reference)).
- **Note width:** a note uses the whole width beside the file list. To keep it in a column in the middle instead, choose **Middle column** in **Settings › Look › Note width**, or **Custom** for any width: set it there, or drag the note's right edge on a computer; a double click on the edge goes back to the whole width ([more](settings.md#note-width)).
- **Line length:** in Read mode a note's text stops at 68 characters a line, which is easy to read, while tables, boards and code keep the whole width. Change it, or turn it off, in **Settings › Look › Line length** ([more](settings.md#line-length)).
- **Edit and Read together:** switching between Read and Edit keeps the same part of the note at the top. On a wide screen, the reading view beside the editor follows it as you scroll; to have each block start level with its line instead, choose **Match lines** in **Settings › Look › Edit and Read side by side** ([more](settings.md#edit-and-read-side-by-side)).
- **Fonts:** pick the font notes are read in and the font they're edited in, each on its own, in **Settings › Look › Fonts**: the app's default, System, Serif, Easy to read, Monospace, or any font installed on the device, by name. A sample shows each choice; a font that isn't on the device is named as missing, and the app's default shows instead. Kept on this device only; notes don't change ([more](settings.md#fonts)).
- **Colour scheme:** show the whole app in One Dark, Dracula, Nord, Solarized, GitHub Light or Paper, or keep its own colours, which go with your device's light and dark, in **Settings › Look › Colour scheme** ([more](settings.md#colour-scheme)).
- **Code colours:** a code block with a language after its backticks (` ```js `, ` ```python `, ` ```sh ` and more) is coloured by it, in Read and in Edit. Show code in colours you know from a code editor (Monokai, Dracula, One Dark, Solarized, GitHub and more), or keep the app's own, in **Settings › Look › Code colours**. Each brings its own background. Kept on this device only ([more](settings.md#code-colours)).
- **Art:** hide the night strip under the file list, or show a plain *Loading…* instead of the cabin while a note loads, in **Settings › Look › Art**. Each person signed in on the device keeps their own choice; with nothing chosen, the art shows as it always has ([more](settings.md#art)).
- **The files sidebar:** on a computer, drag its right edge to make it wider or narrower (or focus the edge and use the arrow keys; a double-click or Home gives the usual width), and hide or show it with the panel button at the top left. This device remembers both. On a phone the files open over the note.
- **Copy a page's link or path:** right-click the page's name at the top (a long press on a phone, or focus it and press Enter or the menu key) for **Copy link** (opens the page in the app, where the vault is set up), **Copy GitHub link** (the file on GitHub, for a GitHub vault) and **Copy file path** (its path in the repo or folder, for a terminal or an AI agent).
- **Keys:** Ctrl+S saves, Ctrl+E switches between Read and Edit, Ctrl+K searches the files, Escape closes an open menu or dialog. The first Tab on a page shows **Skip to the note**: press Enter to jump over the file list and the top bar. While the file list is hidden, Tab passes over it. A screen reader reads each dialog's title as its name. The focus stays where you were when you tick a checkbox, change a task's field, claim a task or close a dialog.
- **Vault rules (optional, per repo):** a generated navigation box shows folded and can't be edited, and a link to no page is warned about.
- **Backlog:** the list button beside Find in the file list opens every task of the vault on one page, with no board to put on a note: the open ones by default, by status, then priority, then the newest first. Pick one or more statuses, or **All, with finished** to list the done ones too (that filter is in the address, so it can be linked), and type in the box to narrow it by name, ID, person, area or type.
- **Task fields per project:** turn task fields on and off (status, priority, assignee, type, parent task, relations, sprint, estimate, due date), change their lists and property names, and add fields of your own. A task's page shows them in groups: Required, Status, Planning, RICE and Custom fields. Kept in the repo, so the whole team shares them ([more](settings.md#task-fields)).
- **Setup problems in sight:** when Add a vault, Task fields or Set up inbox overview can't save what you entered, the dialog says why right above its buttons, however far it's scrolled.
- **Subtasks** (` ```subtasks `): a task lists the tasks under it with their status and a progress bar, and **Add subtask** makes a new one under it. A saved Parent task that points to another task also has **Open parent** beside its picker; it opens the saved parent without changing the relation, while the picker remains for edits. Read-only tasks keep navigation but hide edit controls. Blank, missing, self or non-task targets have no shortcut. Renamed Parent task properties and task IDs work, normal unsaved-change confirmation still applies, and the shortcut works by keyboard or touch.
- **Relations** (` ```relations `): a task can be *blocked by*, *related to*, or *come after* or *before* other tasks; each shows on both tasks, and a task blocked by an open one isn't suggested.
- **GitHub issue links**: add a `github-issue` block to prepare an optional issue link. An empty block uses the note’s `issue` property; no reference makes no requests. Load issue reads title, state, assignees and labels using your token when you ask. Issue creation and automatic synchronization are not included ([options](blocks.md#github-issue)).
- **Task history** (` ```task-history `): one timeline of saved work notes, commit links and field changes, newest dated entry first; body edits link to their commit. Add the block to a task, or name another task with `task:`. New task templates use this one block after Comments. Older separate sections remain supported. Local vaults show saved entries and explain that Git field history is unavailable ([options](blocks.md#task-history)).
- **Commits** (` ```commits `): older tasks can list their saved commit links in this separate box. New tasks use Task history for those links too; the optional Task commits Action writes there when the block is present ([more](settings.md#task-fields)).
- **Sprint charts**: a `sprint-chart` block draws historical burndown with an ideal line, or velocity across ended sprints. It reads saved GitHub task snapshots in batches and reuses historical task revisions in memory while the app is open. It falls back to task counts when estimates are incomplete, and includes a text data table. Local vaults explain that Git history is unavailable ([options](blocks.md#sprint-chart)).
- **Sprints** (` ```sprint `): a sprint's page lists its tasks by status with how much is done, and **Start the next sprint** moves what's left into the next one. If one of those tasks changed on GitHub since the vault was loaded, nothing is saved and it names the task: reload and start again. A new local vault started from the Feature guide dates Sprint 1 from that day and Sprint 2 right after it, so the inbox's current-sprint progress and Tasks for today work from the start.
- **Optional inbox overview:** off by default in Settings → This device. Select vaults and per-vault identities in a private browser-local dashboard; **All inboxes** shows source-labelled reviews, questions, assignments, mentions and captures. Each item shows its vault name beside the title. A longer source identity appears only when selected vaults share a name; expand **Selected sources** for full details. Open an item to act in its source. Manual refresh, per-source access/offline states, no source writes or global capture. The dashboard needs its own backup and setup on each device. [Set it up](../example-vault/How%20To/Use%20your%20inbox.md#one-overview-of-selected-inboxes).
- **Inboxes:** an Inbox button opens your own inbox. An inbox opens with its Properties (owner, github, what was seen) folded away, like a task's; one click opens them. Needs attention can show **For review** first with `show: reviews`: tasks in Testing for the named reviewer, falling back to the assignee when no reviewer is declared, each with what changed and what to test from the task's ` ```review ` block. Use `review-statuses:` for custom review states. Reviews stay until the task leaves that state, and are not dismissed with Seen. **Tasks for today** keeps the existing `top-tasks` block and its Claim action. A dot says something waits on you.
- **AI agents (optional):** rules and step-by-step skills in the example vault for agents that sort your inbox into tasks, work on them and keep the board up to date ([more](ai-agents.md#working-with-ai-agents-optional)). Say **run the work loop**, and your agent takes the tasks one after another until you say stop ([how](ai-agents.md#the-work-loop)). A declared sibling registry can route an item to another authorized vault: the agent verifies the saved destination task before clearing the source ([how](../example-vault/How%20To/Use%20your%20inbox.md#an-item-for-another-vault)).
- **Sharing:** invite links that set up a repo on someone else's device; a `.commonplace.json` in a repo that adds it by itself for everyone who can save to it; read-only mode for people who can't push.


**What's next:** the [roadmap](../ROADMAP.md) shows what we're working on now and what comes after.

### Shared task ownership

Unassigned tasks form a shared backlog: give each person a `top-tasks` block with their own `owner`, the shared `areas`, and `sprint: off` to include unplanned tasks too. Claim saves In Progress and the block owner together. Its dialog first checks which files other tasks in progress plan to change (their [assets](blocks.md#assets)): it warns when the task shares one, and says so when it couldn't check. When someone else took the task first, Claim says who has it and changes nothing; when it changed but is still free, Claim keeps that change and sets the status, assignee and sprint. Starting an unassigned task through its status, a board or the editor assigns the signed-in person (their inbox name, or GitHub handle). Existing assignees and epics stay unchanged. Local vaults use the explicitly configured own inbox owner; without an identity the assignee stays empty. This also works with Sprint disabled.

### Work joins the current sprint

With Sprint enabled, Claim, an In Progress status change, and saving edits to an In Progress task put it in the current sprint automatically, in the same save. The editor shows the sprint, and the assignee, that Save added, and your cursor stays where it was. This moves work started early or resumed from another sprint; epics and completed/review history stay where they were. Without a current sprint the saved assignment stays unchanged. The sprint planner warns when completed tasks have no sprint, because its average only covers assigned work.

## Pausing and resuming tasks

Use **Pause** in a task's fields to put a task aside, in any state but Testing and Done: a To Do task, a claimed one, In Progress or Blocked work, or an epic. One save sets Paused, a UTC start time (`paused_since`) and the state it left (`paused_from`); the assignee stays. A paused task leaves Tasks for today, active sprint totals and occupied assets, and shows on the folded *Paused* list under the top tasks. **Resume**, there or in the task's fields, works at any time: it puts the task back in the state it left, clears the start and adds the elapsed minutes to `paused_minutes`, in that same save, and active work follows the current-sprint assignment. Pause replaces the older Waiting status: a note that still says Waiting is read as Paused, and Resume returns it to To Do. Pause and Resume work by keyboard or touch. Pausing an epic affects only that epic. If all unfinished direct parts are Paused, the epic and its parts list show a computed Paused label without rewriting part statuses; resume open parts individually. Moving a card into or out of Paused on a board, or picking Paused in the Status menu, saves the same pause fields in that one save.
