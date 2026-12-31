// The ```inbox-overview block: a private, browser-local overview of several inboxes (src/inbox-overview-view.js).
import { icon } from "../icons.js";
import { isLocal } from "../local.js";
import { isSetupTask, setupIn, taskSetup } from "../vault.js";
import { noteProps } from "../bases.js";
import { store } from "../store.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, BLOBS_PER_QUERY, IS_SHA, app, chunks, fill, fillFolds, fullPath, h, hrefFor, loadOverviewModule, loadTree, loginFor, mirror, overviewPrefs, readMarker, reviewSummary;

export default {
  fences: ["inbox-overview"],
  className: "inbox-overview-block",
  css: "inbox-overview.css",
  inserts: [
    { id: "inbox-overview", group: "Views", label: "Inbox overview", about: "A private overview of chosen inboxes, on this device.", text: "```inbox-overview\ncontext: My inbox\nrefresh: manual\n```", select: "My inbox",
      sample: "**My inbox** · 3 items\n\n- For review · Write the guide\n- Question · Which colour for the logo?" },
  ],
  fill: fillInboxOverview,
};

function fillInboxOverview(root, f, context) {
  ({ BLOBS_PER_QUERY, IS_SHA, app, chunks, fill, fillFolds, fullPath, h, hrefFor, loadOverviewModule, loadTree, loginFor, mirror, overviewPrefs, readMarker, reviewSummary } = ctx = context);
  const blocks = [...root.querySelectorAll(".inbox-overview-block")];
  if (!blocks.length) return;
  const prefs = overviewPrefs();
  context.eachBlock(blocks, (el) => {
    const message = f.repo.local !== "browser" || el.parentElement.closest(".embed-page")
      ? "An inbox overview can run only in its private browser-local dashboard, never in a shared note or embed."
      : !prefs.enabled ? "Inbox overview is off. Enable it in Settings › This device."
        : prefs.repo !== f.repo.id || prefs.path !== f.path ? "This is not the private dashboard selected in Settings."
          : blocks.length !== 1 ? "Use one overview block per dashboard; choose separate notes for separate contexts."
            : f.dirty ? "Save the dashboard before reading its selected sources." : "";
    if (message) { fill(el, h("p", { class: "note" }, message)); return; }
    const options = el.querySelector("code")?.textContent || "";
    // Repainting the note (layout, task settings) keeps this scan; only opening or Refresh reads again.
    if (f.overview?.options === options && f.overview.el.isConnected) { el.replaceWith(f.overview.el); return; }
    f.overview = { options, el };
    const current = () => app.file === f && !f.dirty && el.isConnected && overviewPrefs().enabled
      && overviewPrefs().repo === f.repo.id && overviewPrefs().path === f.path;
    el.dataset.waits = "Inbox overview"; // an export waits for it (src/print.js)
    loadOverviewModule().finally(() => delete el.dataset.waits).then((mod) => {
      if (!current()) return;
      mod.mountOverview(el, options, { h, fill, icon, current, repos: () => app.repos, href: hrefFor, reviewSummary,
        folds: (list) => context.drawPart(() => fillFolds(list, f.repo, f.path, "overview:")),
        read: readOverviewSource,
        prune: (keys) => {
          const kept = store.get("inboxOverviewSourceSettings", {});
          if (!kept || typeof kept !== "object" || Array.isArray(kept)) { store.remove("inboxOverviewSourceSettings"); return; }
          for (const key of Object.keys(kept)) if (!keys.includes(key)) delete kept[key];
          store.set("inboxOverviewSourceSettings", kept);
        },
        forget: (key) => { const kept = store.get("inboxOverviewSourceSettings", {}); if (kept && typeof kept === "object") { delete kept[key]; store.set("inboxOverviewSourceSettings", kept); } },
      });
    }).catch(() => { if (current()) fill(el, el.querySelector(":scope > .fold"), h("p", { class: "note error" }, "Couldn't load the inbox overview. Reload and try again.")); });
  });
}

/** Only this adapter reads sources. The renderer receives data and source links, never write access. */
async function readOverviewSource(repo, source, options, files, current) {
  const fail = (kind, message, status) => Object.assign(new Error(message), { kind, status });
  const check = () => { if (!current()) throw fail("cancelled", "The overview selection changed."); };
  check();
  if (repo.id === overviewPrefs().repo) throw fail("setup", "Keep the dashboard separate from its selected source vaults.");
  const localSource = isLocal(repo), login = loginFor(repo);
  if (!localSource && !ctx.gh.tokenFor(repo.owner)) throw fail("access", "Connect this vault in Settings first.");
  if (!localSource && source.login && source.login.toLowerCase() !== login.toLowerCase()) throw fail("setup", "The selected mention login does not match this vault's connected account.");
  const key = JSON.stringify(localSource ? [repo.local, repo.id] : ["github", repo.owner.toLowerCase(), repo.repo.toLowerCase(), repo.branch, repo.folder || ""]);
  const credential = localSource ? repo.id : ctx.gh.tokenFor(repo.owner);
  if (files.credential !== credential) { files.clear(); files.credential = credential; files.accessEpoch = (files.accessEpoch || 0) + 1; }
  let offline = false;
  if (!localSource) {
    try { await ctx.gh.repo(repo); } catch (e) {
      if (e.status !== 0) throw fail("access", "Open this source to check its token and access.", e.status);
      // The copy may be on disk but not loaded in this session yet. Its tree validates availability below.
      offline = true;
    }
  }
  check();
  const settings = store.get("inboxOverviewSourceSettings", {});
  let marker = null;
  try {
    const read = await readMarker(repo);
    check();
    marker = read.text ? JSON.parse(read.text) : {};
    const latest = store.get("inboxOverviewSourceSettings", {});
    const kept = latest && typeof latest === "object" && !Array.isArray(latest) ? latest : {};
    kept[key] = { login, disabled: marker.modules?.inboxes === false, tasks: marker.tasks ?? null, folder: marker.folder ?? "", checkedAt: Date.now() };
    store.set("inboxOverviewSourceSettings", kept);
  } catch (e) {
    if (e.need === "folder" || e.need === "permission" || e.need === "stuck") throw fail("permission", "Open this source and allow its folder.");
    const prior = settings?.[key];
    if ((offline || e.status === 0) && prior && prior.login === login) { marker = { modules: { inboxes: !prior.disabled }, tasks: prior.tasks, folder: prior.folder }; offline = true; }
    else throw fail(e.status === 401 || e.status === 403 ? "access" : "setup", "The source's settings could not be checked. Open it online, then refresh.", e.status);
  }
  check();
  if (marker.modules?.inboxes === false) throw fail("disabled", "This source has its inbox module turned off.");
  const setup = setupIn(taskSetup(marker.tasks ?? null), marker.folder, repo.folder);
  let tree;
  try { tree = await loadTree(repo, true, { readOnly: true, current }); } catch (e) {
    if (e.need === "folder" || e.need === "permission" || e.need === "stuck") throw fail("permission", "Open this source and allow its folder.");
    throw e;
  }
  check();
  if (!tree.files.has(source.inbox)) throw fail("setup", "The configured inbox page is missing. Check the source binding.");
  const whole = options.show.includes("mentions") || options.show.includes("new-tasks");
  const paths = [...tree.files.keys()].filter((p) => /\.md$/i.test(p) && (whole || p === source.inbox || isSetupTask(setup, p)));
  const missing = paths.filter((p) => files.get(p)?.sha !== tree.files.get(p));
  const readHere = localSource || mirror.searchesHere(repo);
  let failed = false;
  if (readHere) {
    let next = 0;
    const worker = async () => { while (current() && !failed && next < missing.length) {
      const path = missing[next++];
      try { const data = await ctx.gh.readText(repo, fullPath(repo, path), { readOnly: true }); check(); files.set(path, { sha: tree.files.get(path), text: data.text }); }
      catch (e) { failed = true; if (e.need === "folder" || e.need === "permission" || e.need === "stuck") throw fail("permission", "Open this source and allow its folder."); throw e; }
    } };
    await Promise.all(Array.from({ length: Math.min(6, missing.length) }, worker));
  } else {
    for (const batch of chunks(missing, BLOBS_PER_QUERY)) {
      check();
      const good = batch.filter((p) => IS_SHA.test(tree.files.get(p)));
      if (good.length) {
        const fields = good.map((p, i) => `b${i}: object(oid: "${tree.files.get(p)}") { ... on Blob { text } }`).join("\n");
        try {
          const data = await ctx.gh.graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {\n${fields}\n} }`, { owner: repo.owner, name: repo.repo });
          check();
          good.forEach((p, i) => { const text = data.repository?.[`b${i}`]?.text; if (text != null) files.set(p, { sha: tree.files.get(p), text }); });
        } catch (e) { if (e.status === 401 || e.status === 403 || e.status === 0) throw e; /* use this source's REST reader for unsupported GraphQL */ }
      }
      for (const path of batch.filter((p) => files.get(p)?.sha !== tree.files.get(p))) {
        check(); const data = await ctx.gh.readText(repo, fullPath(repo, path), { readOnly: true }); check(); files.set(path, { sha: tree.files.get(path), text: data.text });
      }
    }
  }
  check();
  for (const path of [...files.keys()]) if (!paths.includes(path)) files.delete(path);
  const notes = paths.map((path) => ({ path, ...files.get(path), props: noteProps(files.get(path).text) }));
  const inboxProps = notes.find((n) => n.path === source.inbox)?.props || {};
  return { notes, setup, inboxProps, state: tree.truncated ? "partial" : offline || tree.offline ? "offline" : "current",
    checkedAt: offline || tree.offline ? mirror.info(repo).syncedAt || Date.now() : Date.now(),
    message: tree.truncated ? "The vault file list is incomplete; these counts are partial." : options.show.includes("mentions") && !source.login ? "No mention login is configured; other selected kinds are shown." : "" };
}
