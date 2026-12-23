---
parent: "[[How To]]"
---

# Save, drafts and conflicts

> [!TIP]
> **tl;dr:** **Save** is one commit. Unsaved changes stay on the device as a draft. If someone saved the same note first, you see both versions and pick: nothing is lost.

## Save

Press **Save** (or Ctrl+S; on a phone, the round button with a cloud and an arrow). Each save is one commit in your repo. A note with unsaved changes has a dot in its title.

Ticking a checkbox in Read mode is a change too: **Save** keeps it.

## Save a separate copy

Choose **More (⋯) > Save a copy**, then **Markdown** or **Plain text**. Both keep the full raw note source, including properties and Markdown; images remain links. Where supported, choose a destination in the native save dialog. Otherwise, the browser uses its configured download location.

The copy includes your current unsaved edits. Your original note and draft stay unchanged; canceling or an error keeps them.

## Export a PDF

Choose **More (⋯) > Export as PDF** to download a full, expanded, light-theme PDF, including current unsaved edits. It renders locally; your note, draft and fold state stay unchanged. PDF pages are images, not selectable or searchable text. Very long notes are refused with a message, so export smaller sections. Browser Print remains available separately from the browser menu or Ctrl+P.

## Drafts

What you type is kept on the device until it's saved. If you close the note (or the app) first, the next time it opens it offers the changes back: **Restore them** or **Discard**. The draft stays until you choose, also if you only look at the note and leave.

If you write something new first, both are kept. **Restore them** then swaps the two, so what you just wrote waits in its place.

If the browser has no room for a draft, a message above the note says so. Save the note before you leave it.

Moving away from a note with unsaved changes asks first: **Save**, **Keep as a draft**, **Discard** or **Stay**.

**Settings › This device** shows how many drafts are kept, and can discard them all.

## Conflicts

If someone saved the same note on GitHub after you opened it, the app compares both edits with the version you started from. Edits on different lines or different top-level front-matter fields merge and save automatically. A **Combined changes** message confirms it. Your editor shows the result; anything new you type during the save stays as an unsaved draft.

Competing edits to the same line or the same front-matter field open the comparison. You see both versions side by side: theirs, and yours (which you can still change). Pick:

- **Combine**: edits on different lines are kept together. For each overlapping section, choose **Keep mine** or **Keep saved**, then review or edit the combined result and press **Save combined version**. Nothing is saved while you compare.
- **Save my version**: yours replaces theirs.
- **Use the GitHub version**: theirs stays, and your changes go.
- **Decide later**: nothing changes yet; your changes stay as a draft.

Try this with a spare note: open it on two devices, edit its first line on one and its last line on the other, then save both. The second save should finish automatically with both edits and a **Combined changes** message. Change the same line on both devices to open the comparison and try **Combine**. **Decide later** leaves your note unsaved with its draft intact.

The original version is needed to tell edits apart. When it cannot be read, both whole versions need a choice; large rewrites and complex front matter may also need review. A top-level field is kept as one value, so two edits to different lines of the same list still need comparison. Automatic saving retries up to twice if the note changes again, then asks rather than retrying forever. No automatic retry is sent after you change the open draft.

## Newer notes on GitHub

When someone saves from another device, a quiet banner says there are newer notes. Press its **Reload** to read them.

## With no connection

**Save** still works, also when the connection is so weak that GitHub gives no answer for 20 seconds: the note is kept on this device, marked **Waiting to upload**, with a dot in the file list and a count in the line above the note. When the connection is back (or you press **Upload now**), it goes to GitHub as its own commit.

- If the note changed on GitHub meanwhile, the line above it says so: **Compare** shows both versions, as above.
- If it was deleted or moved on GitHub, **Save it as a new note** puts it back.
- Until it's uploaded it's only on this device: **Settings › This device** lists what waits. Dropping the vault's copy, or moving it, names those notes and asks first.
