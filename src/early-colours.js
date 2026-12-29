// Puts the saved colour scheme on <html> before the first paint, so a dark scheme doesn't flash white on a light device,
// and the choice for the strip under the file list, so the night sky doesn't flash either (src/app.js: applyArt).
// A plain script in <head>, not a module: a module would wait for the page. The same keys as src/app-colours.js, which
// checks the choice and does the rest once the app has loaded; an unknown name matches no scheme and changes nothing.
(() => {
  try {
    const read = (key) => JSON.parse(localStorage.getItem(`commonplace:${key}`));
    const login = String(read("user")?.login || "").trim().toLowerCase();
    const id = read(login ? `appColours:${login}` : "appColours");
    if (typeof id === "string" && id !== "app") document.documentElement.dataset.appColours = id;
    const strip = read(login ? `art:${login}` : "art")?.strip;
    if (strip === "hide" || strip === "own") document.documentElement.classList.add(`art-strip-${strip}`);
  } catch { /* storage blocked, or not what was kept: the app's own colours */ }
})();
