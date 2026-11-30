# Graph Report - NotesApp  (2026-11-30)

## Corpus Check
- 59 files · ~152,219 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 5, .css 2, .base 2)

## Summary
- 1255 nodes · 4090 edges · 53 communities (49 shown, 4 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 83 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0a35031c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- GitHub
- Mirror
- run.mjs
- app.js
- editor.js
- bases.js
- toast
- isLocal
- inbox-overview.js
- build.mjs
- vault.js
- markdown.js
- h
- task_commits.py
- suggestTasks
- join
- canWrite
- LocalSource
- toLf
- puppeteer-core
- languageFor
- version-switch.mjs
- fieldProp
- export-pdf.mjs
- inbox-overview.mjs
- local.js
- inbox-overview-bindings.mjs
- ./src/local.js
- local.test.js
- ai-time.mjs
- restore.mjs
- local-load.mjs
- package.json
- NavWidget
- csv.js
- realFile
- toast
- vault.test.js
- ref_node_fs
- wait
- createEditor
- icons.js
- contentsUrl
- newNote
- sw.js
- log
- noteProps
- startNextSprint
- README.md
- printNote
- ref_node_assert
- baseCache

## God Nodes (most connected - your core abstractions)
1. `h()` - 93 edges
2. `renderPreview()` - 54 edges
3. `icon()` - 54 edges
4. `Mirror` - 45 edges
5. `toast()` - 43 edges
6. `start()` - 43 edges
7. `showSettings()` - 41 edges
8. `shownName()` - 40 edges
9. `toLf()` - 39 edges
10. `join()` - 37 edges

## Surprising Connections (you probably didn't know these)
- `Working on it` --references--> `modal()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Working on it` --references--> `icon()`  [INFERRED]
  CLAUDE.md → src/icons.js
- `Rules` --references--> `toLf()`  [INFERRED]
  CLAUDE.md → src/vault.js
- `Version switch check` --references--> `main()`  [INFERRED]
  tests/e2e/README.md → tools/task-commits/task_commits.py
- `Working on it` --references--> `fillAppBlocks()`  [INFERRED]
  CLAUDE.md → src/app.js

## Import Cycles
- None detected.

## Communities (53 total, 4 thin omitted)

### Community 0 - "GitHub"
Cohesion: 0.15
Nodes (7): decodeBase64(), encodeBase64(), encodeBytes(), encodePath(), GitHub, newTokenUrl(), ownerOfPath()

### Community 1 - "Mirror"
Cohesion: 0.07
Nodes (31): blobSha(), BrowserFiles, db(), fileKey(), filesAndMeta(), folderOf(), folderPermission(), forgetFolder() (+23 more)

### Community 2 - "run.mjs"
Cohesion: 0.03
Nodes (50): allSprintRows, claimedNotes, commitWrites, copyRepo, created, currentView, diff, doneTasks (+42 more)

### Community 3 - "app.js"
Cohesion: 0.04
Nodes (73): addPackedExample(), app, assetLoads, ATTENTION_TITLES, baseCaches, baseLoads, BINARY, blobUrls (+65 more)

### Community 4 - "editor.js"
Cohesion: 0.03
Nodes (7): highlight, LANGUAGE_NAMES, LANGUAGES, navGuard, protectNavBox, streamLanguages, theme

### Community 5 - "bases.js"
Cohesion: 0.07
Nodes (59): baseView(), fillBases(), loadBase(), pageText(), arithmetic(), asTime(), BaseError, baseNameOf() (+51 more)

### Community 6 - "toast"
Cohesion: 0.19
Nodes (22): addLocalVault(), sync(), cleanName(), client(), connect(), copyField(), ensureSidebar(), fill() (+14 more)

### Community 7 - "isLocal"
Cohesion: 0.18
Nodes (21): assigneeList(), checkInboxDot(), fillInboxOverview(), findOwnInbox(), inboxOf(), loadAssignments(), loadCollaborators(), loadOverviewModule() (+13 more)

### Community 8 - "inbox-overview.js"
Cohesion: 0.13
Nodes (34): allowed(), list(), OVERVIEW_KINDS, overviewBlock(), overviewCaptures(), overviewContents(), overviewEach(), overviewOptions() (+26 more)

### Community 9 - "build.mjs"
Cohesion: 0.17
Nodes (12): EXAMPLE_VAULTS, html, esbuild, files, out, root, walk(), zipName (+4 more)

### Community 10 - "vault.js"
Cohesion: 0.07
Nodes (47): lookWith(), setupImageTools(), addNewTask(), AGENT_HANDLED, AGENT_MENTION, attachmentName(), blankOut(), captureAttachment() (+39 more)

### Community 11 - "markdown.js"
Cohesion: 0.08
Nodes (35): insertEntry(), filterInserts(), INSERT_GROUPS, insertion(), INSERTS, insertSample(), APP_BLOCKS, appBlockOptions() (+27 more)

### Community 12 - "h"
Cohesion: 0.17
Nodes (36): addRelation(), assetsBox(), assignmentEdits(), claimWarning(), commitsBox(), editBoardCard(), fillLocalOnlyLinks(), fillOccupied() (+28 more)

### Community 13 - "task_commits.py"
Cohesion: 0.07
Nodes (25): Rules, AI work history, Answered questions check, Automatic sprint assignment, Browser check, Comment reply check, Complete an inbox review, Expanded settings scrolling check (+17 more)

### Community 14 - "suggestTasks"
Cohesion: 0.14
Nodes (24): fillTopTasks(), assigneeMatches(), assignmentTasks(), byOrder(), claimedTasks(), idNum(), isEpic(), isoDay() (+16 more)

### Community 15 - "join"
Cohesion: 0.17
Nodes (32): addRepo(), closeFile(), copyStatus(), discoverVaults(), editTaskFields(), emptyState(), guestSteps(), join() (+24 more)

### Community 16 - "canWrite"
Cohesion: 0.12
Nodes (35): Working on it, afterOutsideChange(), applyMode(), applyPreviewEdit(), baseCell(), baseTable(), canWrite(), cellText() (+27 more)

### Community 17 - "LocalSource"
Cohesion: 0.14
Nodes (4): GitHubError, FolderFiles, LocalError, LocalSource

### Community 18 - "toLf"
Cohesion: 0.15
Nodes (31): asNewTask(), embeddedPart(), startingText(), addComment(), commentHeader(), commentReply(), defaultNote(), fenceLanguage() (+23 more)

### Community 19 - "puppeteer-core"
Cohesion: 0.17
Nodes (7): puppeteer-core, errors, remote, devDependencies, puppeteer-core, private, type

### Community 20 - "languageFor"
Cohesion: 0.50
Nodes (4): hasLanguage(), languageFor(), languageMaker(), own()

### Community 21 - "version-switch.mjs"
Cohesion: 0.18
Nodes (8): errors, offsite, PORT, ROOT, server, tag(), tagShots(), TYPES

### Community 22 - "fieldProp"
Cohesion: 0.14
Nodes (29): aiMinutes(), aiTimeEstimate(), aiTimeGroups(), aiTimeLabel(), aiTimeSamples(), summary(), word(), aiEstimateField() (+21 more)

### Community 23 - "export-pdf.mjs"
Cohesion: 0.33
Nodes (3): docs, errors, requests

### Community 24 - "inbox-overview.mjs"
Cohesion: 0.18
Nodes (8): errors, refresh(), remoteNotes(), requests, settled(), task(), writes, ./src/github.js

### Community 25 - "local.js"
Cohesion: 0.11
Nodes (26): crc32(), decode(), done(), dosTime(), EXAMPLE_FILES, EXAMPLE_SETTINGS, fetchExample(), fromBase64() (+18 more)

### Community 26 - "inbox-overview-bindings.mjs"
Cohesion: 0.10
Nodes (13): errors, fill(), paste(), remote, action(), docs(), errors, field() (+5 more)

### Community 27 - "./src/local.js"
Cohesion: 0.29
Nodes (5): errors, fileText(), offsite, save(), until()

### Community 28 - "local.test.js"
Cohesion: 0.24
Nodes (8): emptyVault(), encode(), standInSha(), withLocal(), enc(), memoryFiles(), source(), vault

### Community 29 - "ai-time.mjs"
Cohesion: 0.14
Nodes (8): docs, errors, marker, requests, writes, fixture(), json(), task()

### Community 30 - "restore.mjs"
Cohesion: 0.12
Nodes (6): BROWSERS, DIR, errors, offsite, tmp, ./vendor/vendor.js

### Community 31 - "local-load.mjs"
Cohesion: 0.33
Nodes (5): BIG, BIG_MB, errors, NOTES, offsite

### Community 32 - "package.json"
Cohesion: 0.25
Nodes (7): description, license, name, private, scripts, test, type

### Community 33 - "NavWidget"
Cohesion: 0.29
Nodes (4): navDecorations(), navField, navRange(), NavWidget

### Community 34 - "csv.js"
Cohesion: 0.52
Nodes (5): RFC-4180, detectDelimiter(), parseCsv(), serializeCsv(), roundTrip()

### Community 35 - "realFile"
Cohesion: 0.29
Nodes (7): encPath(), folderNotes(), ghGet(), gql(), json(), realFile(), realNotes()

### Community 36 - "toast"
Cohesion: 0.15
Nodes (35): addImage(), addSubtask(), changeTask(), checkDraft(), claimSuggested(), clearWaitingDate(), columnName(), confirmDialog() (+27 more)

### Community 37 - "vault.test.js"
Cohesion: 0.07
Nodes (36): addDays(), assetConflicts(), assetList(), assetOptions(), assetsOverlap(), blockContents(), captureAttachmentText(), claimTask() (+28 more)

### Community 38 - "ref_node_fs"
Cohesion: 0.17
Nodes (4): errors, remote, skills, vault

### Community 39 - "wait"
Cohesion: 0.33
Nodes (6): answerLeave(), datesShown(), diagramsDrawn(), pickTab(), until(), wait()

### Community 40 - "createEditor"
Cohesion: 0.33
Nodes (6): baseExtensions(), createCommentEditor(), createEditor(), createMergeView(), linkMarks(), mentionPicker()

### Community 42 - "contentsUrl"
Cohesion: 0.40
Nodes (5): contentsUrl(), formPut, relPut, subPut, unrelPut

### Community 43 - "newNote"
Cohesion: 0.27
Nodes (14): baseName(), blobUrl(), fileRow(), fileView(), fillImages(), iconFor(), kindOf(), markActive() (+6 more)

### Community 47 - "noteProps"
Cohesion: 0.20
Nodes (17): attentionBox(), fillAttention(), markInboxSeen(), resolveInboxSeen(), noteProps(), assigneeOptions(), keptResolved(), LinkIndex (+9 more)

### Community 50 - "startNextSprint"
Cohesion: 0.24
Nodes (17): amount(), downloadCopy(), fillBoards(), isSprintNote(), loadTaskSetup(), otherSprintBox(), shortDay(), sprintBox() (+9 more)

### Community 51 - "README.md"
Cohesion: 0.17
Nodes (10): A look inside, For companies and bigger teams, Guides, License, Quick start, What it is, 🔭 Exploring, ✅ Recently done (+2 more)

### Community 52 - "printNote"
Cohesion: 0.73
Nodes (5): clearPrintView(), createPrintView(), isolateSvgIds(), printNote(), ready()

### Community 53 - "ref_node_assert"
Cohesion: 0.11
Nodes (11): errors, remote, errors, remote, errors, offsite, ./src/local.js, ./src/vault.js (+3 more)

### Community 54 - "baseCache"
Cohesion: 0.18
Nodes (24): baseCache(), baseNotes(), chunks(), fillMentions(), inboxAttention(), inParallel(), keepBaseCache(), lastCommitDates() (+16 more)

## Knowledge Gaps
- **3 isolated node(s):** `RFC-4180`, `./src/github.js`, `./vendor/vendor.js`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 386 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `toLf()` connect `toLf` to `app.js`, `toast`, `vault.test.js`, `inbox-overview.js`, `vault.js`, `h`, `task_commits.py`?**
  _High betweenness centrality (0.055) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `icon()` (e.g. with `Working on it` and `fillInboxOverview()`) actually correct?**
  _`icon()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `./src/github.js`, `./vendor/vendor.js` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Mirror` be split into smaller, more focused modules?**
  _Cohesion score 0.07429718875502007 - nodes in this community are weakly interconnected._
- **Why does `Rules` connect `task_commits.py` to `toLf`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._
- **Should `run.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.027777777777777776 - nodes in this community are weakly interconnected._
- **Should `app.js` be split into smaller, more focused modules?**
  _Cohesion score 0.03754385964912281 - nodes in this community are weakly interconnected._