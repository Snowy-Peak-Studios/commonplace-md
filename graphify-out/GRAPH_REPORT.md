# Graph Report - NotesApp  (2026-12-01)

## Corpus Check
- 67 files · ~159,930 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 5, .css 2, .base 2)

## Summary
- 1330 nodes · 4332 edges · 57 communities (52 shown, 5 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 89 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `aa39c7bd`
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
- h
- inbox-overview.js
- build.mjs
- vault.js
- markdown.js
- task-history.test.js
- task_commits.py
- foldName
- icon
- ref_node_test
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
- task-history.mjs
- wait
- createEditor
- icons.js
- contentsUrl
- fieldProp
- sw.js
- log
- startNextSprint
- store.js
- GitHubError
- board-lanes.mjs
- README.md
- printNote
- ref_node_assert
- baseCache
- local-load.mjs
- sprint-charts.mjs

## God Nodes (most connected - your core abstractions)
1. `h()` - 97 edges
2. `renderPreview()` - 56 edges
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
Nodes (8): tokenSteps(), decodeBase64(), encodeBase64(), encodeBytes(), encodePath(), GitHub, newTokenUrl(), ownerOfPath()

### Community 1 - "Mirror"
Cohesion: 0.07
Nodes (31): blobSha(), BrowserFiles, db(), fileKey(), filesAndMeta(), folderOf(), folderPermission(), forgetFolder() (+23 more)

### Community 2 - "run.mjs"
Cohesion: 0.03
Nodes (51): allSprintRows, claimedNotes, commitWrites, copied(), copyRepo, created, currentView, diff (+43 more)

### Community 3 - "app.js"
Cohesion: 0.04
Nodes (62): app, assetLoads, ATTENTION_TITLES, baseCaches, baseLoads, BINARY, blobUrls, checkForNewer() (+54 more)

### Community 4 - "editor.js"
Cohesion: 0.03
Nodes (7): highlight, LANGUAGE_NAMES, LANGUAGES, navGuard, protectNavBox, streamLanguages, theme

### Community 5 - "bases.js"
Cohesion: 0.07
Nodes (57): loadBase(), pageText(), arithmetic(), asTime(), BaseError, baseNameOf(), BINARY, candidatePaths() (+49 more)

### Community 6 - "showSettings"
Cohesion: 0.12
Nodes (30): client(), connect(), copyField(), editTaskFields(), ensureSidebar(), insertEntry(), inviteLink(), loadOverviewModule() (+22 more)

### Community 7 - "h"
Cohesion: 0.09
Nodes (62): applyMode(), applyPreviewEdit(), assigneeList(), baseCell(), baseTable(), baseView(), canWrite(), cellText() (+54 more)

### Community 8 - "inbox-overview.js"
Cohesion: 0.16
Nodes (32): allowed(), list(), OVERVIEW_KINDS, overviewBlock(), overviewCaptures(), overviewContents(), overviewEach(), overviewOptions() (+24 more)

### Community 9 - "build.mjs"
Cohesion: 0.17
Nodes (12): EXAMPLE_VAULTS, html, esbuild, files, out, root, walk(), zipName (+4 more)

### Community 10 - "vault.js"
Cohesion: 0.07
Nodes (47): kindOf(), setupImageTools(), addDays(), AGENT_HANDLED, AGENT_MENTION, assetConflicts(), assetsOverlap(), attachmentName() (+39 more)

### Community 11 - "markdown.js"
Cohesion: 0.11
Nodes (25): appBlockOptions(), ATTENTION_SHOWS, attentionOptions(), CALLOUT_ICONS, calloutRule(), createMarkdown(), DEFAULT_ATTENTION, headingRule() (+17 more)

### Community 12 - "task-history.test.js"
Cohesion: 0.24
Nodes (7): HISTORY_PAGE_SIZE, historyValue(), loadTaskHistory(), noteParts(), stable(), taskHistoryChanges(), github

### Community 13 - "task_commits.py"
Cohesion: 0.06
Nodes (28): Rules, AI work history, Answered questions check, Automatic sprint assignment, Board lanes and work limits, Browser check, Comment reply check, Complete an inbox review (+20 more)

### Community 14 - "foldName"
Cohesion: 0.21
Nodes (22): loadQuestions(), loadSuggestions(), assigneeMatches(), assignmentTasks(), byOrder(), claimedTasks(), foldName(), idNum() (+14 more)

### Community 15 - "icon"
Cohesion: 0.12
Nodes (41): addRepo(), baseName(), blobUrl(), closeFile(), discoverVaults(), emptyState(), fileRow(), fileView() (+33 more)

### Community 16 - "ref_node_test"
Cohesion: 0.15
Nodes (8): boardOptions(), columns(), notes, options, resolve(), setup, skills, vault

### Community 18 - "toLf"
Cohesion: 0.09
Nodes (41): embeddedPart(), linkMarks(), addNewTask(), blankOut(), captureAttachmentText(), claimTask(), commentHeader(), commentReply() (+33 more)

### Community 19 - "puppeteer-core"
Cohesion: 0.17
Nodes (8): puppeteer-core, docs, errors, requests, devDependencies, puppeteer-core, private, type

### Community 20 - "languageFor"
Cohesion: 0.50
Nodes (4): hasLanguage(), languageFor(), languageMaker(), own()

### Community 21 - "version-switch.mjs"
Cohesion: 0.18
Nodes (8): errors, offsite, PORT, ROOT, server, tag(), tagShots(), TYPES

### Community 22 - "setTaskField"
Cohesion: 0.12
Nodes (43): addRelation(), asNewTask(), assetsBox(), assignmentEdits(), attentionBox(), changeTask(), claimSuggested(), claimWarning() (+35 more)

### Community 23 - "fieldProp"
Cohesion: 0.13
Nodes (24): aiMinutes(), aiTimeEstimate(), aiTimeGroups(), aiTimeLabel(), aiTimeSamples(), summary(), word(), aiEstimateField() (+16 more)

### Community 24 - "inbox-overview.mjs"
Cohesion: 0.16
Nodes (9): errors, refresh(), remoteNotes(), requests, settled(), task(), writes, ./src/github.js (+1 more)

### Community 25 - "local.js"
Cohesion: 0.11
Nodes (30): addLocalVault(), sync(), cleanName(), formatSize(), crc32(), done(), dosTime(), emptyVault() (+22 more)

### Community 26 - "inbox-overview-bindings.mjs"
Cohesion: 0.11
Nodes (12): errors, fill(), paste(), remote, action(), docs(), errors, field() (+4 more)

### Community 27 - "inserts.test.js"
Cohesion: 0.29
Nodes (8): filterInserts(), INSERT_GROUPS, insertion(), INSERTS, insertSample(), APP_BLOCKS, PAGE_LIST_BLOCKS, apply()

### Community 28 - "local.test.js"
Cohesion: 0.47
Nodes (5): withLocal(), enc(), memoryFiles(), source(), vault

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

### Community 36 - "start"
Cohesion: 0.10
Nodes (44): addImage(), afterOutsideChange(), checkDraft(), checkInboxDot(), closeSideOnPhone(), copyStatus(), copyText(), debounce() (+36 more)

### Community 37 - "vault.test.js"
Cohesion: 0.08
Nodes (41): loadInboxNotes(), loadMentionable(), loadPeople(), markInboxSeen(), assetList(), assetOptions(), assigneeOptions(), blockContents() (+33 more)

### Community 38 - "task-history.mjs"
Cohesion: 0.23
Nodes (6): fixture(), json(), task(), fixture(), json(), note()

### Community 39 - "wait"
Cohesion: 0.33
Nodes (6): answerLeave(), datesShown(), diagramsDrawn(), pickTab(), until(), wait()

### Community 40 - "createEditor"
Cohesion: 0.40
Nodes (5): baseExtensions(), createCommentEditor(), createEditor(), createMergeView(), mentionPicker()

### Community 42 - "contentsUrl"
Cohesion: 0.40
Nodes (5): contentsUrl(), formPut, relPut, subPut, unrelPut

### Community 43 - "fieldProp"
Cohesion: 0.18
Nodes (23): blank(), blockedTasks(), boardColumns(), boardLaneEdits(), boardLanes(), fieldProp(), fieldValue(), finishedTaskStatus() (+15 more)

### Community 47 - "startNextSprint"
Cohesion: 0.24
Nodes (16): Working on it, addSubtask(), amount(), cleanDir(), dirName(), fillAppBlocks(), loadTree(), modal() (+8 more)

### Community 48 - "store.js"
Cohesion: 0.31
Nodes (5): migrateInboxOverview(), migratePrefix(), store, upgradeInboxOverview(), upgradeRepo()

### Community 49 - "GitHubError"
Cohesion: 0.17
Nodes (6): addPackedExample(), GitHubError, fetchExample(), FolderFiles, fromBase64(), LocalError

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
Cohesion: 0.31
Nodes (15): baseCache(), baseNotes(), chunks(), inboxAttention(), inParallel(), keepBaseCache(), lastCommitDates(), loadMentions() (+7 more)

### Community 55 - "local-load.mjs"
Cohesion: 0.33
Nodes (5): BIG, BIG_MB, errors, NOTES, offsite

### Community 56 - "sprint-charts.mjs"
Cohesion: 0.47
Nodes (3): fixture(), json(), task()

## Knowledge Gaps
- **3 isolated node(s):** `RFC-4180`, `./src/github.js`, `./vendor/vendor.js`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 406 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `toLf()` connect `toLf` to `app.js`, `start`, `vault.test.js`, `inbox-overview.js`, `vault.js`, `task-history.test.js`, `task_commits.py`, `setTaskField`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `icon()` (e.g. with `Working on it` and `fillInboxOverview()`) actually correct?**
  _`icon()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `./src/github.js`, `./vendor/vendor.js` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `GitHub` be split into smaller, more focused modules?**
  _Cohesion score 0.12299465240641712 - nodes in this community are weakly interconnected._
- **Why does `Rules` connect `task_commits.py` to `toLf`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Should `Mirror` be split into smaller, more focused modules?**
  _Cohesion score 0.07338935574229692 - nodes in this community are weakly interconnected._
- **Should `run.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.0273972602739726 - nodes in this community are weakly interconnected._