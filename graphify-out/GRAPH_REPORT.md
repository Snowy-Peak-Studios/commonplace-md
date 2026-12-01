# Graph Report - NotesApp  (2026-12-01)

## Corpus Check
- 62 files · ~155,078 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 5, .css 2, .base 2)

## Summary
- 1281 nodes · 4165 edges · 54 communities (49 shown, 5 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 85 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `36559f4f`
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
- isLocal
- inbox-overview.js
- build.mjs
- vault.js
- markdown.js
- route
- task_commits.py
- suggestTasks
- h
- renderPreview
- LocalSource
- toLf
- puppeteer-core
- languageFor
- version-switch.mjs
- relationsBox
- export-pdf.mjs
- inbox-overview.mjs
- local.js
- inbox-overview-bindings.mjs
- ./src/local.js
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
- task-history.mjs
- wait
- createEditor
- icons.js
- contentsUrl
- newNote
- sw.js
- log
- noteProps
- isImagePath
- GitHubError
- README.md
- printNote
- ref_node_assert
- baseCache

## God Nodes (most connected - your core abstractions)
1. `h()` - 95 edges
2. `renderPreview()` - 55 edges
3. `icon()` - 54 edges
4. `Mirror` - 45 edges
5. `toast()` - 43 edges
6. `start()` - 43 edges
7. `showSettings()` - 41 edges
8. `toLf()` - 41 edges
9. `shownName()` - 40 edges
10. `join()` - 37 edges

## Surprising Connections (you probably didn't know these)
- `Rules` --references--> `toLf()`  [INFERRED]
  CLAUDE.md → src/vault.js
- `Version switch check` --references--> `main()`  [INFERRED]
  tests/e2e/README.md → tools/task-commits/task_commits.py
- `Working on it` --references--> `modal()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Working on it` --references--> `fillAppBlocks()`  [INFERRED]
  CLAUDE.md → src/app.js
- `Working on it` --references--> `icon()`  [INFERRED]
  CLAUDE.md → src/icons.js

## Import Cycles
- None detected.

## Communities (54 total, 5 thin omitted)

### Community 0 - "GitHub"
Cohesion: 0.15
Nodes (6): decodeBase64(), encodeBase64(), encodeBytes(), encodePath(), GitHub, ownerOfPath()

### Community 1 - "Mirror"
Cohesion: 0.07
Nodes (31): blobSha(), BrowserFiles, db(), fileKey(), filesAndMeta(), folderOf(), folderPermission(), forgetFolder() (+23 more)

### Community 2 - "run.mjs"
Cohesion: 0.03
Nodes (49): allSprintRows, claimedNotes, commitWrites, copyRepo, created, currentView, diff, doneTasks (+41 more)

### Community 3 - "app.js"
Cohesion: 0.04
Nodes (60): amount(), app, applyMode(), assetLoads, ATTENTION_TITLES, baseCaches, baseLoads, baseView() (+52 more)

### Community 4 - "editor.js"
Cohesion: 0.03
Nodes (7): highlight, LANGUAGE_NAMES, LANGUAGES, navGuard, protectNavBox, streamLanguages, theme

### Community 5 - "bases.js"
Cohesion: 0.08
Nodes (56): arithmetic(), asTime(), BaseError, baseNameOf(), BINARY, candidatePaths(), compareValues(), context() (+48 more)

### Community 6 - "showSettings"
Cohesion: 0.19
Nodes (23): addRepo(), cleanDir(), client(), connect(), discoverVaults(), downloadCopy(), goBack(), guestSteps() (+15 more)

### Community 7 - "isLocal"
Cohesion: 0.14
Nodes (24): addPackedExample(), checkInboxDot(), closeSideOnPhone(), debounce(), ensureSidebar(), fillInboxOverview(), findOwnInbox(), inboxOf() (+16 more)

### Community 8 - "inbox-overview.js"
Cohesion: 0.13
Nodes (34): allowed(), list(), OVERVIEW_KINDS, overviewBlock(), overviewCaptures(), overviewContents(), overviewEach(), overviewOptions() (+26 more)

### Community 9 - "build.mjs"
Cohesion: 0.17
Nodes (11): html, esbuild, files, out, root, walk(), zipName, zipped (+3 more)

### Community 10 - "vault.js"
Cohesion: 0.06
Nodes (47): wikilinkRule(), AGENT_HANDLED, AGENT_MENTION, assetConflicts(), assetsOverlap(), ASSIGNMENT_ID, blankOut(), cleanFolder() (+39 more)

### Community 11 - "markdown.js"
Cohesion: 0.05
Nodes (50): taskHistoryBox(), draw(), load(), refresh(), filterInserts(), INSERT_GROUPS, insertion(), INSERTS (+42 more)

### Community 12 - "route"
Cohesion: 0.15
Nodes (29): afterOutsideChange(), applyPreviewEdit(), checkDraft(), copyStatus(), draftKey(), fillComments(), flushDraft(), hasCaptureDraft() (+21 more)

### Community 13 - "task_commits.py"
Cohesion: 0.07
Nodes (26): Rules, AI work history, Answered questions check, Automatic sprint assignment, Browser check, Comment reply check, Complete an inbox review, Expanded settings scrolling check (+18 more)

### Community 14 - "suggestTasks"
Cohesion: 0.13
Nodes (37): fillTopTasks(), loadSuggestions(), done(), assigneeMatches(), assignmentTasks(), blank(), boardColumns(), byOrder() (+29 more)

### Community 15 - "h"
Cohesion: 0.14
Nodes (32): Working on it, addLocalVault(), sync(), cleanName(), closeFile(), copyField(), copyText(), editTaskFields() (+24 more)

### Community 16 - "renderPreview"
Cohesion: 0.15
Nodes (28): assetsBox(), baseCell(), baseTable(), cellText(), decorate(), fill(), fillAttention(), fillEmbeds() (+20 more)

### Community 17 - "LocalSource"
Cohesion: 0.15
Nodes (4): decode(), FolderFiles, LocalSource, standInSha()

### Community 18 - "toLf"
Cohesion: 0.14
Nodes (30): embeddedPart(), addComment(), addNewTask(), captureAttachmentText(), claimTask(), commentHeader(), commentReply(), editNewTask() (+22 more)

### Community 19 - "puppeteer-core"
Cohesion: 0.17
Nodes (7): puppeteer-core, errors, remote, devDependencies, puppeteer-core, private, type

### Community 20 - "languageFor"
Cohesion: 0.50
Nodes (4): hasLanguage(), languageFor(), languageMaker(), own()

### Community 21 - "version-switch.mjs"
Cohesion: 0.18
Nodes (8): errors, offsite, PORT, ROOT, server, tag(), tagShots(), TYPES

### Community 22 - "relationsBox"
Cohesion: 0.08
Nodes (49): aiMinutes(), aiTimeEstimate(), aiTimeGroups(), aiTimeLabel(), aiTimeSamples(), summary(), word(), addRelation() (+41 more)

### Community 23 - "export-pdf.mjs"
Cohesion: 0.33
Nodes (3): docs, errors, requests

### Community 24 - "inbox-overview.mjs"
Cohesion: 0.16
Nodes (9): errors, refresh(), remoteNotes(), requests, settled(), task(), writes, ./src/github.js (+1 more)

### Community 25 - "local.js"
Cohesion: 0.13
Nodes (23): crc32(), EXAMPLE_FILES, EXAMPLE_SETTINGS, fetchExample(), fromBase64(), inflateRaw(), mb(), MIRRORED (+15 more)

### Community 26 - "inbox-overview-bindings.mjs"
Cohesion: 0.11
Nodes (12): errors, fill(), paste(), remote, action(), docs(), errors, field() (+4 more)

### Community 27 - "./src/local.js"
Cohesion: 0.29
Nodes (5): errors, fileText(), offsite, save(), until()

### Community 28 - "local.test.js"
Cohesion: 0.21
Nodes (10): dosTime(), emptyVault(), encode(), EXAMPLE_VAULTS, withLocal(), zipFiles(), enc(), memoryFiles() (+2 more)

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
Cohesion: 0.14
Nodes (42): addImage(), addSubtask(), assigneeList(), assignmentEdits(), canWrite(), changeTask(), claimSuggested(), claimWarning() (+34 more)

### Community 37 - "vault.test.js"
Cohesion: 0.08
Nodes (29): lookWith(), startingText(), addDays(), assetList(), assetOptions(), blockContents(), defaultNote(), fillTemplate() (+21 more)

### Community 38 - "task-history.mjs"
Cohesion: 0.23
Nodes (6): fixture(), json(), task(), fixture(), json(), note()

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
Cohesion: 0.23
Nodes (16): baseName(), blobUrl(), dirName(), fileRow(), fileView(), fillImages(), iconFor(), kindOf() (+8 more)

### Community 47 - "noteProps"
Cohesion: 0.16
Nodes (22): attentionBox(), loadInboxNotes(), loadMentionable(), loadPeople(), loadQuestions(), markInboxSeen(), resolveInboxSeen(), assigneeOptions() (+14 more)

### Community 48 - "isImagePath"
Cohesion: 0.27
Nodes (11): setupImageTools(), attachmentName(), captureAttachment(), extensionOf(), imageAttachment(), isImagePath(), isMediaFile(), isMediaPath() (+3 more)

### Community 51 - "README.md"
Cohesion: 0.17
Nodes (10): A look inside, For companies and bigger teams, Guides, License, Quick start, What it is, 🔭 Exploring, ✅ Recently done (+2 more)

### Community 52 - "printNote"
Cohesion: 0.73
Nodes (5): clearPrintView(), createPrintView(), isolateSvgIds(), printNote(), ready()

### Community 53 - "ref_node_assert"
Cohesion: 0.18
Nodes (7): errors, remote, ./src/local.js, ./src/vault.js, errors, read(), remote

### Community 54 - "baseCache"
Cohesion: 0.28
Nodes (16): baseCache(), baseNotes(), chunks(), inboxAttention(), inParallel(), keepBaseCache(), lastCommitDates(), loadMentions() (+8 more)

## Knowledge Gaps
- **3 isolated node(s):** `RFC-4180`, `./src/github.js`, `./vendor/vendor.js`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 392 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `toLf()` connect `toLf` to `app.js`, `toast`, `vault.test.js`, `inbox-overview.js`, `vault.js`, `markdown.js`, `route`, `task_commits.py`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `icon()` (e.g. with `Working on it` and `fillInboxOverview()`) actually correct?**
  _`icon()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `./src/github.js`, `./vendor/vendor.js` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `GitHub` be split into smaller, more focused modules?**
  _Cohesion score 0.1477832512315271 - nodes in this community are weakly interconnected._
- **Why does `Rules` connect `task_commits.py` to `toLf`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Should `Mirror` be split into smaller, more focused modules?**
  _Cohesion score 0.07338935574229692 - nodes in this community are weakly interconnected._
- **Should `run.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.028169014084507043 - nodes in this community are weakly interconnected._