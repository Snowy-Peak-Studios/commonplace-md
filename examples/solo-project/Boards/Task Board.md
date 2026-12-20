---
parent: "[[Home]]"
---

# Task Board

Finish the first run screen before adding saved presets. Check both outdoor readability and silent mode before releasing.

The board's other pages are in `Boards/` beside this one: the [[Backlog]].

```base
filters: 'file.inFolder("Tasks")'
views:
  - type: table
    name: By status
    groupBy: status
    order: [file.name, area, assignee, reviewer]
```
