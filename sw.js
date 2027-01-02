// Caches the app's own files so it opens fast and survives a flaky connection.
// Notes always come from api.github.com and are never cached here.
// The Pages workflow stamps VERSION with the deployed commit (commonplace-<commit>), so each deploy is a new
// service worker and the old caches go. Don't change it by hand: in the repo it stays "commonplace-local", which a
// local server uses (network first keeps its files fresh anyway).
const VERSION = "commonplace-local";
// The released app and the development one (served under dev/) share an origin, and so the cache storage:
// each keeps its own caches, named after its scope, and clears only its own old ones.
const SCOPE = new URL(self.registration.scope).pathname;
const CACHE = `${VERSION} ${SCOPE}`;
const OWN = (key) => key.endsWith(` ${SCOPE}`) || !key.includes(" ");
// One file per line, sorted, so two changes that each add a file don't touch the same line.
// tests/sw.test.js checks that every file in src/ and every local file index.html names is here.
const SHELL = [
  "./",
  "docs/ai-agents.md",
  "docs/blocks.md",
  "docs/collaboration.md",
  "docs/connector.md",
  "docs/example-vaults.md",
  "docs/faq.md",
  "docs/getting-started.md",
  "docs/help.md",
  "docs/markdown-and-blocks.md",
  "docs/markdown-support.md",
  "docs/privacy.md",
  "docs/settings.md",
  "docs/using-commonplace.md",
  "icons/art/cabin-snow.png",
  "icons/art/cat-by-the-fire.png",
  "icons/art/lantern.png",
  "icons/art/mug.png",
  "icons/art/workbench.png",
  "icons/banners/banners.json",
  "icons/banners/coding-desk-dark.png",
  "icons/banners/coding-desk-light.png",
  "icons/banners/coding-servers-dark.png",
  "icons/banners/coding-servers-light.png",
  "icons/banners/gaming-arcade-dark.png",
  "icons/banners/gaming-arcade-light.png",
  "icons/banners/gaming-dungeon-dark.png",
  "icons/banners/gaming-dungeon-light.png",
  "icons/banners/general-forest-dark.png",
  "icons/banners/general-forest-light.png",
  "icons/banners/general-mountains-dark.png",
  "icons/banners/general-mountains-light.png",
  "icons/banners/people-campfire-dark.png",
  "icons/banners/people-campfire-light.png",
  "icons/banners/people-village-dark.png",
  "icons/banners/people-village-light.png",
  "icons/banners/wiki-library-dark.png",
  "icons/banners/wiki-library-light.png",
  "icons/banners/wiki-map-dark.png",
  "icons/banners/wiki-map-light.png",
  "icons/cabin.png",
  "icons/chimney-smoke-dark.png",
  "icons/chimney-smoke-light.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/icon.svg",
  "icons/night-strip-dark.png",
  "icons/night-strip-light.png",
  "index.html",
  "manifest.webmanifest",
  "src/ai-time.js",
  "src/align.js",
  "src/app-colours.js",
  "src/app.js",
  "src/banner.js",
  "src/bases.js",
  "src/blocks/ai-work-time.css",
  "src/blocks/ai-work-time.js",
  "src/blocks/base.css",
  "src/blocks/base.js",
  "src/blocks/board.css",
  "src/blocks/board.js",
  "src/blocks/calendar.css",
  "src/blocks/calendar.js",
  "src/blocks/date-reminders.css",
  "src/blocks/date-reminders.js",
  "src/blocks/delivery-plan.css",
  "src/blocks/delivery-plan.js",
  "src/blocks/github-issue.css",
  "src/blocks/github-issue.js",
  "src/blocks/inbox-overview.css",
  "src/blocks/inbox-overview.js",
  "src/blocks/index.js",
  "src/blocks/local-only-links.js",
  "src/blocks/meal-plan.css",
  "src/blocks/meal-plan.js",
  "src/blocks/needs-attention.css",
  "src/blocks/needs-attention.js",
  "src/blocks/new-tasks.css",
  "src/blocks/new-tasks.js",
  "src/blocks/occupied.css",
  "src/blocks/occupied.js",
  "src/blocks/page-lists.css",
  "src/blocks/page-lists.js",
  "src/blocks/ready-tasks.css",
  "src/blocks/ready-tasks.js",
  "src/blocks/recipe-suggestions.css",
  "src/blocks/recipe-suggestions.js",
  "src/blocks/sprint-chart.css",
  "src/blocks/sprint-chart.js",
  "src/blocks/task-boxes.css",
  "src/blocks/task-boxes.js",
  "src/blocks/top-tasks.css",
  "src/blocks/top-tasks.js",
  "src/code-colours.js",
  "src/cooking-history.js",
  "src/csv.js",
  "src/early-colours.js",
  "src/editor.js",
  "src/fonts.js",
  "src/formatting.js",
  "src/github.js",
  "src/help.js",
  "src/html-page.js",
  "src/icons.js",
  "src/inbox-overview-view.js",
  "src/inbox-overview.js",
  "src/inserts.js",
  "src/issue-view.js",
  "src/issues.js",
  "src/keep-focus.js",
  "src/keep-still.js",
  "src/local.js",
  "src/markdown.js",
  "src/merge.js",
  "src/mirror.js",
  "src/move.js",
  "src/note-export.js",
  "src/own-art.js",
  "src/pdf-export.js",
  "src/pdf-pages.js",
  "src/print.css",
  "src/print.js",
  "src/recipe-notes.js",
  "src/recipes.js",
  "src/search.js",
  "src/settings-tabs.js",
  "src/sprint-charts.js",
  "src/store.js",
  "src/styles/base-files.css",
  "src/styles/csv.css",
  "src/styles/dialogs.css",
  "src/styles/document.css",
  "src/styles/editor.css",
  "src/styles/page-banner.css",
  "src/styles/page.css",
  "src/styles/phone.css",
  "src/styles/preview.css",
  "src/styles/schemes.css",
  "src/styles/settings.css",
  "src/styles/sidebar.css",
  "src/styles/toast.css",
  "src/styles/tokens.css",
  "src/styles/toolbar.css",
  "src/task-history.js",
  "src/task-pause.js",
  "src/vault-folders.js",
  "src/vault.js",
  "vendor/fonts/pixelify-sans-latin-ext.woff2",
  "vendor/fonts/pixelify-sans-latin.woff2",
  "vendor/pdf-export.js",
  "vendor/vendor.js",
];
// vendor/mermaid.min.js (~3.5 MB) is left out on purpose: the fetch handler below caches it the first time a diagram needs it.

// The browser's own HTTP cache is skipped on purpose (cache: "reload" here, "no-cache" below). GitHub Pages lets
// it keep each file for about 10 minutes, so right after a deploy it could hand over an old vendor/vendor.js
// beside a new src/editor.js, and the app would not start. Asking the server each time costs a short
// "not changed" answer for most files.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL.map((f) => new Request(f, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && OWN(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first, so a new version shows on the next load; the cache answers when offline.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // The development app under dev/ is its own, with its own service worker.
  if (url.pathname.startsWith(`${SCOPE}dev/`)) return;
  e.respondWith(fetch(new Request(e.request, { cache: "no-cache" })).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html"))));
});
