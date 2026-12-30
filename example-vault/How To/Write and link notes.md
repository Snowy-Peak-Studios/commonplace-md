---
parent: "[[How To]]"
tags: [how-to, writing]
rating: 5
---

# Write and link notes

> [!TIP]
> **tl;dr:** Press **Edit**, write Markdown, press **Save**. Link with `[[Page]]`, and show a page or a picture inside a note with `![[...]]`.

## Write

1. Open a note and press **Edit** (or Ctrl+E). On a wide screen, the preview shows beside the editor as you type.
2. Write in Markdown. Select words and use **Bold**, **Italic**, **Heading**, a list, **Quote**, **Code** or **Web link** in the formatting row above the note. With no selection, a button adds example words to replace. Ctrl/Cmd+B and Ctrl/Cmd+I work too; Undo reverses formatting. For a larger block, press **Insert** beside the formatting controls: it lists the Markdown and the app's blocks, with a preview of each. See [Insert Markdown or a block](#insert-markdown-or-a-block).
3. Press **Save** (or Ctrl+S; on a phone, the round button with a cloud and an arrow). See [Save, drafts and conflicts](Save%2C%20drafts%20and%20conflicts.md).

A new note: **New note** in the file list or the menu asks for a name and a folder. In a vault like this one, new notes go in `Notes/` and start from `Templates/Note.md`.

A new folder: **New folder**, beside **New note** at the top of the file list, asks for its name, where it goes and its first note. The folder is saved with that note.

To move a note, drag it in the file list onto another folder, or open it and choose **Move to a folder** in the **More** menu. Its links, and the links to it, keep working.

## Link

- **To a page**: `[[Guide]]`, or `[[Guide#Callouts]]` for a heading, or `[[Guide|the guide]]` to show other words. A bare name finds the page in any folder.
- **A plain Markdown link** works too: `[the guide](../Guide.md)`, as on GitHub. These How To pages link that way, so they read the same on GitHub. `[Link](#link)` goes to that heading of the same note, for a list of contents.
- **Show a page or a picture inside the note**: `![[Guide#Callouts]]`, `![[picture.png]]`.

A link to a page that doesn't exist is marked in red, in the editor and in the preview.

**Drafts that stay on your device** go in a `_local_only` folder, listed in the repo's `.gitignore`. Don't link into it from other notes: no one else has those notes. While you edit, the warning bar above the note names such a link, and this block lists every one in the vault:

```local-only-links
```

## Add an image

Open **Edit** and place the cursor where the picture belongs. Paste an image from the clipboard, drop an image onto the editor, or press **Add media** in the editing row to choose a file on your device. The note gets an embed such as `![[screenshot-2026-11-17-12-00-00-abcd1234.png]]`. Press **Save** to keep the link.

The file goes into **Attachments folder** in vault Settings, or next to the note if that setting is empty. GitHub saves the image in its own commit. To upload to GitHub, the app needs a connection and write access. You can also add images to a local vault. Images may be up to 10 MiB.

**Audio and video** work the same way: drop or choose an `.mp3`, `.m4a`, `.wav`, `.mp4`, `.webm` or another recording, up to 25 MiB. The note gets `![[lesson-2026-11-23-12-00-00-abcd1234.mp3]]`, which shows a small player with 5 seconds back and on, the speed and Repeat ([[Other kinds of files#Audio and video in a note]]).

**A PDF** works the same way too, up to 25 MiB. The note gets a link with the file's own name, such as `[[report-2026-12-24-12-00-00-abcd1234.pdf|Report.pdf]]`. Press it to open the PDF on its own page.

## Insert Markdown or a block

In **Edit**, press **Insert** in the editing row beside the formatting controls and **Add media**. It lists common Markdown (a heading, a list, a checklist, a callout, a table, a diagram) and every block the app draws (task sections, the top tasks, a sprint, a board and more). Search by a word, such as *list* or *sprint*.

- Hover an entry, move to it with the arrow keys, or tap it on a phone, to see a small preview of how it looks in **Read**, and the Markdown it adds.
- Press **Insert**, Enter, or double-click it to add it at the cursor. A block goes on lines of its own, after the line the cursor is on; text such as **Bold** goes in the line, around the words you selected.
- The example words are selected, so you can type over them at once.

## Tags and stars

- **Tags** go in a note's properties: `tags: [recipe, vegan]` (with or without `#`). They show as chips under **Properties**; press one to see every note with that tag.
- **Stars**: a ` ```rating ` block shows a row of five stars where it is, in **Read** (the one below is this page's). Notes without the block show none. Press a star to give the note that many (or **0**), and the same star again to take the rating out; **Save** keeps it, as with a ticked checkbox. It's the note's `rating` property, 0 to 5.
- **Find** (the tag button beside **New note** in the file list) lists every tag in the vault. Pick one or more, and *at least N stars* or *Not rated*; the notes that match show the best rated first. The filter is in the page's address, so you can link to it.
- A [base view](Markdown%20and%20blocks.md) can filter by them too: `file.hasTag("vegan")`, `rating >= 4`. They count a note's `rating` with or without the block.

```rating
```

## What else a note can hold

Callouts, checkboxes, folding lists, diagrams, tables and more: [the guide](../Guide.md) shows them all.

## Save a page as PDF

Open the note, then **More (⋯) › Export as PDF**. Choose **Save as PDF** in your browser's print dialog, or use its Print/share option on a phone. The exported copy uses light colours, opens folded sections, keeps tables and diagrams, and omits the app controls. It includes the current preview, including unsaved edits; exporting does not save the note. Cancel the dialog to return to your unchanged reading view.
