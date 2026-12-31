# Getting started

[README](../README.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

## Quick start

### Which way fits you

The app is the same for everyone. What you pick is where your vault lives:

```mermaid
flowchart LR
    q1{"Just you,<br/>on one device?"}
    q1 -- Yes --> local["💻 A local vault<br/>on your device"]:::local
    q1 -- "No: a team,<br/>or several devices" --> q2{"Does the project<br/>have its own repo?"}
    q2 -- "Yes" --> project["📁 In the<br/>project's repo"]:::repo
    q2 -- "No, or keep<br/>them apart" --> own["🔒 In a repo<br/>of its own"]:::repo
    classDef local fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef repo fill:#fef3c7,stroke:#d97706,color:#78350f
```

| Way | Good for | But |
| --- | --- | --- |
| 🟩 **A local vault** ([steps](#a-local-vault)) | No GitHub account, no token: only the app. | Only on that one device. In Firefox, Safari and on phones it's kept in the browser, and lost if the browser's data is cleared. |
| 🟨 **In the project's repo** ([steps](#2-make-a-notes-repo)) | Notes next to the code; your agent sees both. | Whoever sees the code sees the notes. |
| 🟨 **In a repo of its own** ([steps](#1-open-the-app)) | Private notes, even for a public project. | One more repo to make. |

> [!NOTE]
> **No GitHub account?** A [local vault](#a-local-vault) doesn't need one, nor does [the download](#try-it-from-a-download); the other ways do. **Your own copy of the app?** Not needed: you can [host one](#1-open-the-app), but it won't update by itself.

### Try it from a download

To try it out, or for casual use on one computer, you don't need GitHub at all:

1. Download `commonplace-md-<version>.zip` from [the latest release](https://github.com/Snowy-Peak-Studios/commonplace-md/releases/latest).
2. Unzip it, and open `index.html` from the `commonplace-md` folder in Chrome, Edge or Firefox (double-click it, or drag it into the browser).
3. It opens the example notes as a vault in that browser. Change anything: **Save** keeps it in the browser on that device, and nothing goes to GitHub or anywhere else (the download's page allows no network at all). **Download a copy** saves your notes as a zip.

What the download leaves out: GitHub (tokens, repos, invite links, history), switching app versions, and installing it as an app. Each release has its own zip, made by the Download workflow, so it's never older than the site. A newer download opens the notes you already have in that browser: Chrome, Edge and Firefox keep one storage for every page opened from the disk.

For a team, an organization or a developer, we recommend the full [setup with GitHub](#set-it-up-with-github).

### A local vault

Notes only on this device: not on GitHub, not on your other devices. No account and no token.

1. Open the app. The first page, with the cabin and the app's name at its top, asks where your notes should live: under **On this device**, press **Start on this device** (or later: **Settings › Notes repos › Add a vault on this device**). No account or token is asked for.
2. Pick one (Chrome and Edge on a computer; in Brave, first turn on `brave://flags/#file-system-access-api` and restart it, since Brave keeps opening folders off):
   - **Create a new vault**: a name, a location you pick (**Pick a location**), and what it starts with (empty, one of the [example vaults](example-vaults.md#pick-a-starter-vault), or a copy you downloaded). The app makes a new folder with the vault's name inside that location.
   - **Open a folder as a vault**: pick any folder of Markdown notes (**Pick the folder**), like another app's vault or a repo's clone. It opens as it is, with nothing added. If it has a `.commonplace.json` at its top (a clone of a [shared repo](collaboration.md#sharing), say), the vault uses the settings in it: the folder its notes are in, the start page, the inbox and the rest. A clone opened before the app did this is corrected the next time you open it; your drafts and the settings you changed stay.
3. Either way the notes are real `.md` files, so your agent and other Markdown editors can read and change them, and **Reload** shows their changes. Each time the browser is opened again, it asks once before it lets the app into the folder. The browser shows the app only the folder's name, not its whole path.

A new vault can also be kept **in this browser** instead of a folder (and always is in Firefox, Safari, on phones, and in Brave until it's turned on, which can't open a folder): the notes are kept in the browser's storage. They're lost if the browser's data is cleared, so press **Download a copy** now and then (a zip of every note). To use such a copy again, on another device or after the browser's data was cleared, choose **Start with › A copy you downloaded** in the same dialog (or **Restore a copy you downloaded** on the first page): it becomes a new vault, and nothing else is changed. A copy is a backup you make by hand, not syncing; for the same notes on every device, use [GitHub](#set-it-up-with-github). Installing the app is not a backup.

**Save** saves on the device; nothing is sent anywhere. A local vault always says so, in the list of vaults (*on this device*) and in a line above the note.

### A copy on this device

Every vault on GitHub is also kept on the device you open it on, so it opens with no connection, on a train or when GitHub is down. A line above the note then says you're reading the copy, and from when. GitHub keeps the main copy.

- **Where:** in the browser by default. In Chrome and Edge on a computer, the repo's card in **Settings** has **Keep it in a folder**: pick the repo's own folder (its clone, the one with `.git`) or an empty one. The notes are then real files that other Markdown editors and your agent read, and each commit (yours or anyone's) updates them when the vault opens or reloads.
- **Changed on the disk:** a file changed there by another tool shows as it is, marked **Not on GitHub**, and is never overwritten by GitHub's version. It's uploaded only when you press **Upload** (Save, on that note) or **Upload** in **Settings › This device**, which lists everything that waits. That goes for pictures, PDFs and other files too, also when no note links to them: every byte stays the same. If such a file changed on GitHub as well, neither is overwritten: open it and press **Compare** to download yours or take GitHub's. To keep both, add yours again under another name. GitHub refuses very big files; the app then says so, and yours stays here.
- **A clone:** the app commits through GitHub, so your clone's git sees the app's saves as changed files until it pulls. Pull with `git pull --rebase --autostash`; a plain `git pull` can stop. If agents work in the repo too, give each one its own worktree ([Several agents at once](ai-agents.md#several-agents-at-once)).
- **Saving offline:** with no connection, or when GitHub gives no answer for 20 seconds, Save keeps the note in the copy, marked **Waiting to upload** (a dot in the file list, and a count above the note). When the connection is back (the app also tries every 3 minutes, or press **Upload now**), each waiting save goes to GitHub as its own commit, the oldest first. If the note changed on GitHub meanwhile, GitHub refuses it and the app shows both versions to pick or merge; if it was deleted there, it offers **Save it as a new note**. Nothing waiting is dropped, but it's only on this device until it's uploaded. If you drop the copy or move it to another place while saves wait, the app names those notes and asks first.
- **When you remove a vault or disconnect:** the app asks whether to delete its notes from this browser too. It names any note whose save isn't on GitHub yet and asks again first. If you keep a removed vault's notes, **Settings › This device** lists them, with **Delete the notes**; after disconnecting, connect again to see it. Unsaved drafts stay, and so do the files of a copy kept in a folder.
- **Only what's needed:** each open asks GitHub for the list of files (one request) and downloads only the ones that changed. If the app closes part of the way, the next open goes on with the rest. Images and PDFs are kept once you open them.
- **Very large vaults:** GitHub sends only part of the file list, and the file list says so. A file that isn't in that part is left as it is in the copy; it's removed only when a whole list shows it was deleted on GitHub. In a clone, such a file can be marked **Not on GitHub** though GitHub has it.
- **A broken file in the copy:** an earlier version of the app could keep a damaged copy of a big file that isn't text and that it doesn't know (a `.dat`, say). It then shows as **Not on GitHub** though neither you nor another tool changed it. GitHub's file is fine, so don't upload it. In a clone, run `git restore <file>` (if git doesn't know the file, delete it), then pull. In another folder, delete that file, press **Reload** and open it again. In the browser, press **Drop the copy** in **Settings › This device**, after uploading what else waits: it names the broken file and asks first.

### Set it up with GitHub

> [!TIP]
> Not sure yet? [Ask your agent first](using-commonplace.md#not-sure-its-for-you). Looking for one thing? The [How To](../example-vault/How%20To/How%20To.md) pages have short steps for each, and they open in the app too. See [Markdown and blocks](markdown-and-blocks.md) for syntax and live examples.

Five steps, about ten minutes. Or let your AI agent do most of them. It asks one thing first: **quick** (the defaults and all the suggested rules, nothing more to choose) or **advanced** (where the notes go, and up to six short questions about the rules):

```text
Set up Commonplace.md for me: a notes app that reads and edits Markdown notes kept in a GitHub repo,
at https://snowy-peak-studios.github.io/commonplace-md/ (code: https://github.com/Snowy-Peak-Studios/commonplace-md).

First ask me one question, and wait for my answer: quick or advanced set-up?
- Quick (the default): use the default values below and all the suggested rules. Look up my name
  (git config user.name) and my GitHub login (gh api user) yourself, and ask only for what you can't find.
  Then show me one line, "I'll make the private repo <login>/notes for <name>. OK?", and wait for my yes.
  If that repo already exists, ask me for another name; never use the one that's there.
- Advanced: ask me what step 1 says now, in one message. A few short questions about the rules come later,
  in step 5; they're in the notes' own AGENTS.md, so don't make up your own.

1. Quick: a new repo, with the defaults. Advanced: ask me for my name, my GitHub login, and where the
   notes go: a new repo, or a repo I already have.
   - A new repo: its GitHub owner (my user name, or an organization I name) and its name (default "notes").
     The notes go at the top of the repo, on the branch main.
   - A repo I already have (for example a project's own repo): ask for <owner>/<repo> and the folder for
     the notes in it (default "notes"; empty means the top of the repo). If the repo is public, tell me my
     notes would be public too, and ask before going on.
2. The repo:
   - New: make it private, with the GitHub CLI if it's installed and signed in
     (gh repo create <owner>/<repo> --private), otherwise ask me to make an empty private repo
     at https://github.com/new and wait for me. Check that it's private and empty. Then clone it.
   - Existing: clone it. Its branch is the one the clone is on (its default branch), unless I name another.
     Check that I can push to it: with the GitHub CLI, gh repo view <owner>/<repo> --json viewerPermission
     says WRITE, MAINTAIN or ADMIN; otherwise git push --dry-run works. If I can't, stop and tell me.
3. Fill it with the example vault:
   git clone --depth 1 --filter=blob:none --sparse https://github.com/Snowy-Peak-Studios/commonplace-md.git
   git -C commonplace-md sparse-checkout set example-vault
   Copy everything inside commonplace-md/example-vault/ (folders, the hidden .agents and .claude folders, and
   the AGENTS.md and CLAUDE.md files too) into the notes folder (for a new repo, its top).
   Never overwrite a file that's already there: if any of those paths exist, list them and ask me what to do.
4. Make the inbox mine: in Notes/Inbox.md (inside the notes folder) set owner to my name and github to my
   GitHub login, and rename Notes/Inboxes/Your name.md to my name with the same two properties. In both,
   change owner: and login: in the blocks on the page too, and the links to [[Your name]]. Then commit
   everything as "Start from the Commonplace.md example vault" and push to the branch. Delete the
   commonplace-md clone you made.
5. From now on, when you work in that repo, follow the AGENTS.md in the notes folder (its paths start
   there), with git user.name set to my name in that repo only. If the repo already has its own AGENTS.md or
   CLAUDE.md at its top, ask me before adding a line there that points to the notes' AGENTS.md.
   Then do its "First run" section with the choice I made at the start; don't ask me quick or advanced again.
6. Tell me to make a token myself (you can't, and I must never paste it to you): at
   https://github.com/settings/personal-access-tokens/new, Resource owner: <owner>,
   Repository access: Only select repositories: <repo>, Repository permissions: Contents: Read and write.
7. Give me this link with <owner>, <repo> and <branch> filled in, to open and paste the token into. Put
   &folder=<folder> after &label=My+notes when the notes are in a folder (with / written as %2F):
   https://snowy-peak-studios.github.io/commonplace-md/#/join?owner=<owner>&repo=<repo>&branch=<branch>&label=My+notes&vault=1&inbox=Notes%2FInbox.md&inboxes=Notes%2FInboxes&home=Home.md&notes=Notes&template=Templates%2FNote.md
```


#### 1. Open the app

Either:

- **A. Use the hosted app:** <https://snowy-peak-studios.github.io/commonplace-md/>. It's this repo's `main` branch, served by GitHub Pages: the latest release. Work in progress is on the `dev` branch, served beside it at <https://snowy-peak-studios.github.io/commonplace-md/dev/>, and reaches `main` at the next release. **Settings › This device › App version** picks which one your device opens: *Released* or *In development* (the newest work, which may break). The **⋯** menu at the top right has the same switch: **Try the dev version**, and there **Use the released version**. A small tag beside the Settings button at the foot of the file list says which one is open: `main` or `dev`. The choice is kept, so the usual address and the installed app open the one you picked; both use the same token and settings.
- **B. Host your own copy:**
  1. Fork [github.com/Snowy-Peak-Studios/commonplace-md](https://github.com/Snowy-Peak-Studios/commonplace-md) (keep the name `commonplace-md`, or change the address below to match).
  2. In your fork: **Settings › Pages › Build and deployment**: Source *Deploy from a branch*, branch `main`, folder `/ (root)`. Save.
  3. After a minute or two, open `https://<your-github-name>.github.io/commonplace-md/`.

   Free GitHub Pages serves public repos only. That's fine: the app's repo holds code, never notes.

   To serve the version in development too, fork with every branch (untick *Copy the main branch only*), and pick Source *GitHub Actions* in step 2 instead: `.github/workflows/pages.yml` then serves `main` at the address and `dev` under `dev/`, each time either branch moves. In **Settings › Environments › github-pages**, let the `dev` branch deploy too.

#### 2. Make a notes repo

Make a new repo on GitHub for your notes ([github.com/new](https://github.com/new)), or use one you already have, such as a project's own repo (then put the vault in a folder, see below). **Private is fine**, and usually what you want. Then fill it with the example vault, so you start with something that shows every feature.

With git:

```sh
# Get only the example-vault folder of this repo
git clone --depth 1 --filter=blob:none --sparse https://github.com/Snowy-Peak-Studios/commonplace-md.git
git -C commonplace-md sparse-checkout set example-vault

# Copy it into your notes repo and push
git clone https://github.com/<you>/<your-notes-repo>.git
cp -r commonplace-md/example-vault/. <your-notes-repo>/
cd <your-notes-repo>
git add -A
git commit -m "Start from the Commonplace.md example vault"
git push
```

Without git: on this repo's GitHub page, **Code › Download ZIP**, unzip it, then in your notes repo on GitHub use **Add file › Upload files** and drop in everything inside `example-vault/` (folders included; the `.agents` and `.claude` folders are hidden on most computers, so show hidden files first if you want the agent skills).

This puts the vault at the top of the repo. To keep it in a folder instead (say `notes/`), copy it there and set **Folder** in step 4.

The vault comes with `AGENTS.md` and `CLAUDE.md`, rules for AI agents, and their skills in `.agents/` and `.claude/`. Keep them if you work with agents (see [Working with AI agents](ai-agents.md#working-with-ai-agents-optional)); otherwise delete them.

#### 3. Make a token

Make a fine-grained token at [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new):

- **Resource owner:** you, or the organization that owns the notes repo.
- **Repository access:** *Only select repositories*, and pick your notes repo(s).
- **Repository permissions › Contents:** *Read and write* (or *Read-only* for a device that only reads).
- **Assignee suggestions.** The picker includes people named in the vault's inboxes and repository collaborators GitHub lets you list. The [collaborators endpoint](https://docs.github.com/en/rest/collaborators/collaborators#list-repository-collaborators) uses **Repository permissions › Metadata: Read** with fine-grained tokens. GitHub also requires write, maintain or admin access, and organization membership for organization-owned repositories. If the lookup is unavailable, enter an assignee or pick a known vault person. Selecting a GitHub account saves its @handle. Existing names still work. A typed email is stored as a label. The separate [organization members endpoint](https://docs.github.com/en/rest/orgs/members#list-organization-members) requires **Organization permissions › Members: Read** for a fine-grained token.

For a repo owned by an organization, the organization may hold new tokens until an owner approves them (organization **Settings › Personal access tokens › Pending requests**). The token works once it's approved.

Make one token per device, so you can revoke one without the others.

**Notes with more than one owner** (your own account and an organization, say): a fine-grained token opens one owner's repos, so the device keeps one per owner. The token you connect with opens the rest; for each other owner, **Settings › Tokens for other owners** has **Make it on GitHub**, a link to GitHub's form with the owner, *Contents: Read and write* and a year already filled in: pick the repos, press **Generate token**, and paste it back. An invite link (or a repo the device's token can't open) asks for that owner's token by itself, with the same link. Each repo then goes with its owner's token.

#### 4. Connect and add the repo

1. Open the app. On the first page, under **On GitHub**, press **Connect GitHub**; paste the token and press **Connect**. (An invite link goes straight to this step.)
2. The app takes you to **Settings › Notes repos** with a new repo to fill in. **Owner** and **Repo** are enough to start; for the example vault, also set:
   - **Start page:** `Home.md`
   - **Inbox page:** `Notes/Inbox.md`
   - **Inboxes folder:** `Notes/Inboxes`
   - **New notes folder:** `Notes`
   - **Note template:** `Templates/Note.md`
   - **Vault rules:** on
3. Press **Save repos**, then **Check access** to see that the token can read and save it.

That's it: pick the repo at the top of the file list and start writing.

#### 5. Install it as an app (optional)

Commonplace.md can be installed like any other app: it gets its own window and icon, and opens straight to your notes.

<img src="images/install-chrome.png" alt="Chrome address bar with the real Install button highlighted in gold at its right end" width="960">

*Chrome on a computer. The button and menu names can differ in other browsers.*

- **On a computer** (Chrome, Edge, Brave and other Chromium browsers): click the **install icon** at the right end of the address bar (a screen with a small arrow), or open the browser's menu and pick **Install Commonplace.md** (in some browsers under *Cast, save and share* or *Apps*). It then sits in the Start menu or the Dock, and can be pinned to the taskbar.
- **On Android** (Chrome): the menu (⋮) › **Install app** or **Add to home screen**.
- **On iPhone and iPad** (Safari): the **Share** button › **Add to Home Screen**.

The installed app is the same page, and it updates by itself when the app does. On a computer and on Android it shares the browser's storage, so your token, repos and local vaults are already there. On iPhone and iPad it has storage of its own: connect the token and add your repos once more inside it, and start a local vault inside it (a vault kept in Safari stays in Safari). Installing is never needed, and it isn't a backup: for a vault kept in the browser, use **Download a copy**. It supports the same local vaults and offline copies as the browser; a connected vault uploads pending saves when it is online. To remove it, uninstall it like any other app.
