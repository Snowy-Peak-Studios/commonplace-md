---
parent: "[[Home]]"
tags:
  - guide
  - writing
rating: 4
banner: wiki-library
---

%% nav: made by a script, don't edit it by hand %%
> [!abstract]+ 🧭 [[Home]] › Guide
>
> **On this page**
> - [[#Links|Links]]
> - [[#Embeds|Embeds]]
> - [[#Banner|Banner]]
> - [[#Callouts|Callouts]]
> - [[#Checkboxes|Checkboxes]]
> - [[#Lists with subpoints|Lists with subpoints]]
> - [[#Diagrams|Diagrams]]
> - [[#The navigation box|The navigation box]]
%% /nav %%

# Guide

What a note can hold. Open this page in Edit mode to see how each part is written.

## Links

- A plain link: [[Task Board]]
- A link to a heading: [[Task Board#Current goals]]
- A link with its own text: [[Notes/Inbox|the shared inbox]]
- A link to a heading, with its own text: [[Home#How saving works|how saving works]]
- A bare name finds the page in any folder: [[Make a note template]]
- Normal Markdown links work too: [the Markdown guide](https://commonmark.org/help/)
- A GitHub link to a file of a vault you have, like `https://github.com/you/notes/blob/main/Page.md`, opens that file in the app. Paste one from a chat into **Search pages**.

## Mentions

Write `@` and someone's GitHub login to mention them. In Edit mode, typing `@` offers everyone who has an inbox. A mention links to their inbox, and their `needs-attention` block lists the places that mention them. In code, like `@this`, and in an email address it stays plain text. A reply on the next line, starting with `@` and the other person's login, clears it from the inbox. **Seen** clears it too.

Your AI agent can be mentioned the same way, by the name in your inbox's `agent_mention` (here `@your-agent`): it finds every mention of it, in a note's text or its comments, when it sorts your inbox, does what it asks, and replies under it. Your own inbox doesn't list these: they're for the agent.

To reach a group, write `@allhumans` (everyone who has an inbox with a `github` login), `@allagents` (their agents) or `@all` (both). A reply doesn't clear these: each person presses **Seen**.

```comments
@your-github-login, have a look at this part.
```

For example: @your-agent, add a picture to this part.

## New tasks anywhere

A ` ```new-tasks ` block catches ideas right where you have them, on any page: write one per line, or use **Add** in the box, which saves the note at once; the pencil beside an item changes it, and the cross takes it out. Its `owner:` says whose they are; their agent finds every such block in the vault and turns each item into a task.

```new-tasks
owner: Your name
- Show the reading list on the Home page
```

## Embeds

An image from `Attachments/`, 120 pixels wide:

![[commonplace.svg|120]]

A section of another page:

![[Home#Where things are]]

## Banner

The picture at the top of this page is its banner: the `banner: wiki-library` line in the properties. Choose another one with **More (⋯) > Page banner**, or upload a picture of your own there.

## Callouts

> [!note] A note
> Callouts are blockquotes that start with `[!kind]`.

> [!warning]- A folded warning
> Add `-` after the kind to fold it, `+` to show it open.

## Checkboxes

Tick them in Read mode; each tick is saved as a commit.

- [x] Copy the example vault into a repo
- [x] Make a token
- [ ] Add the repo in Settings
- [ ] Write a first note

## Lists with subpoints

In Read mode, a point with subpoints has a small arrow: tap it to fold them all away, and again to show them. It only changes what you see, never the note.

- Plan the week
  - Monday: sort the inbox
  - Friday: look back
    - What got done
    - What moves to next week
- Pack for the trip
  - Tickets
  - Charger

1. Make the repo
   1. Pick a name
   2. Keep it private
2. Add it in Settings

- [ ] Share the notes
  - [ ] Copy the invite link
  - [ ] Send it to a friend

## Diagrams

A small one:

```mermaid
flowchart TD
  Idea --> Inbox --> Task --> Done
```

A wide one, which scrolls sideways on a phone:

```mermaid
flowchart LR
  A[Inbox] --> B[Sort it] --> C[Task] --> D[Work on it] --> E[Review] --> F[Done]
```

## The navigation box

The box at the top of this page, between `%% nav: ... %%` and `%% /nav %%`, is made by a script you run yourself (any script that writes that block will do). With the repo's **Vault rules** setting on, the app shows it folded and won't let you edit it, so the script stays in charge of it.

## Moving between pages

Use Back and Forward in the top bar to retrace the pages you opened. Forward is disabled at the newest page; opening a new page after going back starts a new path. Up opens the parent page. The buttons work with Tab and Enter on a keyboard and by touch. On a phone, Forward is in **More (⋯)**, so the page's title has room.

## Exporting a note

Try **More (⋯) > Export** on this page. Choose **Plain text (.txt)** or **Markdown (.md)** for its full source, including properties, Markdown and image links, or **PDF (.pdf)** for a locally rendered, expanded light-theme copy. Unsaved edits are included. Exporting, cancelling or an error leaves the original note, draft and folds unchanged. PDF pages are images; their text cannot be selected or searched.

## Pausing and resuming work

Use **Pause** in a task's fields to put a task aside, in any state but Testing and Done: a To Do task, a claimed one, In Progress or Blocked work, or an epic. One save sets Paused, a UTC start time (`paused_since`) and the state it left (`paused_from`); the assignee stays. A paused task leaves Tasks for today, active sprint totals and occupied assets, and shows on the folded *Paused* list under the top tasks. **Resume**, there or in the task's fields, works at any time: it puts the task back in the state it left, clears the start and adds the elapsed minutes to `paused_minutes`, in that same save, and active work follows the current-sprint assignment. Pause replaces the older Waiting status: a note that still says Waiting is read as Paused, and Resume returns it to To Do. Pause and Resume work by keyboard or touch. Pausing an epic affects only that epic. If all unfinished direct parts are Paused, the epic and its parts list show a computed Paused label without rewriting part statuses; resume open parts individually. Moving a card into or out of Paused on a board, or picking Paused in the Status menu, saves the same pause fields in that one save.
