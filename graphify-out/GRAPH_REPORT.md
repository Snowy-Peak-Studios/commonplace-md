# Graph Report - NotesApp  (2026-12-01)

## Corpus Check
- 71 files · ~161,450 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 5, .css 2, .base 2)

## Summary
- 1347 nodes · 4377 edges · 58 communities (53 shown, 5 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 90 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `449f4bc8`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- GitHub
- Mirror
- run.mjs
- app.js
- editor.js
- bases.js
- start
- startNextSprint
- inbox-overview.js
- build.mjs
- vault.js
- markdown.js
- canWrite
- task_commits.py
- foldName
- h
- ref_node_test
- LocalSource
- isImagePath
- puppeteer-core
- languageFor
- version-switch.mjs
- setTaskField
- fieldProp
- inbox-overview.mjs
- local.js
- inbox-overview-bindings.mjs
- inserts.test.js
- local.test.js
- ai-time.mjs
- restore.mjs
- ref_node_assert
- package.json
- NavWidget
- csv.js
- realFile
- start
- vault.test.js
- ref_node_crypto
- wait
- createEditor
- icons.js
- contentsUrl
- isDoneStatus
- sw.js
- log
- openOverviewSetup
- issues.test.js
- taskHistoryBox
- board-lanes.mjs
- README.md
- printNote
- ref_node_assert
- baseCache
- newtasks.mjs
- sprint-charts.mjs
- task-history.mjs

## God Nodes (most connected - your core abstractions)
1. `h()` - 97 edges
2. `renderPreview()` - 59 edges
3. `icon()` - 54 edges
4. `Mirror` - 45 edges
5. `toast()` - 44 edges
6. `start()` - 43 edges
7. `showSettings()` - 41 edges
8. `toLf()` - 41 edges
9. `shownName()` - 40 edges
10. `fill()` - 38 edges

## Surprising Connections (you probably didn't know these)
- `Working on it` --references--> `fillAppBlocks()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Rules` --references--> `toLf()`  [INFERRED]
  CLAUDE.md → src/vault.js
- `Version switch check` --references--> `main()`  [INFERRED]
  tests/e2e/README.md → tools/task-commits/task_commits.py
- `Working on it` --references--> `modal()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Working on it` --references--> `icon()`  [INFERRED]
  CLAUDE.md → src/icons.js

## Import Cycles
- None detected.

## Communities (58 total, 5 thin omitted)

### Community 0 - "GitHub"
Cohesion: 0.13
Nodes (6): decodeBase64(), encodeBase64(), encodeBytes(), encodePath(), GitHub, ownerOfPath()

### Community 1 - "Mirror"
Cohesion: 0.07
Nodes (31): blobSha(), BrowserFiles, db(), fileKey(), filesAndMeta(), folderOf(), folderPermission(), forgetFolder() (+23 more)

### Community 2 - "run.mjs"
Cohesion: 0.03
Nodes (51): allSprintRows, claimedNotes, commitWrites, copied(), copyRepo, created, currentView, diff (+43 more)

### Community 3 - "app.js"
Cohesion: 0.04
Nodes (67): app, assetLoads, ATTENTION_TITLES, baseCaches, baseCell(), baseLoads, baseTable(), baseView() (+59 more)

### Community 4 - "editor.js"
Cohesion: 0.03
Nodes (7): highlight, LANGUAGE_NAMES, LANGUAGES, navGuard, protectNavBox, streamLanguages, theme

### Community 5 - "bases.js"
Cohesion: 0.08
Nodes (55): loadBase(), arithmetic(), asTime(), BaseError, baseNameOf(), BINARY, candidatePaths(), compareValues() (+47 more)

### Community 6 - "start"
Cohesion: 0.16
Nodes (24): addPackedExample(), client(), closeSideOnPhone(), connect(), debounce(), discoverVaults(), fitWide(), goBack() (+16 more)

### Community 7 - "startNextSprint"
Cohesion: 0.16
Nodes (24): amount(), fillBoards(), fillSprintCharts(), load(), isSprintNote(), update(), otherSprintBox(), shortDay() (+16 more)

### Community 8 - "inbox-overview.js"
Cohesion: 0.07
Nodes (65): asNewTask(), embeddedPart(), allowed(), list(), OVERVIEW_KINDS, overviewBlock(), overviewCaptures(), overviewContents() (+57 more)

### Community 9 - "build.mjs"
Cohesion: 0.17
Nodes (12): EXAMPLE_VAULTS, html, esbuild, files, out, root, walk(), zipName (+4 more)

### Community 10 - "vault.js"
Cohesion: 0.06
Nodes (49): addDays(), AGENT_HANDLED, AGENT_MENTION, assetConflicts(), assetsOverlap(), ASSIGNMENT_ID, blankOut(), cleanFolder() (+41 more)

### Community 11 - "markdown.js"
Cohesion: 0.11
Nodes (24): ATTENTION_SHOWS, CALLOUT_ICONS, calloutRule(), createMarkdown(), DEFAULT_ATTENTION, headingRule(), mentionRule(), reviewMarkdown() (+16 more)

### Community 12 - "canWrite"
Cohesion: 0.18
Nodes (20): afterOutsideChange(), applyMode(), applyPreviewEdit(), canWrite(), columnName(), fillComments(), isWide(), onTextChanged() (+12 more)

### Community 13 - "task_commits.py"
Cohesion: 0.06
Nodes (29): Rules, AI work history, Answered questions check, Automatic sprint assignment, Board lanes and work limits, Browser check, Comment reply check, Complete an inbox review (+21 more)

### Community 14 - "foldName"
Cohesion: 0.16
Nodes (28): fillTopTasks(), loadSuggestions(), assigneeMatches(), assignmentTasks(), blank(), byOrder(), claimedTasks(), foldName() (+20 more)

### Community 15 - "h"
Cohesion: 0.13
Nodes (46): Working on it, addLocalVault(), sync(), addRepo(), blobUrl(), checkDraft(), cleanName(), closeFile() (+38 more)

### Community 16 - "ref_node_test"
Cohesion: 0.25
Nodes (7): appBlockOptions(), attentionOptions(), renderNote(), env, idx, md, render()

### Community 17 - "LocalSource"
Cohesion: 0.13
Nodes (5): GitHubError, decode(), FolderFiles, LocalError, LocalSource

### Community 18 - "isImagePath"
Cohesion: 0.29
Nodes (10): setupImageTools(), captureAttachment(), extensionOf(), imageAttachment(), isImagePath(), isMediaFile(), isMediaPath(), mediaAttachment() (+2 more)

### Community 19 - "puppeteer-core"
Cohesion: 0.11
Nodes (13): puppeteer-core, docs, errors, requests, BIG, BIG_MB, errors, NOTES (+5 more)

### Community 20 - "languageFor"
Cohesion: 0.50
Nodes (4): hasLanguage(), languageFor(), languageMaker(), own()

### Community 21 - "version-switch.mjs"
Cohesion: 0.18
Nodes (8): errors, offsite, PORT, ROOT, server, tag(), tagShots(), TYPES

### Community 22 - "setTaskField"
Cohesion: 0.11
Nodes (53): addRelation(), addSubtask(), assetsBox(), assignmentEdits(), attentionBox(), claimWarning(), cleanDir(), commitsBox() (+45 more)

### Community 23 - "fieldProp"
Cohesion: 0.11
Nodes (32): parentList(), boardOptions(), burndownDays(), burndownSeries(), dayAt(), dayNumber(), loadSprintChart(), scale() (+24 more)

### Community 24 - "inbox-overview.mjs"
Cohesion: 0.16
Nodes (9): errors, refresh(), remoteNotes(), requests, settled(), task(), writes, ./src/github.js (+1 more)

### Community 25 - "local.js"
Cohesion: 0.11
Nodes (25): crc32(), done(), dosTime(), emptyVault(), encode(), EXAMPLE_FILES, EXAMPLE_SETTINGS, inflateRaw() (+17 more)

### Community 26 - "inbox-overview-bindings.mjs"
Cohesion: 0.11
Nodes (12): errors, fill(), paste(), remote, action(), docs(), errors, field() (+4 more)

### Community 27 - "inserts.test.js"
Cohesion: 0.26
Nodes (9): filterInserts(), INSERT_GROUPS, insertion(), INSERTS, insertSample(), APP_BLOCKS, NOTE_SECTIONS, PAGE_LIST_BLOCKS (+1 more)

### Community 28 - "local.test.js"
Cohesion: 0.20
Nodes (11): fetchExample(), fromBase64(), restoredSettings(), withLocal(), attachmentName(), markerDir(), parseMarker(), enc() (+3 more)

### Community 29 - "ai-time.mjs"
Cohesion: 0.20
Nodes (5): docs, errors, marker, requests, writes

### Community 30 - "restore.mjs"
Cohesion: 0.12
Nodes (6): BROWSERS, DIR, errors, offsite, tmp, ./vendor/vendor.js

### Community 31 - "ref_node_assert"
Cohesion: 0.12
Nodes (8): errors, remote, errors, offsite, errors, remote, skills, vault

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

### Community 36 - "start"
Cohesion: 0.14
Nodes (41): addImage(), changeTask(), checkInboxDot(), claimSuggested(), clearWaitingDate(), confirmDialog(), copyStatus(), downloadCopy() (+33 more)

### Community 37 - "vault.test.js"
Cohesion: 0.08
Nodes (39): lookWith(), markInboxSeen(), addNewTask(), assetList(), assetOptions(), assigneeOptions(), blockContents(), captureAttachmentText() (+31 more)

### Community 38 - "ref_node_crypto"
Cohesion: 0.24
Nodes (5): fixture(), json(), fixture(), json(), task()

### Community 39 - "wait"
Cohesion: 0.33
Nodes (6): answerLeave(), datesShown(), diagramsDrawn(), pickTab(), until(), wait()

### Community 40 - "createEditor"
Cohesion: 0.33
Nodes (6): baseExtensions(), createCommentEditor(), createEditor(), createMergeView(), linkMarks(), mentionPicker()

### Community 42 - "contentsUrl"
Cohesion: 0.40
Nodes (5): contentsUrl(), formPut, relPut, subPut, unrelPut

### Community 43 - "isDoneStatus"
Cohesion: 0.24
Nodes (14): aiMinutes(), aiTimeEstimate(), aiTimeGroups(), aiTimeLabel(), aiTimeSamples(), summary(), word(), aiEstimateField() (+6 more)

### Community 47 - "openOverviewSetup"
Cohesion: 0.19
Nodes (19): baseName(), ensureSidebar(), fileRow(), fillInboxOverview(), findOwnInbox(), iconFor(), kindOf(), loadOverviewModule() (+11 more)

### Community 48 - "issues.test.js"
Cohesion: 0.47
Nodes (7): githubIssueBox(), draw(), load(), issueBlockReference(), issueMetadata(), issueReference(), readIssueMetadata()

### Community 49 - "taskHistoryBox"
Cohesion: 0.32
Nodes (8): assigneeList(), draw(), loadCollaborators(), sprintChartGraphic(), taskHistoryBox(), draw(), load(), refresh()

### Community 50 - "board-lanes.mjs"
Cohesion: 0.47
Nodes (3): fixture(), json(), task()

### Community 51 - "README.md"
Cohesion: 0.17
Nodes (10): A look inside, For companies and bigger teams, Guides, License, Quick start, What it is, 🔭 Exploring, ✅ Recently done (+2 more)

### Community 52 - "printNote"
Cohesion: 0.73
Nodes (5): clearPrintView(), createPrintView(), isolateSvgIds(), printNote(), ready()

### Community 53 - "ref_node_assert"
Cohesion: 0.11
Nodes (12): errors, remote, ./src/local.js, ./src/vault.js, errors, fileText(), offsite, save() (+4 more)

### Community 54 - "baseCache"
Cohesion: 0.25
Nodes (18): baseCache(), baseNotes(), inboxAttention(), keepBaseCache(), loadInboxNotes(), loadMentionable(), loadPeople(), loadQuestions() (+10 more)

### Community 56 - "sprint-charts.mjs"
Cohesion: 0.47
Nodes (3): fixture(), json(), task()

### Community 57 - "task-history.mjs"
Cohesion: 0.47
Nodes (3): fixture(), json(), note()

## Knowledge Gaps
- **3 isolated node(s):** `RFC-4180`, `./src/github.js`, `./vendor/vendor.js`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 409 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `toLf()` connect `inbox-overview.js` to `app.js`, `start`, `vault.test.js`, `startNextSprint`, `vault.js`, `markdown.js`, `task_commits.py`, `setTaskField`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `icon()` (e.g. with `Working on it` and `fillInboxOverview()`) actually correct?**
  _`icon()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `./src/github.js`, `./vendor/vendor.js` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `GitHub` be split into smaller, more focused modules?**
  _Cohesion score 0.12878787878787878 - nodes in this community are weakly interconnected._
- **Why does `Rules` connect `task_commits.py` to `inbox-overview.js`?**
  _High betweenness centrality (0.060) - this node is a cross-community bridge._
- **Should `Mirror` be split into smaller, more focused modules?**
  _Cohesion score 0.07338935574229692 - nodes in this community are weakly interconnected._
- **Should `run.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.0273972602739726 - nodes in this community are weakly interconnected._