<div align="center">

<img src="docs/images/banner.png" alt="Commonplace.md: a pixel-art cabin at night, with a green armchair, an open book and a cup of coffee" width="100%">

**A common place for your everyday: your project's wiki, notes and task board, your private notes and recipes, all in your own GitHub repo, for free.**

**[Open Commonplace.md](https://snowy-peak-studios.github.io/commonplace-md/)** · [Roadmap](ROADMAP.md) · [Support us on Ko-fi](https://ko-fi.com/jansnieg) · [For teams](#for-companies-and-bigger-teams)

*Don't rely on your agent's memory: make your own vault with all the answers.*

</div>

**Contents:** [What it is](#what-it-is) · [A look inside](#a-look-inside) · [Quick start](#quick-start) · [Guides](#guides) · [For companies and bigger teams](#for-companies-and-bigger-teams) · [License](#license)

## What it is

**Commonplace.md** brings your wiki, notes and task board together as plain Markdown files you own. Keep them in a local vault on one device, or in your own GitHub repo for a team and multiple devices. It runs in your browser and can be installed as an app.

The name comes from a **commonplace book**: a notebook where you collect ideas, quotes and useful information to return to later. **`.md`** is the file extension for Markdown, the plain-text format used for your notes.

- **Notes that stay yours:** linked pages, pictures, checklists, diagrams and tables, with tags and 0 to 5 stars to find the best ones. More > Export opens a chooser for plain text (.txt), Markdown (.md) or PDF (.pdf). Each includes unsaved edits and leaves the original unchanged; PDF downloads the full expanded note, rendered locally.
- **Write Markdown with less typing:** format selected text with the editor toolbar, or use Insert for larger blocks.
- **Fold as you read:** headings fold their section, and each block can fold on its own. Your device remembers per note; PDF export includes the full page.
- **Tasks alongside the context:** boards, subtasks, relations, sprints and fields you choose. A task with a parent has an **Open parent** shortcut beside its Parent task picker.
- **People and AI agents together:** your inbox, project rules and decisions live in the same files. Agents save their reports and handoffs there too, so you can [switch agents](example-vault/How%20To/Switch%20AI%20agents.md) and the next one carries on, or [run several at once](docs/ai-agents.md#several-agents-at-once), each in its own git worktree.
- **Keep edits from both devices:** when a note changes in two places, independent lines and front-matter fields merge when you save. Real clashes offer Combine for review ([how](example-vault/How%20To/Save,%20drafts%20and%20conflicts.md#conflicts)).
- **Free and open source:** no server or account of ours. GitHub saves are commits; local notes stay on your device.

## A look inside

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots/notes-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/screenshots/notes-light.png">
  <img src="docs/images/screenshots/notes-light.png" alt="Commonplace.md: a folder tree, linked notes, a callout and a table in the public example vault" width="100%">
</picture>

[See the task board, task details and phone layouts](docs/gallery.md).

## Quick start

1. **[Open the app](https://snowy-peak-studios.github.io/commonplace-md/)**. The first page asks where your notes should live: choose **On this device** › **Start on this device**.
2. **Pick an example vault** to try the features, or start empty. No GitHub account or token is needed for a local vault.
3. **Write and save.** In Chrome or Edge on a computer, you can keep real files in a folder. For a browser-only vault, use **Download a copy** regularly: clearing browser data removes its notes. **Restore a copy you downloaded** brings one back as a new vault.

**Just trying it, or casual use?** [Download the latest release](https://github.com/Snowy-Peak-Studios/commonplace-md/releases/latest) (`commonplace-md-<version>.zip`), unzip it and open `index.html` in Chrome, Edge or Firefox. No account, no token, no internet: it opens the example notes, and your changes stay in that browser. [More](docs/getting-started.md#try-it-from-a-download).

**For a team or several devices:** [connect your own GitHub repo](docs/getting-started.md#set-it-up-with-github). Each device gets a token you make; your repo controls who can read and save.

[Full setup guide](docs/getting-started.md) · [Install it as an app](docs/getting-started.md#5-install-it-as-an-app-optional) · [Ask an agent to help you choose](docs/using-commonplace.md#not-sure-its-for-you)

## Guides

Every guide in `docs/`, in one place.

| Looking for… | Read |
| --- | --- |
| Quick answers, and where to start (the app shows these guides under its **Help** button) | [FAQ](docs/faq.md) · [Help](docs/help.md) |
| Setting it up, on one device or with GitHub | [Getting started](docs/getting-started.md) |
| How to use it and what it does | [Usage and features](docs/using-commonplace.md) · [Short how-to pages](example-vault/How%20To/How%20To.md) |
| Every block, its options and examples | [Block reference](docs/blocks.md) |
| Markdown, links and supported file features | [Markdown examples](docs/markdown-and-blocks.md) · [Markdown support](docs/markdown-support.md) |
| Repo settings, task fields and sprints | [Settings reference](docs/settings.md) |
| Screenshots of the board, tasks and phone layouts | [Gallery](docs/gallery.md) |
| The two example folders: `example-vault/` shows every feature, `examples/` has starter vaults for kinds of use | [Example vaults](docs/example-vaults.md#two-example-folders) |
| Team access, invite links, inboxes and optional chat messages | [Sharing and inboxes](docs/collaboration.md) · [Chat automation](docs/collaboration.md#optional-team-chat-messages) |
| Agent setup, rules and skills, and switching agents | [Working with AI agents](docs/ai-agents.md) · [Switch AI agents](example-vault/How%20To/Switch%20AI%20agents.md) |
| Your inbox and tasks from the chat of Claude, Codex or another AI app on your computer | [The AI app connector](docs/connector.md) |
| Tokens, local storage and network access | [Privacy and security](docs/privacy.md) |
| Running locally, tests and code layout | [Contributing](docs/contributing.md) |

## For companies and bigger teams

Does your company or a bigger team use Commonplace.md? Please [support us on Ko-fi](https://ko-fi.com/jansnieg): it keeps the project going.

Need more than the free app? Write to **[hello@snowypeakstudios.com](mailto:hello@snowypeakstudios.com)** about a version made for your team, for example with:

- user accounts and user permissions
- repositories that aren't on GitHub
- other features your team needs

## Suggest an improvement

Use the floating **Suggest an improvement** box at the bottom right of the app, or [open the form](https://forms.gle/g1jpgpvoDM7g3xpC6). No name or email is requested; Google processes responses and the maintainer reads them. Please leave out private notes and credentials. [Help](docs/help.md#suggest-an-improvement) explains the form trial and the [public GitHub alternative](https://github.com/Snowy-Peak-Studios/commonplace-md/issues/new).

## License

MIT: see [LICENSE](LICENSE) and the [third-party licenses](vendor/LICENSES.md).

The logo (`icons/`), banner (`docs/images/banner.png`) and illustrations (`docs/images/illustrations/`) belong to Snowy Peak Studios, all rights reserved. Documentation screenshots and the annotated browser capture are under the repository's MIT license.
