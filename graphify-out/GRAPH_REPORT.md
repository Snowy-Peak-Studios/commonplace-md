# Graph Report - NotesApp  (2026-12-01)

## Corpus Check
- 65 files · ~158,385 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 5, .css 2, .base 2)

## Summary
- 1315 nodes · 4286 edges · 55 communities (51 shown, 4 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 90 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a89a8323`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- GitHub
- Mirror
- run.mjs
- app.js
- editor.js
- bases.js
- showSettings
- renderPreview
- inbox-overview.js
- build.mjs
- vault.js
- markdown.js
- h
- task_commits.py
- .resolve
- icon
- renderPreview
- LocalSource
- toLf
- puppeteer-core
- languageFor
- version-switch.mjs
- setTaskField
- fieldProp
- inbox-overview.mjs
- local.js
- inbox-overview-bindings.mjs
- BrowserFiles
- local.test.js
- ai-time.mjs
- restore.mjs
- ref_node_assert
- package.json
- NavWidget
- csv.js
- realFile
- toast
- vault.test.js
- sprint-charts.mjs
- wait
- createEditor
- icons.js
- contentsUrl
- ai-time.js
- sw.js
- log
- asNewTask
- isImagePath
- GitHubError
- task-history.mjs
- README.md
- printNote
- ref_node_assert
- attentionBox

## God Nodes (most connected - your core abstractions)
1. `h()` - 97 edges
2. `renderPreview()` - 56 edges
3. `icon()` - 54 edges
4. `Mirror` - 45 edges
5. `toast()` - 43 edges
6. `start()` - 43 edges
7. `showSettings()` - 41 edges
8. `toLf()` - 41 edges
9. `shownName()` - 40 edges
10. `fill()` - 38 edges

## Surprising Connections (you probably didn't know these)
- `Working on it` --references--> `modal()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Rules` --references--> `toLf()`  [INFERRED]
  CLAUDE.md → src/vault.js
- `Version switch check` --references--> `main()`  [INFERRED]
  tests/e2e/README.md → tools/task-commits/task_commits.py
- `Working on it` --references--> `fillAppBlocks()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Working on it` --references--> `icon()`  [INFERRED]
  CLAUDE.md → src/icons.js

## Import Cycles
- None detected.

## Communities (55 total, 4 thin omitted)

### Community 0 - "GitHub"
Cohesion: 0.12
Nodes (8): tokenSteps(), decodeBase64(), encodeBase64(), encodeBytes(), encodePath(), GitHub, newTokenUrl(), ownerOfPath()

### Community 1 - "Mirror"
Cohesion: 0.09
Nodes (25): blobSha(), folderOf(), forgetFolder(), idb(), keepFolder(), BINARY, dec(), eachAtMost() (+17 more)

### Community 2 - "run.mjs"
Cohesion: 0.03
Nodes (51): sprintChoices(), allSprintRows, claimedNotes, commitWrites, copyRepo, created, currentView, diff (+43 more)

### Community 3 - "app.js"
Cohesion: 0.05
Nodes (62): app, assetLoads, ATTENTION_TITLES, baseCaches, baseCell(), baseLoads, baseTable(), BINARY (+54 more)

### Community 4 - "editor.js"
Cohesion: 0.03
Nodes (7): highlight, LANGUAGE_NAMES, LANGUAGES, navGuard, protectNavBox, streamLanguages, theme

### Community 5 - "bases.js"
Cohesion: 0.07
Nodes (59): baseView(), fillBases(), loadBase(), pageText(), arithmetic(), asTime(), BaseError, baseNameOf() (+51 more)

### Community 6 - "showSettings"
Cohesion: 0.12
Nodes (29): addLocalVault(), sync(), addPackedExample(), cleanDir(), cleanName(), client(), confirmDialog(), connect() (+21 more)

### Community 7 - "renderPreview"
Cohesion: 0.13
Nodes (34): assetsBox(), assigneeList(), claimWarning(), commitsBox(), fill(), fillAiTime(), fillEmbeds(), fillLocalOnlyLinks() (+26 more)

### Community 8 - "inbox-overview.js"
Cohesion: 0.12
Nodes (37): loadOverviewModule(), allowed(), list(), OVERVIEW_KINDS, overviewBlock(), overviewCaptures(), overviewContents(), overviewEach() (+29 more)

### Community 9 - "build.mjs"
Cohesion: 0.17
Nodes (12): EXAMPLE_VAULTS, html, esbuild, files, out, root, walk(), zipName (+4 more)

### Community 10 - "vault.js"
Cohesion: 0.06
Nodes (51): wikilinkRule(), addDays(), AGENT_HANDLED, AGENT_MENTION, ASSIGNMENT_ID, blankOut(), cleanFolder(), cleanValues() (+43 more)

### Community 11 - "markdown.js"
Cohesion: 0.06
Nodes (42): insertEntry(), filterInserts(), INSERT_GROUPS, insertion(), INSERTS, insertSample(), APP_BLOCKS, appBlockOptions() (+34 more)

### Community 12 - "h"
Cohesion: 0.20
Nodes (24): baseName(), blobUrl(), checkDraft(), fileRow(), fileView(), fillImages(), fillInboxOverview(), h() (+16 more)

### Community 13 - "task_commits.py"
Cohesion: 0.07
Nodes (27): Rules, AI work history, Answered questions check, Automatic sprint assignment, Browser check, Comment reply check, Complete an inbox review, Expanded settings scrolling check (+19 more)

### Community 14 - ".resolve"
Cohesion: 0.18
Nodes (19): loadSuggestions(), blank(), blockedTasks(), byOrder(), isEpic(), isTaskPath(), listProp(), occupies() (+11 more)

### Community 15 - "icon"
Cohesion: 0.19
Nodes (27): Working on it, addRepo(), closeFile(), discoverVaults(), editTaskFields(), emptyState(), fillAppBlocks(), guestSteps() (+19 more)

### Community 16 - "renderPreview"
Cohesion: 0.15
Nodes (23): afterOutsideChange(), applyMode(), applyPreviewEdit(), canWrite(), columnName(), fillComments(), isWide(), noteAddForm() (+15 more)

### Community 17 - "LocalSource"
Cohesion: 0.20
Nodes (5): decode(), emptyVault(), encode(), LocalSource, standInSha()

### Community 18 - "toLf"
Cohesion: 0.13
Nodes (31): embeddedPart(), norm(), HISTORY_PAGE_SIZE, historyValue(), loadTaskHistory(), noteParts(), stable(), taskHistoryChanges() (+23 more)

### Community 19 - "puppeteer-core"
Cohesion: 0.11
Nodes (10): puppeteer-core, docs, errors, requests, errors, remote, devDependencies, puppeteer-core (+2 more)

### Community 20 - "languageFor"
Cohesion: 0.50
Nodes (4): hasLanguage(), languageFor(), languageMaker(), own()

### Community 21 - "version-switch.mjs"
Cohesion: 0.18
Nodes (8): errors, offsite, PORT, ROOT, server, tag(), tagShots(), TYPES

### Community 22 - "setTaskField"
Cohesion: 0.13
Nodes (41): addRelation(), aiEstimateField(), amount(), assignmentEdits(), changeTask(), claimSuggested(), clearWaitingDate(), editBoardCard() (+33 more)

### Community 23 - "fieldProp"
Cohesion: 0.15
Nodes (22): burndownDays(), burndownSeries(), chartToday(), dayAt(), dayNumber(), loadSprintChart(), scale(), sprintChartOptions() (+14 more)

### Community 24 - "inbox-overview.mjs"
Cohesion: 0.16
Nodes (9): errors, refresh(), remoteNotes(), requests, settled(), task(), writes, ./src/github.js (+1 more)

### Community 25 - "local.js"
Cohesion: 0.11
Nodes (27): crc32(), done(), dosTime(), EXAMPLE_FILES, EXAMPLE_SETTINGS, fetchExample(), fromBase64(), inflateRaw() (+19 more)

### Community 26 - "inbox-overview-bindings.mjs"
Cohesion: 0.11
Nodes (12): errors, fill(), paste(), remote, action(), docs(), errors, field() (+4 more)

### Community 27 - "BrowserFiles"
Cohesion: 0.28
Nodes (4): BrowserFiles, fileKey(), filesAndMeta(), vaultRange()

### Community 28 - "local.test.js"
Cohesion: 0.47
Nodes (5): folderPermission(), enc(), memoryFiles(), source(), vault

### Community 29 - "ai-time.mjs"
Cohesion: 0.20
Nodes (5): docs, errors, marker, requests, writes

### Community 30 - "restore.mjs"
Cohesion: 0.12
Nodes (6): BROWSERS, DIR, errors, offsite, tmp, ./vendor/vendor.js

### Community 31 - "ref_node_assert"
Cohesion: 0.11
Nodes (11): errors, remote, BIG, BIG_MB, errors, NOTES, offsite, errors (+3 more)

### Community 32 - "package.json"
Cohesion: 0.25
Nodes (7): description, license, name, private, scripts, test, type

### Community 33 - "NavWidget"
Cohesion: 0.25
Nodes (5): navDecorations(), navField, navRange(), NavWidget, findNavBlock()

### Community 34 - "csv.js"
Cohesion: 0.52
Nodes (5): RFC-4180, detectDelimiter(), parseCsv(), serializeCsv(), roundTrip()

### Community 35 - "realFile"
Cohesion: 0.29
Nodes (7): encPath(), folderNotes(), ghGet(), gql(), json(), realFile(), realNotes()

### Community 36 - "toast"
Cohesion: 0.16
Nodes (35): addImage(), addSubtask(), copyStatus(), dirName(), downloadCopy(), draftKey(), fileAddresses(), fillNewTasks() (+27 more)

### Community 37 - "vault.test.js"
Cohesion: 0.08
Nodes (38): lookWith(), markInboxSeen(), addNewTask(), assetList(), assetOptions(), assetsOverlap(), assigneeOptions(), blockContents() (+30 more)

### Community 38 - "sprint-charts.mjs"
Cohesion: 0.23
Nodes (6): fixture(), json(), task(), fixture(), json(), task()

### Community 39 - "wait"
Cohesion: 0.33
Nodes (6): answerLeave(), datesShown(), diagramsDrawn(), pickTab(), until(), wait()

### Community 40 - "createEditor"
Cohesion: 0.33
Nodes (6): baseExtensions(), createCommentEditor(), createEditor(), createMergeView(), linkMarks(), mentionPicker()

### Community 42 - "contentsUrl"
Cohesion: 0.40
Nodes (5): contentsUrl(), formPut, relPut, subPut, unrelPut

### Community 43 - "ai-time.js"
Cohesion: 0.23
Nodes (18): aiMinutes(), aiTimeEstimate(), aiTimeGroups(), aiTimeLabel(), aiTimeSamples(), summary(), word(), assigneeMatches() (+10 more)

### Community 47 - "asNewTask"
Cohesion: 0.29
Nodes (11): asNewTask(), isSprintNote(), loadTaskSetup(), sprintField(), startingText(), suggestSprints(), withWorkSprint(), defaultNote() (+3 more)

### Community 48 - "isImagePath"
Cohesion: 0.26
Nodes (12): kindOf(), setupImageTools(), attachmentName(), captureAttachment(), extensionOf(), imageAttachment(), isImagePath(), isMediaFile() (+4 more)

### Community 49 - "GitHubError"
Cohesion: 0.19
Nodes (4): GitHubError, db(), FolderFiles, LocalError

### Community 50 - "task-history.mjs"
Cohesion: 0.47
Nodes (3): fixture(), json(), note()

### Community 51 - "README.md"
Cohesion: 0.17
Nodes (10): A look inside, For companies and bigger teams, Guides, License, Quick start, What it is, 🔭 Exploring, ✅ Recently done (+2 more)

### Community 52 - "printNote"
Cohesion: 0.73
Nodes (5): clearPrintView(), createPrintView(), isolateSvgIds(), printNote(), ready()

### Community 53 - "ref_node_assert"
Cohesion: 0.11
Nodes (12): errors, remote, ./src/local.js, ./src/vault.js, errors, fileText(), offsite, save() (+4 more)

### Community 54 - "attentionBox"
Cohesion: 0.13
Nodes (33): attentionBox(), baseCache(), baseNotes(), checkInboxDot(), chunks(), fillAttention(), findOwnInbox(), inboxAttention() (+25 more)

## Knowledge Gaps
- **3 isolated node(s):** `RFC-4180`, `./src/github.js`, `./vendor/vendor.js`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 399 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `toLf()` connect `toLf` to `app.js`, `toast`, `vault.test.js`, `inbox-overview.js`, `vault.js`, `markdown.js`, `task_commits.py`, `asNewTask`, `setTaskField`?**
  _High betweenness centrality (0.092) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `icon()` (e.g. with `Working on it` and `fillInboxOverview()`) actually correct?**
  _`icon()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `./src/github.js`, `./vendor/vendor.js` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `GitHub` be split into smaller, more focused modules?**
  _Cohesion score 0.12299465240641712 - nodes in this community are weakly interconnected._
- **Why does `Rules` connect `task_commits.py` to `toLf`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._
- **Should `Mirror` be split into smaller, more focused modules?**
  _Cohesion score 0.09215291750503019 - nodes in this community are weakly interconnected._
- **Should `run.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.0273972602739726 - nodes in this community are weakly interconnected._