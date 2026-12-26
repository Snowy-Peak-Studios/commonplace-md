// Issue details load only after a person presses Load issue. Rendering a reference makes no API call.
import { issueBlockReference, readIssueMetadata } from "./issues.js";

export function githubIssueBox({ h, src, own, github, local, cache, current }) {
  const content = h("div", { class: "issue-content" });
  const box = h("section", { class: "github-issue", "aria-label": "GitHub issue" }, content);
  const fill = (...nodes) => content.replaceChildren(...nodes);
  let ref;
  try { ref = issueBlockReference(src, own); }
  catch (e) { fill(h("h3", {}, "GitHub issue"), h("p", { role: "status", class: "muted" }, e.message)); return box; }
  if (!ref) { fill(h("h3", {}, "GitHub issue"), h("p", { class: "muted" }, "No issue linked. Link an issue when you have one.")); return box; }
  if (!cache.has(ref.key) || cache.get(ref.key).client !== github) cache.set(ref.key, { client: github, data: null, error: null, load: null, views: new Set() });
  const entry = cache.get(ref.key);
  const refresh = () => { for (const view of entry.views) { if (view.box.isConnected) view.draw(); else entry.views.delete(view); } };
  function draw() {
    fill(h("h3", {}, "GitHub issue"), h("p", {}, h("a", { href: ref.url, target: "_blank", rel: "noopener noreferrer" }, ref.key, " · Open on GitHub")));
    if (local) { content.append(h("p", { role: "status", class: "muted" }, "Issue details do not load in local vaults. The link still opens on GitHub.")); return; }
    if (entry.data) {
      const d = entry.data;
      content.append(h("p", { class: "issue-title" }, d.title), h("dl", {},
        h("dt", {}, "State"), h("dd", {}, d.state === "open" ? "Open" : "Closed"),
        h("dt", {}, "Assignees"), h("dd", {}, d.assignees.length ? d.assignees.join(", ") : "None"),
        h("dt", {}, "Labels"), h("dd", {}, d.labels.length ? d.labels.join(", ") : "None")));
    }
    content.append(h("p", { role: "status", class: "muted", "data-waits": !!entry.load && !entry.error }, entry.error ? "Issue unavailable. " + entry.error + " Check the address and this repository's Issues read permission."
      : entry.load ? "Loading issue details…" : entry.data ? "Read-only details. Refresh to check for changes." : "Load read-only details using your token. No task text is sent to GitHub."));
    content.append(h("button", { class: "btn", type: "button", disabled: !!entry.load, onclick: load }, entry.error ? "Retry issue" : entry.data ? "Refresh issue" : "Load issue"));
  }
  function load() {
    if (local || entry.load || !box.isConnected || !current()) return;
    entry.error = null; entry.data = null;
    entry.load = readIssueMetadata(github, ref).then(data => { if (current()) entry.data = data; })
      .catch(e => { if (current()) entry.error = e.message; }).finally(() => { entry.load = null; if (current()) refresh(); });
    refresh();
  }
  entry.views.add({ box, draw }); draw();
  return box;
}
