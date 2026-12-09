---
parent: "[[Home]]"
---

# Task Board

This week's goal is to log one watering and see the next reminder. Open a task to see who is doing it and who reviews it.

The board's other pages are in `Boards/` beside this one: the [[Backlog]].

```base
filters: 'file.inFolder("Tasks")'
views:
  - type: table
    name: By status
    groupBy: status
    order: [file.name, area, assignee, reviewer]
```
