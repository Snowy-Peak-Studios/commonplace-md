# Markdown support

[README](../README.md) · [Getting started](getting-started.md) · [Block reference](blocks.md)

## Works with other Markdown editors

The notes are plain Markdown files, so the same folder opens in any Markdown editor, and desktop note apps that use `[[wikilinks]]` read it as it is. What the app supports:

- `[[wikilinks]]`, with `#Heading` and `|alias`, found by bare name in any folder
- plain Markdown links to other files in the repo, `[Add a vault](How%20To/Add%20a%20vault.md)`, relative to the note (or from the top with `/`), as GitHub reads them; `[Markdown support](#markdown-support)` goes to that heading of the same note
- embeds: `![[image.png]]` (with `|width`), `![[lesson.mp3]]` and `![[clip.mp4]]` (a small player, with `|name`), `![[Page]]`, `![[Page#Heading]]`, `![[X.base]]`
- In **Edit**, paste or drop an image or press **Add media** in the editing row to choose one. The image has its own commit on GitHub, or is saved in a local vault. The editor inserts its embed at the cursor. **Save** keeps the link in the note. Images up to 10 MiB are accepted. A PDF up to 25 MiB is added in the same way, as a link that opens it. See [Write and link notes](../example-vault/How%20To/Write%20and%20link%20notes.md#add-an-image).
- In **Edit**, **Insert** lists common Markdown and every app block with a read-mode preview, and adds the chosen one at the cursor. See [Write and link notes](../example-vault/How%20To/Write%20and%20link%20notes.md#insert-markdown-or-a-block).
- ` ```base ` blocks: a base view written in the page
- a task's ` ```subtasks `, ` ```relations ` and ` ```commits ` blocks on any page, with `task:` and the task's ID, name or link
- `description`, `acceptance-criteria`, `comments` and `work-history` for Markdown task sections. Comments also work on regular notes.
- a ` ```sprint ` block on any page, with `sprint: current`, `next`, or a sprint's name or link
- callouts (`> [!note]`, folded with `-` or open with `+`)
- front matter, shown as properties; `tags` as chips that open **Find**, and `rating` (0 to 5) as stars you can press where a ```` ```rating ```` block is ([Tags and stars](../example-vault/How%20To/Write%20and%20link%20notes.md#tags-and-stars))
- bases (`.base` files): table views with filters, formulas, sorting, groups and column widths
- ` ```mermaid ` diagrams
- ` ```top-tasks ` blocks: the top tasks to start, on any page
- `@login` mentions
- ` ```new-tasks ` blocks: ideas to turn into tasks, on any page
- ` ```needs-attention ` blocks: the questions waiting for someone and the places that mention them
- checkboxes, ticked in Read mode
- lists whose subpoints fold away in Read mode, with the folded state saved per note on this device
- headings fold the following section, and each fenced block folds by itself. The folded state stays on this device for each note; PDF export includes folded content.
- `%% comments %%`, hidden in the preview; in code and in Mermaid diagrams the signs and the text between them stay
- note templates with `{{title}}` and `{{date}}`

What it doesn't do:

- plugins, canvases, a graph view
- base views other than tables (the app says so, and shows the base's other views)
- other template variables (`{{time}}`, custom date formats); they stay as written
- editing images or other binary files

Folders and files starting with a dot (like `.trash/`) are left out of the tree.

## HTML pages

An `.html` or `.htm` file in the vault opens as a page in **Read**, on a computer and a phone. **Edit** shows its source (**Source** in a repo you can only read).

The page is treated as if a stranger made it. It's shown in a locked frame that can't reach your GitHub token, your notes, this app's storage or the web:

| Works | Doesn't |
|---|---|
| Text, tables, folds (`<details>`) and simple drawings (SVG) in the file | Scripts, and buttons or charts made by them |
| Styles written in the file (`<style>`, `style="…"`) | Style files, and fonts of its own: the page uses your device's |
| Pictures kept inside the file (`data:`) | Pictures from other files or sites, sound and video |
| Links to a place in the same page (`#part`) | Links to other pages and sites; their addresses are in the source |

A line above the page says when some of these are missing. The page always has a light sheet, also in the app's dark colours. A very big page (about 40,000 tags or more, or one tag with more than 2,000 attributes) shows only its source. A file that isn't saved as UTF-8 can be read but not changed, so it has **Source** too.

After a click in the page, the keys belong to it. Click outside it to use the app's shortcuts again.
