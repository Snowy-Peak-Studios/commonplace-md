# Browser check

`run.mjs` opens the app in Chrome (headless) against the example vault on GitHub (`example-vault/` in this repo's
`dev` branch, where work happens). A fresh device joins it through an invite link (with `vault=1`, `notes=Notes`,
`template=Templates/Note.md`, the Inbox page, the Inboxes folder and the start page), and the script then checks:

- reading: the start page, an embedded section, an image, callouts, properties, the Inbox button and shortcut;
- links: following a wikilink, links with headings and aliases, no missing links;
- the navigation box: folded in the preview, and refused edits in the editor; a link to no page is warned about;
- ticking a checkbox and saving it, drafts after a reload, the conflict view when a save is refused, and the question when leaving unsaved changes (Stay, Keep as a draft, Discard, Save);
- a new note: only a title, in `Notes/`, started from `Templates/Note.md`;
- CSV tables: the reading list, and editing and saving a test table;
- parent tasks and subtasks: the example epic's list and progress bar, the parent picker refusing a loop, and Add subtask; a task's commits, from its `commits` property, with no search;
- sprints: a sprint's page, the sprint picker's order, Start the next sprint (one commit through the Git data API, answered by the script) and the board's Current sprint view;
- other kinds of files: a TSV as a table, JSON and Python with colours, a PDF (in the page, or Open and Download on a phone), and a Download for a file the app can't show;
- the Task Board's base views, with every tab's count checked against the notes' real properties and the real `Bases/Tasks.base`;
- the Guide's Mermaid diagrams in light and dark, the phone layout, and read-only mode;
- Task fields: a repo with no setup opens with a new project's fields, and saving writes them to `.commonplace.json`;
- a new device without an invite (it looks for vaults on GitHub quietly, then is sent to add a repo), one that finds a vault through a `.commonplace.json` and gets it added, and an older device whose `notes-app:` settings move to `commonplace:`.

It only reads from GitHub: every save (`PUT`) is caught and answered by the script, and a fake
`Data/Test table.csv` is added to the tree for the CSV checks, and `Data/Test song.mp3` for the download.

```sh
python tests/e2e/serve.py      # in the repo root, left running; port 8765 (python3 on Mac and Linux)
cd tests/e2e && npm install
GH_TOKEN=<a token that can read the repo> node run.mjs <folder for screenshots>
```

With the GitHub CLI, `GH_TOKEN=$(gh auth token)` works. Every line should start with `PASS`. Every failed request is listed
at the end with its address; the one expected is the `409 (Conflict)` the script fakes.

Every write is answered by the script: PUTs, and the Git data API's trees, commits and refs (Start the next sprint). Any other write is refused, so the check never changes the repo.

Settings, all optional:

| Variable | Default | What it is |
|---|---|---|
| `OWNER` | `Snowy-Peak-Studios` | The owner of the repo with the example vault |
| `REPO` | `commonplace-md` | That repo |
| `BRANCH` | `dev` | Its branch; `main` to check the released version, as on the live site |
| `FOLDER` | `example-vault` | The vault's folder in it (empty for the whole repo) |
| `BASE` | `http://localhost:8765/` | The app's address; use `http://127.0.0.1:8765/` if another server answers on `localhost:8765` |
| `CHROME` | Chrome's usual path on Windows | Chrome's path |

To check your own fork, push it and run with `OWNER=<you>`.

## Isolated inbox overview check

`node inbox-overview.mjs <screenshot directory>` uses fictional accounts and local fixtures. It intercepts every GitHub call and refuses all remote writes; it needs no token. `BASE` and `CHROME` have the same defaults as the main check. It covers exact branch/folder and local bindings, per-owner credentials, reviews and repeated captures, disabled/locked/missing/revoked sources, stale results, switching off during a read, private-host restrictions, setup save, keyboard source navigation, no-token local use, and desktop/phone light/dark layouts.

## Expanded settings scrolling check

`node settings-scroll.mjs <screenshot directory>` creates seven fictional local vaults with no token. It expands their Settings cards and selects every source in the inbox-overview setup. Real wheel scrolling and keyboard focus must reach the last fields while Cancel and Save stay visible, at desktop, phone and short-window sizes in light/dark. It also checks that entered values survive and the background stays still. No GitHub calls are made.

## Inbox identity setup check

`node inbox-overview-bindings.mjs <screenshot directory>` uses fictional local and remote vaults with every GitHub request intercepted. It verifies accent-equivalent names, exact mismatch diagnostics, explicit Check inbox/Use owner, absent owners, no initial source reads, per-owner credentials, access/module/folder failures, cancellation, source-write isolation and privately saved corrections. Desktop/phone light/dark screenshots include the fixed action footer.

## AI work history

`node ai-time.mjs <screenshots-folder>` uses fictional local and intercepted read-only GitHub vaults, with no real token. It checks custom task fields/folders/statuses, completed-only records, invalid/cancelled/epic exclusion, vault isolation, matching area/type estimates, unchanged manual estimates, one/no-sample states, explicit chart blocks, grouping choices, no writes and desktop/phone light/dark layouts.

## PDF export check

`node export-boxes.mjs <output-folder>` exports a made-up inbox and a page with the blocks that load by themselves while they still load: the PDF has their content and the reviews' small pictures, a box or picture that never comes or fails is named and holds nothing up (two cases wait out the 15 seconds), and the browser's own print names what isn't there.

`node export-pdf.mjs <output-folder>` uses local fixtures without a token or remote requests. It intercepts the print dialog, exports real A4 PDFs in desktop/phone light/dark modes, and checks expanded folds, callouts, embedded content, lazy images, Mermaid diagrams, a multi-page table, task field values and history, a long note (paragraphs, a list, a table, and a code block, a paragraph, a callout and a diagram taller than a page) at desktop and phone width, and a long task shaped like a real one (its fields box, its blocks, history lines full of code chips and task IDs, and notes where dozens of path, hash, link and highlight chips wrap) at desktop and phone width and in the middle column with no line length limit, with no line, row or code line crossing a page cut, no heading left at a page's end, no wrapped code chip painted over the text beside it, every picture and diagram on one page and no bigger than its own size, and the task fields box in its two columns across the paper, a table longer than a page at desktop and phone width (the same layout at both, its header row at the top of every page it continues on, no short word broken inside a cell, long links and hashes inside the paper), control removal, cleanup and unsaved drafts. Render the PDFs for visual review. The final native print/share sheet on mobile still depends on the browser and operating system.

## Local folder load check

`node local-load.mjs <screenshots-folder>` fills a folder in the browser's own private file system with notes and big files beside them, opens it as a local folder vault, and prints how long it took and how many bytes were read. It fails if opening reads the big files, makes any network call or shows a page error, and checks that a note and a big file still open from the list. `NOTES`, `BIG` and `BIG_MB` change the sizes; `BASE` and `CHROME` have the same defaults as the main check. No token is needed.

## Answered questions check

`node answered-questions.mjs <screenshots-folder>` makes a local browser vault with fictional people, an inbox, a question in an attributed agent comment and an older answered Question section. Posting a linked reply to the comment question must fold it under *Answered, waiting for the agent*, apart from what waits, and stay so after a reload; once both are answered nothing waits and the Inbox dot is off; a question the agent cleared leaves the list. Re-asking with identical wording must require a fresh linked reply. Desktop/phone light/dark screenshots. No token or remote calls.

## Comment reply check

`node comment-reply.mjs <screenshots-folder>` makes a local browser vault with fictional people: a mention in a task's Comments and an unrelated one in another note. It replies with **Post** in the Comments box and checks the saved dated comment, that the answered mention leaves Needs attention while the other stays, and that the Inbox dot agrees, before and after a reload. The Comments box must be one line high when empty, keep its text off the edge, grow with it and then scroll, on desktop and phone, light and dark. No token or remote calls.

## Group mentions check

`node group-mentions.mjs <output-folder>` checks `@all`, `@allhumans` and `@allagents` in a made-up vault: who gets them in Needs attention and the Inbox dot, Seen for one person only, what `@` offers and what Read mode says, on desktop and phone, light and dark.

## Search results

`node search-results.mjs <screenshot directory>` searches a made-up vault in the browser's own storage: the part of the line around the found word shows with the word marked, also in page names, folders and task IDs, for several words and signs, on desktop and phone, in light and dark, and a result opens by keyboard and touch.

## Task IDs in the file list

`node sidebar-task-ids.mjs <screenshots-folder>` uses fictional notes with every GitHub request intercepted and writes refused; no token. It checks that a task's ID shows before its name in the tree and in Recent, that a note outside the tasks folder (even with an `id` property) and a task without an ID show none, that the search finds a task by its whole ID or its start in any case (the whole ID first) and still by name, Ctrl+K, Tab and Enter to open it, and at phone width in light and dark that a long name is cut while its ID stays. `BASE` defaults to port 8785.

## Stuck folder check

`node local-stuck.mjs <screenshots-folder>` keeps a folder vault in the browser's own private file system and makes the browser never answer whether the page may open it, as Chrome has been seen to do for a folder kept from an earlier visit. Within a few seconds the app must ask to pick the folder again instead of staying on "Loading the files…", and picking it opens the vault. No token or network calls.

## Task folder check

`node task-folder.mjs <screenshots-folder>` opens a fictional GitHub vault whose `.commonplace.json` names the folder `Wiki`, with the **Folder** setting empty and set: either way a task draws every box and its fields, with no connection and after **Task fields** is saved too, and the saved file keeps its own paths. Every request is answered by the test.

## Opened clone check

`node opened-clone.mjs <screenshots-folder>` opens a repo's clone with **Open a folder as a vault**, its `.commonplace.json` naming a `folder`: the vault gets the settings in it, every task box is drawn, and links and pictures resolve. A clone opened by an older version is corrected when it opens, with its drafts, folds, recent notes and changed settings kept; one with a draft outside the folder waits and says so. A folder with no marker, a broken one, or one whose folder isn't there opens as it is. `ONLY=<words>` runs the parts whose name has them. No token or network calls.

## Version switch check

`node version-switch.mjs <screenshots-folder>` serves this clone at both `/` and `/dev/` on a port of its own (`PORT`, default 8799), as GitHub Pages serves `main` and `dev`. On the released version the **⋯** menu's **Try the dev version** must open `dev/` at the same note and remember the choice; there **Use the released version** must come back. Desktop/phone light/dark screenshots of the menu; no token, page errors or network calls.

## Restore and download checks

`node restore.mjs <screenshots-folder>` makes a fictional local vault (Markdown, an empty file, a picture, Unicode names, a `.commonplace.json`), saves it as **Download a copy** does, and restores the zip through **Add a vault on this device**: into this browser and into a folder (the browser's own private file system stands in for one picked on the disk). It checks the preview before writing, the settings, edit, save and reload, every file's bytes, a folder that already has notes being refused, bad zips (a path outside the vault, not a zip) refused with nothing registered, and the first page's **Restore a copy you downloaded** at phone width. No token or remote calls.

`node download.mjs [unzipped folder] [screenshots-folder]` opens the download to try it out from the disk (`file://`) in Chrome, Edge and Firefox, after `node tools/download/build.mjs` in the repo's root: the example notes, the *Trying it out* line, diagrams, pictures, an edit kept after a reload, Settings with no token, phone width, no network and no page errors.

`node tags-stars.mjs <screenshots-folder>` makes a local browser vault with fictional notes, some tagged and rated. It sets, clears and zeroes a note's stars (each saving only the `rating` line), checks the keyboard and a tap on a phone, opens Find from a tag chip and from the file list, and filters by tags and stars (in the address; Back undoes a click), at desktop and phone width in light and dark. No token or remote calls.

## Automatic sprint assignment

`node work-sprint.mjs <screenshot directory>` uses a local browser vault with no token or remote requests. It checks Claim, starting future work, active-task field edits and editor Save, completed history, and the planning warning for missing historical sprint assignments. It also checks the sprint block's capacity per person: who is over, who has no tasks or no capacity, entries that can't be read, a sprint without tasks, and that a sprint without `capacity` or with `show: progress` shows none of it. It captures desktop/phone light/dark layouts. Start a local server and set `BASE` if its port differs from the script default (8781).

## Claim a task someone else took

`node claim-race.mjs <screenshot directory>` checks Claim in a top tasks box when the task changed on GitHub meanwhile, with a fictional GitHub and no token: taken before or during the claim, only its text changed, changing again and again, deleted, also changed on this device, claimed from the next sprint, and offline; with and without the browser's own copy of the notes, and in a vault on this device. Then the box's priority and area lists, **Not now**, **Unclaim** and **Resume**, and a board's **Edit card**, when the save is refused: the message is plain, the newest state shows, and nothing is overwritten.

## Complete an inbox review

`node review-done.mjs <screenshot directory>` intercepts every GitHub request with fictional fixtures and needs no token. It checks confirmation/cancel, keyboard completion, exact one-save status changes, preserved task fields, custom status properties, stale revisions/reviewers/states, write conflicts and read-only rows, the commit, test result and decision lines, and what a task finished without a result says. It then opens a folder vault and a browser vault kept on this device, where the button must save too, and still refuse a task that changed. Desktop/phone light/dark screenshots are saved. `BASE` defaults to port 8781. A last part checks that where to find the work and its screenshots show small in the inbox and on the task, open in full size by keyboard and touch, and leave no gap when there is no picture.

## Task field history

`node task-history.mjs <screenshots-folder>` uses fictional GitHub fixtures with all remote calls intercepted and writes refused. It checks custom field and body rows, author/date/commit links, paging pinned to the loaded branch, per-owner tokens and vault folders, safe value display, failed reads/retry, another task, no-block behavior and local/no-token isolation. Desktop/phone light/dark screenshots verify that loaded pages survive viewport changes. No real token is needed.

`node agent-sign.mjs <screenshots-folder>` uses a made-up GitHub (reads only) and a vault on the device: a task its agent has in progress shows the last update and step on its card and its page, is marked after three hours, and counts on without a reload; a claim that arrives while the board is open shows up, and without GitHub's dates nothing is marked; no other task shows it, and only those notes' dates are asked for. Screenshots on desktop and phone, in light and dark.

`node last-handoff.mjs <screenshots-folder>` opens made-up tasks in a vault on the device: an unfinished task shows its newest handoff above its text in both history formats, a finished one and one without a handoff don't, **Copy for a new session** copies the next step, the questions and the checks, and nothing is saved or sent. Screenshots on desktop and phone, in light and dark.

## Sprint charts

`node sprint-charts.mjs <screenshots-folder>` uses fictional GitHub snapshots with every remote request intercepted and writes refused. It checks burndown, ideal values, velocity at sprint end, custom field names, deleted historical tasks, estimate fallback, owner tokens and folders, unavailable history/retry, local/no-token isolation, explicit blocks and preview resize. Review desktop/phone light/dark screenshots.

## Board lanes and work limits

`node board-lanes.mjs <screenshots-folder>` uses fictional GitHub notes with every request intercepted and saves answered locally. It checks all four lane modes, empty targets, multi-area cards without double-counting WIP totals, atomic status/lane moves, permitted overflow, mobile selectors, stale fields, save conflicts and read-only views. Review desktop/phone light/dark screenshots. Lanes must share one row of column names (kept at the top of the page) and one sideways scroll, with short empty lanes; a redraw keeps the scroll, and a printed copy names each column.

## Read-only issue foundation

`node issues.mjs <screenshots-folder>` uses fictional GitHub issues with every remote request intercepted and writes refused. It checks empty/absent blocks with no issue reads, explicit Load/Refresh, property/block references, target-owner tokens, metadata escaping, failed reads/retry, PR rejection, stale results and local/no-token isolation. Desktop/phone light/dark screenshots. No real issue is created or read.

## Calendar and the copy on this device

`node calendar.mjs <screenshots-folder>` and `node device-copy.mjs <screenshots-folder>` use fictional vaults with every GitHub request answered in the script. The first checks the calendar block; the second closes the app part of the way through a download and checks what the next start shows, that dropping or moving a copy asks first while a save waits, and that after **Allow the folder** its bar goes and the folder's files show, while the open note keeps its unsaved text. No real repository is changed.

`node remove-vault.mjs <screenshots-folder>` checks that removing a vault, or disconnecting, offers to delete its notes from this browser, names a save that isn't on GitHub first, and lists the notes that were kept. Its vaults are fictional too.

## Ready tasks

`node ready-tasks.mjs <screenshots-folder>` checks the ready-tasks block on a fictional vault: what can start and what waits, tasks that block each other, notes that can't be read, and GitHub out of reach. Every request is answered in the script.

## A weak connection

`node weak-connection.mjs <screenshots-folder>` saves a note GitHub gets but never answers: after about 20 seconds the save waits on the device, and the next one goes on it with no false conflict. The vault is fictional and every GitHub request is answered in the script.

## A block that fails

`node base-groups.mjs <screenshots-folder>` groups a table by a link: each group's heading is a link that opens its note, and plain values stay plain. A vault in the browser only, no request to GitHub.

`node block-fails.mjs <screenshots-folder>` breaks a few blocks on purpose as their code loads: each leaves a short message in its place, the rest of the note is drawn and can be edited, and a task whose form fails still opens. A vault in the browser only, no request to GitHub.

## A board offline

`node offline-board.mjs <screenshots-folder>` changes, makes and opens tasks with no connection and checks the board's columns after each step, then has GitHub fail to give a task for a moment: the board says so and reads it again. A fictional vault; every request is answered by the test.

`node offline-fields.mjs <screenshots-folder>` opens a vault with task fields of its own online, then loads the app again with no connection, or with GitHub's settings answer failing: the task, its form and the board keep those fields, and new ones from GitHub are taken when the connection is back.

## Two tabs

`node two-tabs.mjs <screenshots-folder>` opens the app in two tabs: a vault added, renamed or removed in one shows in the other, and survives a Settings form the other had open before. Vaults in the browser only, no request to GitHub.

## Combining save conflicts

`node save-conflicts.mjs <screenshots-folder>` uses fictional notes and intercepts every GitHub request. `BASE` defaults to port 8784. It checks automatic saves of disjoint lines and front-matter fields, real-clash preview/save and cancellation, immutable originals for restored drafts, missing-original fallback, bounded repeated remote saves, typing during an accepted retry and offline queue fallback. Desktop/phone light/dark screenshots show the overlap review. No real repository is changed.

## Markdown formatting toolbar

`node formatting.mjs <screenshots-folder>` uses fictional local notes and refuses external requests. It checks selection/caret formatting, line transforms, independent undo/redo, keyboard shortcuts and toolbar focus, property/navigation protection, read-only editors, Read-mode hiding and desktop/phone/narrow light/dark layouts. `BASE` defaults to port 8833.

## New tasks box

`node newtasks.mjs <screenshots-folder>` and `node capture-attachments.mjs <screenshots-folder>` use fictional vaults kept in the browser and fail on any GitHub call. The first checks that Add saves the note at once, a failed save (the ideas stay as an unsaved change, also through a draft), an edit made by another tool, Windows line endings, editing the list, that every Reload asks before it drops text that isn't added yet, and that Reload, leaving the note and closing the tab ask before they drop a comment that isn't posted (one question for a comment and an idea, none for an empty box or a posted comment). The second checks pasted and picked files. Desktop/phone light/dark screenshots.

## Changing properties

`node properties.mjs <screenshots-folder>` uses a fictional task in the browser and refuses external requests. Its properties are written in unusual but valid ways: a list with an empty line in it, brackets over several lines, a name in quotes, a space before the colon. Changing the status and priority, and removing a relation, must leave every other property as it was. Keyboard and touch, desktop and phone, light and dark.

## Late page loads

`node late-pages.mjs <screenshots-folder>` uses fictional vaults in the browser and a made-up token; every GitHub request is answered by the check. It holds back a slow step, opens another page, then lets the step finish: a note, a failed note or a file list must not replace Settings or Help, and saving a token, looking for vaults, removing a vault or opening an invite must not bring its page back or break the note opened meanwhile. Staying on the page still shows the result. Desktop and phone, light and dark.

## New notes

`node new-note.mjs <screenshots-folder>` uses fictional vaults in the browser and refuses external requests. A new note, task or subtask must open with the cursor under its title, so typing works at once and stays apart from a note template's own text. It must not take the focus when another note opens, when the person types in another box meanwhile, or after **Stay** on a changed note. Making the note of an open "No such file" page must show it. Keyboard and touch, desktop and phone, light and dark. `BASE` defaults to port 8842.

## New folder

`node new-folder.mjs <screenshots-folder>` uses a made-up GitHub and a vault on the device, and refuses external requests. New folder must save the folder with its first note, in one commit and with no placeholder file, and open the note ready to type in. Names that can't be used are refused with the reason, a save that fails keeps the names, and a vault you can only read has no button. The button is beside New note, in the same size and colour, and the search keeps its room when the file list is narrow. Keyboard and touch, desktop and phone, light and dark.

## Move notes

`node move-notes.mjs <screenshots-folder>` moves notes between folders on a made-up GitHub and in vaults on the device: by drag, with the keyboard alone and by touch. The note and the notes whose links change must go in one commit, with everything else as it was. It checks cancel, taken names, pages the settings name, unsaved text, read-only vaults, a save by someone else at each moment, a refusal, no answer, a second press while it saves, and that a draft follows its note.

## Settings in tabs

`node settings-tabs.mjs <screenshots-folder>` uses fictional vaults in the browser, and fails on any GitHub request. One panel of Settings shows at a time; tabs switch by click, keyboard and tap, an address names a tab, and a change that redraws the page stays on its tab. Settings must open with its chosen tab in view, also on a narrow phone. The chosen button of a row must stand out from the row and be readable: in Settings, Read/Edit above a note, and New note. Keyboard and touch, desktop and phone, light and dark. `BASE` defaults to port 8765.

## Links to headings

`node heading-links.mjs <screenshots-folder>` uses a fictional vault in the browser and refuses external requests. A note's own list of contents (`[Goals](#goals)`) must scroll to each heading and keep the note open: also a heading with punctuation or an emoji, a repeated one, one in a folded section or a task's section, a second press, and with unsaved text. It must stay there, also beside the editor, with either way to line the two up and with a slowed browser. A heading that isn't there says so. A link to another page's heading opens it there. Keyboard and touch, desktop and phone, light and dark. `BASE` defaults to port 8843.

## Drafts

`node drafts.mjs <screenshots-folder>` uses a fictional vault in the browser and refuses external requests. A draft must stay after only looking at the note, reloading, or writing and saving something new, until **Restore them** or **Discard**. Restoring over new text keeps that text as a draft. The same note open in two tabs must not lose or bring back the other's draft, and saving a draft from before a change to the file must show both versions. When the browser's storage is full, the note must say so and **Keep as a draft** must not leave it. Keyboard and touch, desktop and phone, light and dark.

## Windows line endings

`node line-endings.mjs <screenshots-folder>` uses a fictional vault in the browser and refuses external requests. A note, a table and a text file with Windows line endings must open without unsaved changes, in Read and Edit, on desktop and phone, light and dark. A real change, by touch or keyboard, must still count, save and combine with another tool's edit, and a picture added first in Edit must be linked at the cursor.

## The More menu and dialogs

`node button-rows.mjs <screenshots-folder>` uses a fictional vault in the browser and refuses external requests. On a computer and a phone, in light and dark, side by side in about 20 seconds, it checks that Read/Edit, Table/Text and **Kind** in New note tell a screen reader which button is chosen; that these rows, those in Settings, the rows of More and a dialog's buttons are at least 40 px high on a phone, and a dialog's buttons evenly wide, in even rows from 320 to 860 px; that a row's edge can be seen in a card and a dialog; that Kind changes under the mouse, and the first page's buttons keep their colours; that the ring around a dialog's scrolling text is inside it; that a long message uses a phone's width; and that a missing page is named in the browser tab with nothing marked as open in the file list. It lists every fault, not only the first.

`node menu-and-dialogs.mjs <screenshots-folder>` uses a fictional vault in the browser and refuses external requests. It checks that Escape closes More by keyboard, mouse and touch and puts the focus back on it, that one Escape closes one thing (the menu, the file list, a dialog or the editor's search), that the focus is back on More after a dialog opened from it, and that each dialog's name for screen readers, as the browser gives it, is its title.

## Skip the file list

`node skip-files.mjs <screenshots-folder>` uses a fictional vault in the browser and refuses external requests. With the keyboard alone, on a narrow window, a phone and a computer: Tab must never stop in the file list while it's hidden, or anywhere out of sight; opening the list takes the focus into it and closing gives it back; Ctrl+K still opens it with the search ready; and **Skip to the note** goes to the note, or to its text in Edit, without changing the address.

## Setup errors

`node setup-errors.mjs <screenshots-folder>` uses made-up vaults in the browser and refuses external requests. It checks that what stops Add a vault, Set up inbox overview and Task fields is said once, in red, right above the buttons and in sight without scrolling, on a computer and a phone, and that it's marked as an alert for screen readers. While a dialog works, a second press by mouse, touch or keyboard must start nothing (one vault, not two), Cancel must leave nothing half made, saving can't be left half way, and after a failure the button is ready again with the focus.

## Shared GitHub links

`node shared-links.mjs <screenshots-folder>` uses a made-up GitHub with several vaults, one with another ID than the sender's, and refuses other requests. It checks that a GitHub link to a note, a heading or an attachment opens in the vault that has it, from a note, from the search box and from a copied link, on a computer and a phone, in light and dark; that a file newer than the list is found; and that a missing file, another repo, branch or folder and a refused repo are explained, with the link kept.

## Missing notes

`node missing-note.mjs <screenshots-folder>` uses a made-up GitHub and vaults in the browser, and refuses external requests. It checks that an address with no note behind it offers Create this note and Go to Home, on a computer and a phone, in light and dark; that a moved page, a name with other capitals, a file that isn't a note and a person who can only read get the right offer; that a folder in other capitals isn't made twice and a partial file list doesn't hide a note; and that on GitHub it's one save, an error can be tried again, and a note made or moved meanwhile isn't overwritten or made twice.

## Files that aren't UTF-8

`node not-utf8.mjs <screenshot directory>` types in a table, a text file and a note that aren't UTF-8, in a vault on a made-up GitHub and in one in the browser, and checks that no byte changes. It also checks the download, Upload and Compare of such a file, unsaved changes from before, and that a byte order mark stays when a note is saved. It refuses external requests.

## A partial file list

`node partial-list.mjs` uses a made-up GitHub that sends only part of its file list, and refuses external requests. For a copy in the browser and one in a folder it checks that nothing is removed from the device, that a save made with no connection is uploaded though its note isn't in the list, that a file that isn't text is kept byte for byte once it's opened, and that with a whole list a note deleted on GitHub still goes.

## Quick field changes

`node quick-fields.mjs <screenshot directory>` uses a made-up GitHub that holds back a save, and refuses external requests. It changes more fields while the first is being saved, by mouse and by keyboard, and checks that each is saved, one after another. It does the same with a pause, also by touch, text typed meanwhile and Save, leaving the note and coming back, closing the page, a draft restored meanwhile, two relations taken out, and two pickers in Tasks for today. A note changed elsewhere must still be refused, never written over. It also checks the form's named groups, with RICE and custom fields: their order, Tab, saving and the fit at four widths and on paper, upright and on its side, and that a note cannot name a group. Phone/desktop light/dark screenshots.

## Top bar width

`node toolbar-fit.mjs <screenshots-folder>` uses a fictional vault in the browser and refuses external requests. It opens a saved and a changed note at 17 widths from 320 to 1280 px, also with the Inbox and Up buttons and the longer Upload label, and fails when a control of the top bar is off the screen, covered or under 24 px wide. At 320 px it opens the More menu and saves by keyboard and by touch. Up to 600 px, Forward, Reload and Help must be in the More menu and not in the bar, and the title must keep at least 50 px; Reload and Help are picked there by keyboard and by touch. Phone/desktop light/dark screenshots.

## Token access and repair

`node token-access.mjs <screenshot directory>` intercepts every GitHub request with fictional credentials and refuses writes. It checks main and owner source labels, retained owner tokens after a main-token save, direct recovery by keyboard and touch, exact owner replacement, repo source labels, local use without network requests and desktop/375 px phone screenshots in light and dark. No real token is needed. `BASE` defaults to port 8795. It also checks that Look for vaults goes on after a token GitHub refuses, and names it.

`node note-safety.mjs <screenshots-folder>` opens a made-up hostile note, on its own and embedded, on a computer (light and dark) and at 390 px. It fails when the note's style code, forms, dialogs, pop-ups or ids reach the page, when the note covers any part of the app around it, or when something is fetched from another site. It also checks that task boxes, table alignment, text colour, details, callouts and anchors still work. It uses a local vault in the browser and no token.

`node pixel-art.mjs <screenshots-folder>` draws small pictures with and without `|pixel` in a made-up vault. Pixel art must show only its own colours, at a whole multiple of its size that fits the page, in text, tables, folded parts, embedded pages and an exported PDF; other pictures stay smooth. Desktop and phone, light and dark. `BASE` defaults to port 8849.

`node keep-focus.mjs <screenshots-folder>` uses the keyboard in a made-up vault: after a checkbox, a task field (a choice, Enter, Tab), a board's status, Export and Claim, the focus must be on the same control, or on the same task when its button changed, at desktop and phone width. It must not come back after a click beside it. `BASE` defaults to port 8850.

`node welcome-art.mjs <screenshots-folder>` opens the first page with nothing set up: the cabin (`icons/cabin.png`, the README banner at its own 384 x 108 pixels) must be sharp and still at a whole multiple of its size, with the whole name and the first choice's button in view, at six window sizes, light and dark, for an invited person, and offline. `BASE` defaults to port 8851.

`node exact-files.mjs <screenshots-folder>` checks that pictures and PDFs keep every byte, with a made-up GitHub and a vault in the browser: put in the copy by another program with no note linking to them and uploaded from Settings (which must name the file that did or didn't go up) or from the PDF's own page, changed on GitHub, changed in both places, and attached to a note (chosen, pasted, dropped; too big; offline). `BASE` defaults to port 8852.

`node code-blocks.mjs <screenshots-folder>` opens a made-up note with code blocks on a computer and a phone, light and dark. Read and Edit must colour each block by its language, in the page's own colours and in a scheme's, keep its text, and leave a block with no or an unknown language plain. In Edit the box must lie behind the lines and under the selection, also with Match lines on, the cursor must show on it, and typing a language must colour the block at once. Paper must keep the app's own light colours. Forty blocks of code made to hang the reader must not hold the page up. It uses a vault in the browser and refuses external requests.

`node app-colours.mjs <screenshots-folder>` opens the example vault in the browser in every colour scheme, on a computer and a phone. Every visible text of a note, Home, a board, a task, the blocks page and Settings must be at least 4.5:1 on what is really behind it. A scheme must be on before the app has loaded, stay whatever the device asks for, follow another tab, be kept per person, bring its code colours and diagrams, and leave paper and the PDF light.

`node empty-scenes.mjs <screenshots-folder>` opens an inbox with nothing waiting, a board with no tasks (with and without lanes), a search with no results, a vault that can't be reached and Settings, in a made-up vault, at three window sizes, light and dark. Each small scene must be sharp, move, fit the page and stand beside its words; stay still when the device asks for less motion; and go, without its words, when **Settings › Look › Art** hides it. **Add task** on the empty board must make a task that then shows on it.

`node html-page.mjs <screenshots-folder>` opens HTML files from a vault as pages (Read) and as their source (Edit, or Source in a repo that can only be read), on a computer and a phone. One of them is hostile: a server in the script counts the connections it opens, and none may come.

`node vault-folders.mjs <screenshots-folder>` puts vaults in folders (Settings › Vaults › Vault folders): made, renamed and removed with the keyboard, on a computer and a phone, light and dark, and in a second tab. The stored vaults and their notes stay byte for byte the same.

`node own-art.mjs <screenshots-folder>` picks a person's own pictures for the strip under the file list and for a loading note (Settings › Look › Art), and checks that they stay after a reload, fit at three window sizes, light and dark, belong to that person only, lose the file's hidden data, and go away with Back to the app's art.

`node safe-folders.mjs <screenshots-folder>` checks that a folder with a `..` part, which could lead a save to another repo, is never used: from a vault's shared settings, typed in Settings or Task fields, or in an invite link. Each time the app says why.

`node meal-plan.mjs <screenshots-folder>` plans a week from made-up recipes in a ```meal-plan block: exact sums, amounts left as written, what's at home, a meal added, changed and removed by mouse, touch and keyboard, and the checklist written under the block, twice. Every saved note is compared as a whole, so only the block's own lines may change. It also opens a lost and an unreadable recipe, one with HTML in it, a vault that can only be read, the print copy, two plans in one note, a plan in a callout and in a locked note, and 390 and 320 px phones, light and dark. The whole job is done once with taps at 320 px and once with keys alone, and Add is pressed with a real tap where the feedback card stands.

`node recipe-suggestions.mjs <screenshots-folder>` suggests made-up recipes from the cooking dates in a ```recipe-suggestions block: the order and its reasons, recipes with no date, words to avoid, what's at home, a cook saved, corrected and removed, words to avoid set on the page, very long recipes read in slices, Not now with Undo, and the start with no folder. Every saved note is compared as a whole. It also opens wrong dates, lost and unreadable recipes, one with HTML in it, 1,000 recipes with 2,000 dates, two blocks in one note, a block in a list, a callout and a locked note, a vault that can only be read, print and the PDF. The whole job is done with taps at 390 and 320 px and with keys alone, light and dark.

`node page-banner.mjs <screenshots-folder>` gives notes in a made-up GitHub vault a banner: chosen, changed, removed and uploaded, by mouse, touch and keyboard. Only the `banner` line of the saved note may change. The name must be at least 4.5:1 on every ready-made banner, in every colour scheme, and on an all white or black picture, also a long name at 320 px. Wrong and hostile values must show no banner and fetch nothing. It also checks unsaved edits, a refused save, no connection, a read-only vault, print and the PDF.

## Calm save check

`node calm-save.mjs <screenshot directory>` uses a fictional GitHub vault with every request intercepted and answered a little late; it needs no token. It changes a chip in an inbox, two in a row, a field on a task and posts a comment, and looks at every frame: no heading moves, nothing goes back to "Looking…", the picture stays, folds and the focus are kept, and the new values show.
