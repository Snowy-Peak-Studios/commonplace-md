# Settings reference

[README](../README.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

Settings is in five tabs, one shown at a time:

| Tab | What's in it |
| --- | --- |
| **Vaults** | The notes repos and the vaults on this device: add one, look for vaults, each repo's fields, Task fields, sharing, [folders for the list](#vault-folders) |
| **Look** | How the app and its notes look on this device: [colour scheme](#colour-scheme), [note width](#note-width), [line length](#line-length), [Edit and Read side by side](#edit-and-read-side-by-side), [fonts](#fonts), [code colours](#code-colours), [art](#art) |
| **GitHub** | This device's token, and tokens for other owners |
| **This device** | The inbox overview, saves waiting to upload, the copies of the vaults, unsaved drafts, the app version |
| **About** | Support Commonplace.md |

Pick a tab with a click or a tap, or with the keyboard: **Tab** reaches the chosen one, **←** and **→** move between them, **Home** and **End** go to the first and last. On a phone the row of tabs scrolls sideways. An address can open a tab: `#/settings?tab=look` (or `vaults`, `github`, `device`, `about`). After a change that redraws the page, Settings stays on the same tab.

Each repo in **Settings › Vaults › Notes repos** has these fields. Paths are inside the repo's **Folder** (or the whole repo when it's empty). The second column is the same setting's name in an invite link.

| Field | In a link | What it does | Example |
|---|---|---|---|
| Name shown | `label` | What the repo is called in the list at the top of the files. Empty: `owner/repo`. | `My notes` |
| Owner | `owner` | The GitHub user or organization the repo belongs to. | `ann-example` |
| Repo | `repo` | The repo's name. | `notes` |
| Branch | `branch` | The branch the app reads and saves to. Empty: `main`. | `main` |
| Folder | `folder` | Show only this folder of the repo. Empty: the whole repo. | `notes` |
| Start page | `home` | The note that opens first. | `Home.md` |
| Inbox page | `inbox` | A note for quick notes and tasks. It gets an Inbox button and shortcut. Empty: no button. | `Notes/Inbox.md` |
| Inboxes folder | `inboxes` | A folder with one inbox per person. The Inbox button opens the one whose `github` property is your login. | `Notes/Inboxes` |
| New notes folder | `notes` | New note asks only for a title and puts the note here. Empty: you pick the name, kind (note or CSV) and folder each time. | `Notes` |
| Note template | `template` | A note that new Markdown notes start from. `{{title}}` becomes the title and `{{date}}` today's date (YYYY-MM-DD). Empty, or the file isn't there: a new note starts with `# Title`. | `Templates/Note.md` |
| Attachments folder | `attachments` | Added images go here, inside the vault. Leave empty to save them next to the note. | `Attachments` |
| Vault rules | `vault=1` | The generated navigation box (between `%% nav: … %%` and `%% /nav %%`) shows folded and can't be edited, links that lead to no page are warned about, and a new note's title must not already be a page anywhere. | on |

A local vault has only Name shown and the fields from Start page down: it has no owner, repo, branch or folder, and no invite link.

Settings live in this browser's storage, so each device has its own. An invite link copies them to another device, and so does a repo's `.commonplace.json` (see [Sharing](collaboration.md#sharing)).

### Vault folders

With many vaults, group them in the list at the top of the files. In **Settings › Vaults › Vault folders**:

- **Add a folder** and give it a name (up to 40 characters).
- Pick each vault's folder beside its name, or **No folder**.
- **Rename** or **Remove** a folder. Removing one never removes a vault: its vaults stay in the list, without a folder.

The list shows the vaults without a folder first, then each folder's name with its vaults under it. A folder with no vaults shows only in Settings. Every change is kept at once, in this browser only: the vaults, their notes and what other people see stay as they are.

### Colour scheme

**Settings › Look › Colour scheme** sets the colours of the whole app: the file list, the bars, notes in Read and in Edit, boards, dialogs and Settings. Pick one from the list, by mouse, touch or keyboard; the page changes at once.

| Choice | What it looks like |
|---|---|
| The app's own (the default) | The app's own colours, light or dark as your device asks |
| One Dark, Dracula, Nord, Solarized Dark | A dark page, also when your device is set to light |
| GitHub Light, Solarized Light, Paper | A light page, also when your device is set to dark |

To go with your device's light and dark again, pick **The app's own**. Some of a scheme's colours are a little lighter or darker than its usual ones, so that all text is easy to read (at least 4.5:1).

A scheme brings its colours for code too. A choice in [Code colours](#code-colours) other than **The app's own** still decides the colours of code. A printed note or a PDF keeps the app's light colours.

Each person keeps their own: like the [Art](#art) choice, it's kept in this browser's storage for the GitHub account this device is signed in with, or for this device with no token. The notes don't change.

### Note width

**Settings › Look › Note width** sets how wide a note is on a computer:

- **Whole width** (the default) uses all the room beside the file list, in Read and in Edit, for notes, text files and base files.
- **Middle column** keeps a note in a column in the middle, with shorter lines (760 px; text files 900 px, base files 1400 px, Edit with the preview beside it 1500 px).
- **Custom** keeps a note in a column in the middle as wide as you like: move the slider, from 480 px to all the room there is, and the note follows at once. Text files are 140 px wider than a note. In Edit mode with the preview beside the editor, the page holds two columns of that width (less 20 px). Base files stay at least 1400 px wide, as in the middle column, and wider if you set a wider column. **Back to whole width** returns to the default.

On a computer you can also drag the right edge of a note or a text file: it has a thin line with a small grip in the middle of the screen; drag it out or in, and the column grows or shrinks on both sides. That sets **Custom** to the new width. The edge also takes the keyboard: Tab to it, then the left and right arrows make it narrower or wider (hold Shift for bigger steps), and Home returns to the whole width. A double-click on the edge returns to the whole width too.

CSV files and wide tables in a note keep the room they have today, whatever the width. On a phone a note always uses the whole width, and there's no edge to drag. The choice is kept in this browser's storage, so each device has its own.

### Line length

**Settings › Look › Line length** sets how many characters a line of a note's text may have in Read mode, so your eyes find the start of the next line easily. It's 68 to start with; about 60 to 75 is comfortable. Move the slider (45 to 120) and the note follows at once; **Usual (68)** puts it back, and **No limit** lets the text use the whole width. It limits a note's own text: paragraphs, lists, quotes, callouts and headings, also in a task's sections. Tables, boards and other blocks, bases, diagrams, pictures and code keep the whole width, and the text stays where it starts. Edit mode isn't changed. On a phone the screen is already narrower than the limit. It works with any **Note width**. The choice is kept in this browser's storage, so each device has its own.

### Edit and Read side by side

Switching between Read and Edit keeps the same part of the note at the top, on every screen, so you don't lose your place. In Edit mode on a wide screen, the reading view shows beside the editor; **Settings › Look › Edit and Read side by side** sets how it follows the editor:

- **Scroll together** (the default): as you scroll, the reading view slides so the part beside the top line of the editor is level with it. Lower down the two can drift apart a little, where a block is taller in one view than in the other. At the top of the note both start together.
- **Match lines**: each block of the reading view starts level with its line in the editor. Where the reading view is taller (a callout, a picture), the editor leaves space above the next line, so both stay in step all the way down.

Headings line up by their own line, and a long line that wraps lines up by its first row. A code block lines up by its opening line. On a phone, or a narrow window, only one view shows at a time, so only the switch keeps your place. The space is only on the screen: the note doesn't change, and printing shows it as it is. The choice is kept in this browser's storage, so each device has its own.

### Fonts

**Settings › Look › Fonts** sets the font a note is read in (**Reading**) and the font it's edited in (**Editing**), each on its own. Both start as the app's default.

| Choice | What it uses |
|---|---|
| App default | Inter, else the system's own font |
| System | The system's own font (Segoe UI, San Francisco, Roboto, …) |
| Serif | Charter, Iowan Old Style, Palatino, Georgia or another serif font |
| Easy to read | Atkinson Hyperlegible if it's installed, else Verdana or Tahoma |
| Monospace | Cascadia Code, SF Mono, Menlo, Consolas or another fixed-width font |
| A font on this device… | Any font installed on the device, typed by its name (common ones are offered as you type). The app's default stays behind it, so a font that's missing, or missing letters, falls back safely. Settings says whether the font was found. |

The choice is kept in this browser's storage, so each device has its own, and it's not in invite links or .commonplace.json. It changes only how notes look on this device: the note's text is never changed. The rest of the app (the file list, the bars, Settings) keeps its own font.

### Code colours

**Settings › Look › Code colours** sets the colours code is shown in: code blocks in a note, in Read and in Edit, and code files (`.js`, `.py`, `.json` and other text files with colours) in the editor. A code block is coloured when a language the app knows stands after its three backticks, like ` ```js ` or ` ```python `; any other block stays plain. Pick one from the list, by mouse, touch or keyboard; the page changes at once, and a sample under the list shows the colours.

| Choice | What it looks like |
|---|---|
| The app's own (the default) | The colours of the app's [colour scheme](#colour-scheme), light or dark with the page |
| Monokai, Dracula, One Dark, GitHub Dark, Solarized Dark | A dark code box with that scheme's colours, on a light page too |
| Solarized Light, GitHub Light | A light code box with that scheme's colours, on a dark page too |

Each scheme brings its own background, so its colours always read well. A few of a scheme's colours are a little lighter or darker than in a code editor, so that all of them stand out from the background enough (at least 4.5:1). Each part of the code has its colour: keywords, text in quotes, numbers, comments and names. In Edit, a coloured block has the scheme's background behind it; a block that is very long (over 100,000 characters) stays plain in Read and is coloured only in Edit; code that takes too long to colour, such as one with a very long line in some languages, stays plain in both. A printed note or a PDF keeps the app's own light code colours. The choice is kept in this browser's storage, so each device has its own; the notes don't change.

### Art

**Settings › Look › Art** chooses which of the app's pictures show, and lets you use your own for two of them:

| Choice | The default | Your own | None |
|---|---|---|---|
| **Night strip under the file list** | **Night sky**: the night sky at the foot of the file list | Your picture fills the strip, 64 pixels high; a wide one fits best | **Hide**: no picture there |
| **While a note loads** | **The cabin**: the small cabin with smoke from its chimney | Your picture, whole, up to 240 × 160 pixels | **Plain**: only the word *Loading…* |
| **On empty screens and in Settings** | **Show**: a small moving picture where there is nothing to show (an inbox with nothing waiting, a board with no tasks, a search with no results, no connection) and above Settings | – | **Hide**: only the words |

The page changes at once, in light and dark, on a computer and a phone. With nothing chosen, all of them show. If your device asks for less motion, the pictures stay still.

**Your own** asks for a picture (PNG, JPEG, WebP, GIF or AVIF, up to 25 MB) the first time; **Change picture** picks another. The same picture shows in light and dark, on a computer and a phone, and always stands still, also a moving GIF. The app keeps a small copy of it in this browser, without the file's hidden data (such as where a photo was taken), and never uploads it. Small pixel art stays sharp. If the browser's data is cleared, the app's own picture is back.

**Back to the app's art** brings back everything the app came with and removes your pictures from this browser, after asking; the files you picked stay where they are. **Settings › GitHub › Disconnect** removes them too.

Each person keeps their own: the choice is kept in this browser's storage for the GitHub account this device is signed in with, so two people who sign in with their own tokens in one browser each see their own art. With no token (only vaults on this device), it's kept for this device. The notes don't change.


### Task fields

<img src="images/illustrations/tasks-and-planning.png" alt="A pixel-art wooden tavern notice board with task notes and checklists" width="240" height="240">

A task is a note in the tasks folder (`Tasks/` unless you change it, inside the `folder` the repo's `.commonplace.json` names, whatever the repo's **Folder** setting here is), and its fields are properties in its front matter. In **Settings**, open the repo and press **Task fields**:

- **Tick fields on and off.** The ones the app knows: Status, Priority, Assignee, Area, Requested by, Reviewer, Type (Epic, Story, Task, Bug), Parent task, the four relations (Blocked by, Related, Comes after, Comes before), Sprint, Estimate and Due date. A repo with no setup has the first five, as before; a new setup starts with all of them on but Reviewer, the person who checks and approves the work, which a project turns on if it wants one. A new task's reviewer is who asked for it (its Requested by), else whoever makes it, and can be changed.
- **Change the lists** (statuses, priorities, types), the **property** each field is kept in (the parent task is `part_of`, since `parent` places a page in the vault's tree), the sprints folder and length, and the estimate's unit (points, hours or days).
- **Add a field of your own:** a name, its property, and its kind: text, number, date, a choice from a list, a person or a link to a page.
- **Save to the repo** writes it into the repo's `.commonplace.json`, under `tasks`, in one commit. Everyone on the project shares it, and **Share with everyone** keeps it:

  ```json
  {
    "label": "Our notes",
    "tasks": {
      "folder": "Tasks",
      "fields": {
        "status": { "on": true, "values": ["To Do", "In Progress", "Paused", "Done"] },
        "part_of": { "on": true },
        "sprint": { "on": true, "folder": "Sprints", "length_days": 14 },
        "estimate": { "on": true, "unit": "points" },
        "due": { "on": false }
      },
      "custom": [{ "name": "Component", "prop": "component", "kind": "choice", "values": ["App", "Docs"] }]
    }
  }
  ```

Folders stay inside the vault: a path with a `..` part isn't used, here or in the vault's other settings, and Settings says so.

**On a task's page**, the title comes first, then the fields that are on, as pickers and boxes (a list for choices, a date picker, a number, a page name for parent task, sprint and links) in the groups below, then the AI time estimate as one small line, then its other properties, folded until you open them. A change is saved at once: one line in one commit. Change several fields quickly and they're saved one after another; a field that waits is grey, with its new value. If the note has unsaved edits, the field changes with them and **Save** keeps both. A new note in the tasks folder starts with every field that's on, once a setup is saved.

The groups follow from the fields that are on, and a group with none isn't shown:

| Group | Fields |
|---|---|
| **Required** | Type, Priority, Area, Requested by: what every task should say. The name is a reminder; the app saves a task with one of them empty |
| **Status** | Status, Assignee, Reviewer |
| **Planning** | Parent task, Sprint, Estimate, Due date |
| **RICE** | your own number fields kept in `reach`, `impact`, `confidence` and `effort`, when all four are on ([RICE scoring](blocks.md#top-tasks)) |
| **Custom fields** | the other fields you added, in the order you added them |

**AI work history:** reserve `work_time` for AI-only whole minutes. An `ai-work-time` fenced block with `group: area-type` draws average minutes by area and type (`area` or `type` also work), sample counts and observed ranges. Only completed tasks in the current vault count; cancelled tasks, epics and invalid values are excluded. On unfinished tasks a read-only **AI time estimate** under the fields uses the same area and type, labels one sample provisional and leaves the manual estimate unchanged. No AI call, no measurement of people. See [Set up tasks](../example-vault/Set%20up%20tasks.md#ai-work-history).

**A link to the setup:** any note can link to `#/settings?fields`, which opens Task fields for the repo you're in, e.g. `[Set up task fields](#/settings?fields)`. The example vault's [Set up tasks](../example-vault/Set%20up%20tasks.md) page does, and its Task Board links to it.

**Boxes are blocks in the note:** a task's Subtasks, Relations and Commits boxes, and a sprint's Sprint box, show where the note has a block for them, so nothing shows that the note doesn't ask for:

````markdown
```subtasks
```
````

- The blocks are ` ```subtasks `, ` ```relations `, ` ```commits ` and ` ```sprint `. Move a block to move its box; take it out and the box goes.
- A blank task starts with Subtasks, Relations, Description, Acceptance Criteria, Comments, Commits and Work History in that order. A custom template can place its own boxes. A new sprint gets `sprint`.
- Write the task's Markdown in `description`, `acceptance-criteria`, `comments` and `work-history` blocks. Criteria checkboxes save with the note. Work History starts folded at the bottom. A `comments` block works on any note. Write and post from the box, with an editable `@login` for the previous commenter when their login is known and differs from yours. Type `@` to pick anyone with an inbox. See [Work with tasks](../example-vault/How%20To/Work%20with%20tasks.md#task-sections).
- **Another task's box, on any page:** a `task:` line in a ` ```subtasks `, ` ```relations ` or ` ```commits ` block (the task's ID, name or `[[link]]`) shows that task's box there, naming it; away from the task's own page it only reads. The example vault's Task Board shows its epic's subtasks this way.
- **A sprint's box, on any page:** a `sprint:` line in a ` ```sprint ` block shows that sprint's box there, naming it: `current` (the one going on today), `next`, or a sprint's name or `[[link]]`. When there's none it says so; **Start the next sprint** stays on the sprint's own page. The example vault's Home shows the current sprint this way.
- In other Markdown editors, blocks show their source. To show a task or sprint box on another page in Commonplace.md, give it a `task:` or `sprint:` line.

**Parent tasks and subtasks:** a task's parent is in its `part_of` property (or the property the setup names), as a link: `part_of: "[[Get set up]]"`.

- A task with subtasks lists them on its page, each with its status, under a bar of how many are done (*Done*, *Cancelled*, *Won't do* and the last status in your list count as done).
- **Add subtask** on a task makes a new task in the tasks folder, linked to it, with its area and sprint, and opens it.

**Relations:** a task can link other tasks as **Blocked by** (`blocked_by`), **Related** (`related`), **Comes after** (`after`) and **Comes before** (`before`), each a list of links: `blocked_by: ["[[Get set up]]"]` (other Markdown editors show plain links).

- A task's **Relations** box shows them both ways, each task with its status: its own links, and the other tasks' links to it, the other way round (a task blocked by B shows on B under *Blocks*; one that comes after B shows on B under *Comes before*).
- **Add relation** picks how they're related and the other task, by its ID or name; the x by one of the task's own links takes it out. Each is one commit of that one line.
- A task blocked by a task that isn't done isn't suggested in the top tasks; it is again once that task is done.
- The parent picker lists the tasks by ID and name (type either). A task can't be its own parent, or sit under one of its own subtasks.
- On the board, a base can group by the parent: the example vault's *By parent* view does (`groupBy: part_of`).

**Commits:** a task lists the commits in its `commits` property, the newest first, each linking to GitHub. The example vault's *Get set up* has two. The app reads them from the note, so it asks GitHub for nothing.

A GitHub Action fills them in by itself. After each push, it adds every commit whose message starts with a task's ID (`T-6: ...`, or `T-5, T-6: ...` for several tasks) to that task, as one line: `"[abc1234](https://github.com/you/notes/commit/...) T-6: the first line"`. To set it up in the repo that holds your vault:

1. Copy [`tools/task-commits/task-commits.yml`](../tools/task-commits/task-commits.yml) to `.github/workflows/task-commits.yml`, with your vault's branch in it, and [`tools/task-commits/task_commits.py`](../tools/task-commits/task_commits.py) to `.github/task_commits.py`.
2. To fill in the tasks you already have, run `python .github/task_commits.py --all` once at the repo's root, then commit.

- It adds its own commit after each push that has a task's ID, so pull before your next push.
- Pushes close together are fine: when a newer push changed the same task, it starts again from the newest commit, so every commit is recorded once. An older copy of the file can fail then; copy it again to get this.
- Commits made from the app (a save, a claim, a field change) are left out, and so is a push made only of them: those cost no Actions minutes.
- It sees the repo it runs in. Commits in other repos can still go in by hand, as a line like the ones above or a bare commit address.

**Sprints:** a sprint is a note in the sprints folder (`Sprints/` unless the setup says otherwise) with `start`, `end`, `goal` and, if you want it, each person's `capacity` (`["Alex 8", "Sam 5"]`, [Sprint block](blocks.md#sprint)); a task joins it with `sprint: "[[Sprint 12]]"`.

- A sprint's page lists its tasks by status, with how many are done and, when estimates are on, how much of the estimate.
- The sprint picker on a task offers the current sprint first, then the next one.
- **A new task** (a new note in the tasks folder) goes on the next sprint, if there is one, so the current sprint's plan stays as agreed; change it in its Sprint field. **Add subtask** gives it its parent's sprint instead, when the parent has one.
- **Start the next sprint** (on the latest sprint) makes the next note, its name counted on and its dates from the setup's length, and moves the unfinished tasks you keep ticked: one commit for all of it.
- A base can show the sprint going on today with `start <= today()` and `end >= today()`: the example vault's *Current sprint* view.
