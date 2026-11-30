# Graph Report - NotesApp  (2026-11-30)

## Corpus Check
- 58 files · ~150,555 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 5, .css 2, .base 2)

## Summary
- 1244 nodes · 4046 edges · 54 communities (50 shown, 4 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 83 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `41c1139d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- GitHub
- Mirror
- run.mjs
- app.js
- editor.js
- bases.js
- h
- renderHeader
- inbox-overview.js
- build.mjs
- vault.js
- markdown.js
- renderPreview
- task_commits.py
- .resolve
- .has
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
- mirror.js
- ai-time.mjs
- restore.mjs
- GitHubError
- package.json
- NavWidget
- csv.js
- realFile
- addImage
- vault.test.js
- ref_node_fs
- wait
- createEditor
- icons.js
- contentsUrl
- renderTree
- sw.js
- log
- mirror.test.js
- local-load.mjs
- shownName
- README.md
- printNote
- ref_node_assert
- baseCache

## God Nodes (most connected - your core abstractions)
1. `h()` - 93 edges
2. `icon()` - 54 edges
3. `renderPreview()` - 53 edges
4. `Mirror` - 45 edges
5. `start()` - 43 edges
6. `toast()` - 42 edges
7. `showSettings()` - 41 edges
8. `shownName()` - 39 edges
9. `toLf()` - 39 edges
10. `join()` - 37 edges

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

## Communities (54 total, 4 thin omitted)

### Community 0 - "GitHub"
Cohesion: 0.15
Nodes (8): tokenSteps(), decodeBase64(), encodeBase64(), encodeBytes(), encodePath(), GitHub, newTokenUrl(), ownerOfPath()

### Community 1 - "Mirror"
Cohesion: 0.19
Nodes (6): dec(), enc(), hidden(), Mirror, prefixOf(), unreachable()

### Community 2 - "run.mjs"
Cohesion: 0.03
Nodes (48): claimedNotes, commitWrites, copyRepo, created, currentView, diff, doneTasks, errors (+40 more)

### Community 3 - "app.js"
Cohesion: 0.05
Nodes (61): app, assetLoads, ATTENTION_TITLES, baseCaches, baseLoads, BINARY, blobUrls, checkForNewer() (+53 more)

### Community 4 - "editor.js"
Cohesion: 0.03
Nodes (7): highlight, LANGUAGE_NAMES, LANGUAGES, navGuard, protectNavBox, streamLanguages, theme

### Community 5 - "bases.js"
Cohesion: 0.08
Nodes (55): loadBase(), arithmetic(), asTime(), BaseError, baseNameOf(), BINARY, candidatePaths(), compareValues() (+47 more)

### Community 6 - "h"
Cohesion: 0.11
Nodes (59): addPackedExample(), addRepo(), blobUrl(), checkDraft(), client(), closeFile(), connect(), copyField() (+51 more)

### Community 7 - "renderHeader"
Cohesion: 0.13
Nodes (32): attentionBox(), checkInboxDot(), copyStatus(), draftKey(), fileAddresses(), fillAttention(), fillInboxOverview(), fullPath() (+24 more)

### Community 8 - "inbox-overview.js"
Cohesion: 0.11
Nodes (38): allowed(), list(), OVERVIEW_KINDS, overviewBlock(), overviewCaptures(), overviewContents(), overviewEach(), overviewOptions() (+30 more)

### Community 9 - "build.mjs"
Cohesion: 0.17
Nodes (12): EXAMPLE_VAULTS, html, esbuild, files, out, root, walk(), zipName (+4 more)

### Community 10 - "vault.js"
Cohesion: 0.07
Nodes (38): AGENT_HANDLED, AGENT_MENTION, ASSIGNMENT_ID, cleanFolder(), cleanValues(), CUSTOM_KINDS, dirOf(), ESTIMATE_UNITS (+30 more)

### Community 11 - "markdown.js"
Cohesion: 0.08
Nodes (38): filterInserts(), INSERT_GROUPS, insertion(), INSERTS, insertSample(), APP_BLOCKS, appBlockOptions(), ATTENTION_SHOWS (+30 more)

### Community 12 - "renderPreview"
Cohesion: 0.11
Nodes (45): aiTimeLabel(), aiEstimateField(), assetsBox(), baseCell(), baseTable(), baseView(), cellText(), claimWarning() (+37 more)

### Community 13 - "task_commits.py"
Cohesion: 0.07
Nodes (24): Rules, AI work history, Answered questions check, Automatic sprint assignment, Browser check, Comment reply check, Expanded settings scrolling check, Inbox identity setup check (+16 more)

### Community 14 - ".resolve"
Cohesion: 0.14
Nodes (23): loadSuggestions(), done(), blank(), blockedTasks(), byOrder(), isEpic(), isTaskPath(), LinkIndex (+15 more)

### Community 15 - ".has"
Cohesion: 0.29
Nodes (12): markInboxSeen(), assigneeOptions(), keptResolved(), mentionKey(), resolveAllSeen(), seenList(), shownSeen(), sortAgentMentions() (+4 more)

### Community 16 - "canWrite"
Cohesion: 0.18
Nodes (21): afterOutsideChange(), applyMode(), applyPreviewEdit(), canWrite(), columnName(), fillComments(), flushDraft(), isWide() (+13 more)

### Community 17 - "LocalSource"
Cohesion: 0.14
Nodes (6): decode(), encode(), FolderFiles, LocalError, LocalSource, standInSha()

### Community 18 - "toLf"
Cohesion: 0.11
Nodes (34): asNewTask(), embeddedPart(), norm(), addNewTask(), assetList(), assetOptions(), blockContents(), captureAttachmentText() (+26 more)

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
Cohesion: 0.21
Nodes (22): aiMinutes(), aiTimeEstimate(), aiTimeGroups(), aiTimeSamples(), summary(), word(), assigneeMatches(), assignmentTasks() (+14 more)

### Community 23 - "export-pdf.mjs"
Cohesion: 0.33
Nodes (3): docs, errors, requests

### Community 24 - "inbox-overview.mjs"
Cohesion: 0.16
Nodes (9): errors, refresh(), remoteNotes(), requests, settled(), task(), writes, ./src/github.js (+1 more)

### Community 25 - "local.js"
Cohesion: 0.09
Nodes (37): addLocalVault(), sync(), cleanName(), formatSize(), crc32(), dosTime(), emptyVault(), EXAMPLE_FILES (+29 more)

### Community 26 - "inbox-overview-bindings.mjs"
Cohesion: 0.11
Nodes (12): errors, fill(), paste(), remote, action(), docs(), errors, field() (+4 more)

### Community 27 - "./src/local.js"
Cohesion: 0.29
Nodes (5): errors, fileText(), offsite, save(), until()

### Community 28 - "mirror.js"
Cohesion: 0.18
Nodes (10): folderOf(), forgetFolder(), idb(), keepFolder(), BINARY, eachAtMost(), HASH_AT_ONCE, keptShas() (+2 more)

### Community 29 - "ai-time.mjs"
Cohesion: 0.18
Nodes (5): docs, errors, marker, requests, writes

### Community 30 - "restore.mjs"
Cohesion: 0.12
Nodes (6): BROWSERS, DIR, errors, offsite, tmp, ./vendor/vendor.js

### Community 31 - "GitHubError"
Cohesion: 0.20
Nodes (6): GitHubError, BrowserFiles, db(), fileKey(), filesAndMeta(), vaultRange()

### Community 32 - "package.json"
Cohesion: 0.25
Nodes (7): description, license, name, private, scripts, test, type

### Community 33 - "NavWidget"
Cohesion: 0.33
Nodes (3): navDecorations(), navField, NavWidget

### Community 34 - "csv.js"
Cohesion: 0.52
Nodes (5): RFC-4180, detectDelimiter(), parseCsv(), serializeCsv(), roundTrip()

### Community 35 - "realFile"
Cohesion: 0.29
Nodes (7): encPath(), folderNotes(), ghGet(), gql(), json(), realFile(), realNotes()

### Community 36 - "addImage"
Cohesion: 0.20
Nodes (16): addImage(), kindOf(), setupImageTools(), upper(), attachmentName(), captureAttachment(), extensionOf(), imageAttachment() (+8 more)

### Community 37 - "vault.test.js"
Cohesion: 0.07
Nodes (38): lookWith(), parentPath(), navRange(), wikilinkRule(), addDays(), assetConflicts(), assetsOverlap(), blankOut() (+30 more)

### Community 38 - "ref_node_fs"
Cohesion: 0.18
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

### Community 43 - "renderTree"
Cohesion: 0.44
Nodes (9): baseName(), ensureSidebar(), fileRow(), iconFor(), markActive(), renderMatches(), renderShortcuts(), renderTree() (+1 more)

### Community 47 - "mirror.test.js"
Cohesion: 0.29
Nodes (9): blobSha(), keptAtOnce(), plan(), enc(), fakeGitHub(), memoryFiles(), mirrorWith(), repo (+1 more)

### Community 48 - "local-load.mjs"
Cohesion: 0.33
Nodes (5): BIG, BIG_MB, errors, NOTES, offsite

### Community 50 - "shownName"
Cohesion: 0.10
Nodes (51): Working on it, addRelation(), addSubtask(), amount(), assigneeList(), assignmentEdits(), changeTask(), claimSuggested() (+43 more)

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
Cohesion: 0.21
Nodes (21): baseCache(), baseNotes(), chunks(), inboxAttention(), inParallel(), keepBaseCache(), lastCommitDates(), loadInboxNotes() (+13 more)

## Knowledge Gaps
- **3 isolated node(s):** `RFC-4180`, `./src/github.js`, `./vendor/vendor.js`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 382 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `toLf()` connect `toLf` to `app.js`, `vault.test.js`, `inbox-overview.js`, `vault.js`, `markdown.js`, `task_commits.py`, `canWrite`, `shownName`?**
  _High betweenness centrality (0.055) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `icon()` (e.g. with `Working on it` and `fillInboxOverview()`) actually correct?**
  _`icon()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-4180`, `./src/github.js`, `./vendor/vendor.js` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `GitHub` be split into smaller, more focused modules?**
  _Cohesion score 0.14532019704433496 - nodes in this community are weakly interconnected._
- **Why does `Rules` connect `task_commits.py` to `toLf`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `start()` (e.g. with `sync()` and `flushDraft()`) actually correct?**
  _`start()` has 8 INFERRED edges - model-reasoned connections that need verification._
- **Should `run.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.02857142857142857 - nodes in this community are weakly interconnected._