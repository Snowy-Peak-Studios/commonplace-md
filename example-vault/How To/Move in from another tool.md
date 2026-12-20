---
parent: "[[How To]]"
---

# Move in from another tool

An AI agent can move exported notes and tasks into a new or existing Commonplace.md vault. The app has no built-in importer for these sources. Start with a Markdown folder, Azure DevOps wiki/Boards export, Jira export or wiki HTML export and keep the original safe.

Give your agent this prompt, filling in the brackets:

```text
Use the move-in skill at .agents/skills/move-in/SKILL.md to move my exported notes/tasks
from [source tool and export location] into Commonplace.md. Ask whether to use a new
private notes repo or an existing repo, and agree on its branch, vault folder and task-ID scheme.
For setup, use the Commonplace.md getting-started guide's existing setup prompt.
Keep raw exports outside the target and preserve existing files. Show mappings and any
missing content or broken links, then validate the pages, attachments and Task Board.
Keep the source unchanged. Do not publish or push until I authorize the destination and branch.
Never ask me to paste a token.
```

The [move-in skill](../.agents/skills/move-in/SKILL.md) contains the shared steps and source-specific details. If the skill is not in your vault, get it from the Commonplace.md example vault, together with the agent rules and templates you choose to use. Read [Working with AI agents](https://github.com/Snowy-Peak-Studios/commonplace-md/blob/main/docs/ai-agents.md) for setup.

Expect a mapping of old names/IDs to new notes and a report of anything the export or app cannot preserve. Review those before retiring your old workflow.
