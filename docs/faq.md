# FAQ

[README](../README.md) · [Help](help.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

Short answers, each with a link to the guide that says more.

## Setting it up

### Do I need a GitHub account?

No, not to start. A [local vault](getting-started.md#a-local-vault) keeps the notes only on your device, and [the download](getting-started.md#try-it-from-a-download) runs from a folder with no internet at all. For the same notes on several devices, or for a team, [set it up with GitHub](getting-started.md#set-it-up-with-github).

### Which way should I pick?

Just you, on one device: a local vault. A team, or several devices: a GitHub repo, either the project's own or one only for notes. The [table in Getting started](getting-started.md#which-way-fits-you) compares them.

### What is the token for, and what should it allow?

The token lets the app read and save your notes repo on GitHub. You make it once per device. Give it only the notes repos (*Only select repositories*) and only *Contents: read and write* ([steps](getting-started.md#3-make-a-token)). It stays in this browser and goes only to GitHub ([Privacy and security](privacy.md)).

### Can I install it like an app?

Yes, on a computer or a phone: it then has its own window and icon ([how](getting-started.md#5-install-it-as-an-app-optional)). Installing it is not a backup of your notes.

### Does it work offline?

Yes. Every GitHub vault is also kept on the device, so it opens with no connection, and a save made offline waits and goes to GitHub when the connection is back ([A copy on this device](getting-started.md#a-copy-on-this-device)). A local vault never needs a connection.

### How do I add the example notes?

A new local vault can start from the example vault or a starter vault ([Example vaults](example-vaults.md#pick-a-starter-vault)). For GitHub, copy the `example-vault/` folder into your notes repo ([steps](getting-started.md#2-make-a-notes-repo)).

## Using it

### How do I make a new note?

Press **New note** at the top of the file list, or in the **More** menu. With a *New notes folder* in Settings it asks only for a title ([Settings reference](settings.md)).

### How do I make a folder?

Press **New folder**, beside **New note** at the top of the file list. It asks for the folder's name, where it goes and its first note, since an empty folder can't be kept on GitHub.

### How do I edit and save?

Switch to **Edit**, change the note, then press **Save** (on a phone, the round button with a cloud and an arrow). On GitHub each save is a commit; in a local vault it's saved on the device. A change you haven't saved stays in the browser as a draft until you save or discard it.

### Where are my notes kept?

In your GitHub repo, or for a local vault in the folder you picked or in this browser. The app has no server of its own and no account of ours ([Privacy and security](privacy.md)).

### Can I keep using another Markdown editor?

Yes. The notes are plain Markdown files, and `[[wikilinks]]`, embeds, callouts and front matter work as in desktop note apps ([Markdown support](markdown-support.md)).

### How do I share notes with someone?

Give them access to the repo on GitHub, then send an invite link from **Settings**. They make their own token ([Sharing](collaboration.md#sharing)).

### What is the inbox?

A note where you write quick ideas and tasks; your agent turns them into tasks. Each person can have their own ([Inboxes](collaboration.md#inboxes)).

## Blocks and Markdown

### What is a block?

A part of a note that the app draws as a view: a task board, your top tasks, a sprint's progress, stars. You write it as three backticks and the block's name, then its options, then three backticks. A note shows only the blocks you put in it ([Blocks: you choose what a note shows](using-commonplace.md#blocks-you-choose-what-a-note-shows)).

### How do I add a block?

In **Edit**, press **Insert**: it lists common Markdown and every block, with a preview, and adds the one you pick at the cursor. Switch to **Read** to use it. Each block's options and an example to copy are in the [block reference](blocks.md).

### How do I write Markdown?

Headings start with `#`, lists with `-`, links are `[text](address)` or `[[Note name]]`. In **Edit**, the formatting row and **Insert** write it for you. The [Markdown examples](markdown-and-blocks.md) show everything, and [Markdown support](markdown-support.md) lists what works and what doesn't.

### Why does a block show as code on GitHub?

GitHub doesn't know the app's blocks, so it shows their source. In Commonplace.md they show as views in **Read** ([block reference](blocks.md)).

## Tasks and agents

### How do tasks work?

A task is a note with properties like status, assignee and priority, kept in a tasks folder. Boards, the inbox's top tasks and sprints show them. Turn task fields on and off in **Settings** ([Task fields](settings.md#task-fields)).

### Can an AI agent help?

Yes, an agent that can run git (Claude Code, Codex and others) can sort your inbox into tasks, claim and do them, and keep the board up to date. The example vault has its rules ([Working with AI agents](ai-agents.md)). To help a person with the app, an agent reads these guides as plain Markdown, starting from [Help](help.md).

## Something is wrong

### A save was refused, or shows two versions.

The note changed on GitHub since you opened it. The app shows both versions so you can pick one or merge them; nothing is dropped ([A copy on this device](getting-started.md#a-copy-on-this-device)).

### The app says the token doesn't work.

Check it in **Settings**: it may have expired, or not include this repo. Make a new one with the same steps ([Make a token](getting-started.md#3-make-a-token)).

### The main token works, but an owner or repo check fails.

In **Settings > GitHub**, **Check access** names the saved token used by each check. A saved owner token takes priority for that owner's repos. Saving the main token keeps those owner tokens. Next to a failed owner check, press **Update token**, paste a replacement and press **Save**. Only that owner's token changes. Local vaults stay on this device and use no GitHub token.
