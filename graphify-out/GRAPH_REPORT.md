# Graph Report - NotesApp  (2026-12-01)

## Corpus Check
- 72 files · ~161,952 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 11 file(s) not represented in the graph (top: (none) 6, .css 2, .base 2)

## Summary
- 1354 nodes · 4386 edges · 57 communities (52 shown, 5 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 90 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `e3b24944`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- GitHub
- Mirror
- run.mjs
- app.js
- editor.js
- bases.js
- toLf
- taskNotes
- inbox-overview.js
- build.mjs
- vault.js
- markdown.js
- BrowserFiles
- Browser check
- foldName
- h
- mirror.js
- LocalSource
- startNextSprint
- puppeteer-core
- hasLanguage
- version-switch.mjs
- renderPreview
- fieldProp
- inbox-overview.mjs
- local.js
- inbox-overview-bindings.mjs
- store.js
- task-history.js
- ai-time.mjs
- restore.mjs
- ref_node_assert
- package.json
- NavWidget
- csv.js
- realFile
- toast
- .has
- ref_node_crypto
- wait
- createEditor
- icons.js
- contentsUrl
- sw.test.js
- sw.js
- log
- fill
- folderOf
- export-pdf.mjs
- board-lanes.mjs
- README.md
- printNote
- ./src/local.js
- baseCache
- local-load.mjs
- sprint-charts.mjs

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
- `Working on it` --references--> `icon()`  [INFERRED]
  CLAUDE.md → src/icons.js
- `Rules` --references--> `toLf()`  [INFERRED]
  CLAUDE.md → src/vault.js
- `Version switch check` --references--> `main()`  [INFERRED]
  tests/e2e/README.md → tools/task-commits/task_commits.py
- `Working on it` --references--> `modal()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Working on it` --references--> `fillAppBlocks()`  [INFERRED]
  CLAUDE.md → src/app.js

## Import Cycles
- None detected.

## Communities (57 total, 5 thin omitted)

### Community 0 - "GitHub"
Cohesion: 0.12
Nodes (8): decodeBase64(), encodeBase64(), encodeBytes(), encodePath(), GitHub, GitHubError, newTokenUrl(), ownerOfPath()

### Community 1 - "Mirror"
Cohesion: 0.15
Nodes (9): blobSha(), idb(), dec(), enc(), hidden(), Mirror, mirrorId(), prefixOf() (+1 more)

### Community 2 - "run.mjs"
Cohesion: 0.03
Nodes (50): allSprintRows, claimedNotes, commitWrites, copyRepo, created, currentView, diff, doneTasks (+42 more)

### Community 3 - "app.js"
Cohesion: 0.03
Nodes (95): app, applyMode(), assetLoads, ATTENTION_TITLES, baseCaches, baseCell(), baseLoads, baseTable() (+87 more)

### Community 4 - "editor.js"
Cohesion: 0.03
Nodes (7): highlight, LANGUAGE_NAMES, LANGUAGES, navGuard, protectNavBox, streamLanguages, theme

### Community 5 - "bases.js"
Cohesion: 0.07
Nodes (58): loadBase(), pageText(), arithmetic(), asTime(), BaseError, baseNameOf(), BINARY, candidatePaths() (+50 more)

### Community 6 - "toLf"
Cohesion: 0.13
Nodes (32): asNewTask(), addNewTask(), captureAttachmentText(), claimTask(), commentHeader(), commentReply(), editNewTask(), fillTemplate() (+24 more)

### Community 7 - "taskNotes"
Cohesion: 0.15
Nodes (26): amount(), fillBoards(), fillSprintCharts(), draw(), load(), isSprintNote(), loadAssignments(), loadReviews() (+18 more)

### Community 8 - "inbox-overview.js"
Cohesion: 0.16
Nodes (32): loadOverviewModule(), allowed(), list(), OVERVIEW_KINDS, overviewBlock(), overviewCaptures(), overviewContents(), overviewEach() (+24 more)

### Community 9 - "build.mjs"
Cohesion: 0.17
Nodes (12): EXAMPLE_VAULTS, html, esbuild, files, out, root, walk(), zipName (+4 more)

### Community 10 - "vault.js"
Cohesion: 0.05
Nodes (83): embeddedPart(), lookWith(), addDays(), AGENT_HANDLED, AGENT_MENTION, assetConflicts(), assetList(), assetOptions() (+75 more)

### Community 11 - "markdown.js"
Cohesion: 0.06
Nodes (45): filterInserts(), INSERT_GROUPS, insertion(), INSERTS, insertSample(), githubIssueBox(), draw(), load() (+37 more)

### Community 12 - "BrowserFiles"
Cohesion: 0.22
Nodes (6): BrowserFiles, db(), fileKey(), filesAndMeta(), forgetFolder(), vaultRange()

### Community 13 - "Browser check"
Cohesion: 0.06
Nodes (29): Rules, AI work history, Answered questions check, Automatic sprint assignment, Board lanes and work limits, Browser check, Comment reply check, Complete an inbox review (+21 more)

### Community 14 - "foldName"
Cohesion: 0.17
Nodes (26): loadSuggestions(), assigneeMatches(), assignmentTasks(), blank(), byOrder(), claimedTasks(), foldName(), idNum() (+18 more)

### Community 15 - "h"
Cohesion: 0.17
Nodes (42): addRepo(), blobUrl(), client(), closeFile(), connect(), discoverVaults(), emptyState(), fileView() (+34 more)

### Community 16 - "mirror.js"
Cohesion: 0.21
Nodes (13): BINARY, eachAtMost(), HASH_AT_ONCE, keptAtOnce(), keptShas(), persist(), plan(), enc() (+5 more)

### Community 17 - "LocalSource"
Cohesion: 0.15
Nodes (4): decode(), FolderFiles, LocalError, LocalSource

### Community 18 - "startNextSprint"
Cohesion: 0.22
Nodes (17): addImage(), addSubtask(), cleanDir(), dirName(), joinRepo(), kindOf(), loadTree(), newNote() (+9 more)

### Community 19 - "puppeteer-core"
Cohesion: 0.20
Nodes (8): puppeteer-core, devDependencies, puppeteer-core, private, type, fixture(), json(), note()

### Community 20 - "hasLanguage"
Cohesion: 0.50
Nodes (4): hasLanguage(), languageFor(), languageMaker(), own()

### Community 21 - "version-switch.mjs"
Cohesion: 0.18
Nodes (8): errors, offsite, PORT, ROOT, server, tag(), tagShots(), TYPES

### Community 22 - "renderPreview"
Cohesion: 0.10
Nodes (59): addRelation(), applyPreviewEdit(), assetsBox(), assigneeList(), assignmentEdits(), attentionBox(), canWrite(), changeTask() (+51 more)

### Community 23 - "fieldProp"
Cohesion: 0.08
Nodes (46): aiMinutes(), aiTimeEstimate(), aiTimeGroups(), aiTimeLabel(), aiTimeSamples(), summary(), word(), aiEstimateField() (+38 more)

### Community 24 - "inbox-overview.mjs"
Cohesion: 0.16
Nodes (9): errors, refresh(), remoteNotes(), requests, settled(), task(), writes, ./src/github.js (+1 more)

### Community 25 - "local.js"
Cohesion: 0.09
Nodes (34): addPackedExample(), crc32(), dosTime(), emptyVault(), encode(), EXAMPLE_FILES, EXAMPLE_SETTINGS, fetchExample() (+26 more)

### Community 26 - "inbox-overview-bindings.mjs"
Cohesion: 0.11
Nodes (12): errors, fill(), paste(), remote, action(), docs(), errors, field() (+4 more)

### Community 27 - "store.js"
Cohesion: 0.31
Nodes (5): migrateInboxOverview(), migratePrefix(), store, upgradeInboxOverview(), upgradeRepo()

### Community 28 - "task-history.js"
Cohesion: 0.39
Nodes (6): HISTORY_PAGE_SIZE, historyValue(), loadTaskHistory(), noteParts(), stable(), taskHistoryChanges()

### Community 29 - "ai-time.mjs"
Cohesion: 0.20
Nodes (5): docs, errors, marker, requests, writes

### Community 30 - "restore.mjs"
Cohesion: 0.12
Nodes (6): BROWSERS, DIR, errors, offsite, tmp, ./vendor/vendor.js

### Community 31 - "ref_node_assert"
Cohesion: 0.11
Nodes (8): errors, remote, errors, offsite, errors, remote, errors, remote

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
Cohesion: 0.13
Nodes (36): Working on it, afterOutsideChange(), checkDraft(), columnName(), confirmDialog(), copyStatus(), copyText(), downloadCopy() (+28 more)

### Community 37 - ".has"
Cohesion: 0.23
Nodes (15): loadMentionable(), loadPeople(), markInboxSeen(), assigneeOptions(), keptResolved(), mentionKey(), resolveAllSeen(), seenList() (+7 more)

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

### Community 43 - "sw.test.js"
Cohesion: 0.29
Nodes (6): block, html, pages, root, shell, sw

### Community 47 - "fill"
Cohesion: 0.14
Nodes (26): addLocalVault(), sync(), baseName(), cleanName(), copyField(), ensureSidebar(), fileRow(), fill() (+18 more)

### Community 49 - "export-pdf.mjs"
Cohesion: 0.33
Nodes (3): docs, errors, requests

### Community 50 - "board-lanes.mjs"
Cohesion: 0.47
Nodes (3): fixture(), json(), task()

### Community 51 - "README.md"
Cohesion: 0.17
Nodes (10): A look inside, For companies and bigger teams, Guides, License, Quick start, What it is, 🔭 Exploring, ✅ Recently done (+2 more)

### Community 52 - "printNote"
Cohesion: 0.73
Nodes (5): clearPrintView(), createPrintView(), isolateSvgIds(), printNote(), ready()

### Community 53 - "./src/local.js"
Cohesion: 0.11
Nodes (12): errors, remote, ./src/local.js, ./src/vault.js, errors, fileText(), offsite, save() (+4 more)

### Community 54 - "baseCache"
Cohesion: 0.27
Nodes (17): baseCache(), baseNotes(), chunks(), inboxAttention(), inParallel(), keepBaseCache(), lastCommitDates(), loadInboxNotes() (+9 more)

### Community 55 - "local-load.mjs"
Cohesion: 0.33
Nodes (5): BIG, BIG_MB, errors, NOTES, offsite

### Community 56 - "sprint-charts.mjs"
Cohesion: 0.47
Nodes (3): fixture(), json(), task()

## Knowledge Gaps
- **3 isolated node(s):** `RFC-4180`, `./src/github.js`, `./vendor/vendor.js`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 415 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `toLf()` connect `toLf` to `app.js`, `toast`, `inbox-overview.js`, `vault.js`, `Browser check`, `renderPreview`, `task-history.js`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `icon()` (e.g. with `Working on it` and `fillInboxOverview()`) actually correct?**
  _`icon()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `./src/github.js`, `./vendor/vendor.js` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `GitHub` be split into smaller, more focused modules?**
  _Cohesion score 0.11561561561561562 - nodes in this community are weakly interconnected._
- **Why does `Rules` connect `Browser check` to `toLf`?**
  _High betweenness centrality (0.060) - this node is a cross-community bridge._
- **Should `Mirror` be split into smaller, more focused modules?**
  _Cohesion score 0.14801110083256244 - nodes in this community are weakly interconnected._
- **Should `run.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.027777777777777776 - nodes in this community are weakly interconnected._