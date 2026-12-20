---
parent: "[[Task Board]]"
order: 1
---

# Backlog

Every task that isn't done yet: the work in progress first, then by priority. The [[Task Board]] shows them all by status.

```base
filters: 'file.inFolder("Tasks") && status != "Done" && type != "Epic"'
formulas:
  priority_rank: 'if(priority == "High", 1, if(priority == "Medium", 2, 3))'
  status_rank: 'if(status == "In Progress", 1, if(status == "Testing", 2, 3))'
views:
  - type: table
    name: Open
    order: [file.name, status, priority, area, assignee, reviewer]
    sort:
      - property: formula.status_rank
        direction: ASC
      - property: formula.priority_rank
        direction: ASC
  - type: table
    name: To Do
    filters: 'status == "To Do"'
    order: [file.name, priority, area, reviewer]
    sort:
      - property: formula.priority_rank
        direction: ASC
```
