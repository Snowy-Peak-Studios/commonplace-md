---
parent: "[[How To]]"
---

# Save, drafts and conflicts

> [!TIP]
> **tl;dr:** **Save** is one commit. Unsaved changes stay on the device as a draft. If someone saved the same note first, you see both versions and pick: nothing is lost.

## Save

Press **Save** (or Ctrl+S). Each save is one commit in your repo. A note with unsaved changes has a dot in its title.

Ticking a checkbox in Read mode is a change too: **Save** keeps it.

## Drafts

What you type is kept on the device until it's saved. If you close the note (or the app) first, the next time it opens it offers the changes back: **Restore them** or **Discard**.

Moving away from a note with unsaved changes asks first: **Save**, **Keep as a draft**, **Discard** or **Stay**.

**Settings › This device** shows how many drafts are kept, and can discard them all.

## Conflicts

If someone saved the same note on GitHub after you opened it, GitHub refuses your save. The app then shows both versions side by side: theirs, and yours (which you can still change). Pick:

- **Combine**: edits on different lines are kept together. For each overlapping section, choose **Keep mine** or **Keep saved**, then review or edit the combined result and press **Save combined version**. Nothing is saved while you compare.
- **Save my version**: yours replaces theirs.
- **Use the GitHub version**: theirs stays, and your changes go.
- **Decide later**: nothing changes yet; your changes stay as a draft.

Try this with a spare note: open it on two devices, edit its first line on one and its last line on the other, then save both. On the second device, choose **Combine**: the preview should contain both edits. Change the same line on both devices to try the overlap choices. **Decide later** leaves your note unsaved with its draft intact.

The original version is needed to tell edits apart. When it cannot be read, both whole versions need a choice; large rewrites may also need more review. If the note changes again before you save the result, the app asks again instead of overwriting that newer save.

## Newer notes on GitHub

When someone saves from another device, a quiet banner says there are newer notes. Press its **Reload** to read them.

## With no connection

**Save** still works: the note is kept on this device, marked **Waiting to upload**, with a dot in the file list and a count in the line above the note. When the connection is back (or you press **Upload now**), it goes to GitHub as its own commit.

- If the note changed on GitHub meanwhile, the line above it says so: **Compare** shows both versions, as above.
- If it was deleted or moved on GitHub, **Save it as a new note** puts it back.
- Until it's uploaded it's only on this device: **Settings › This device** lists what waits.
