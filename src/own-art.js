// A person's own pictures in place of the app's (Settings › Look › Art › Your own): under the file list, and while a
// note loads. Each is drawn again small, as a still picture without the file's hidden data (a photo's place, for one),
// and kept in this browser's IndexedDB for the person signed in. Nothing is sent anywhere.

import { idb } from "./local.js";
import { artKey } from "./store.js";

/** The largest size each picture is kept in; a smaller one keeps its own. */
const KEPT = { strip: [2400, 1120], loading: [720, 480] };
/** The room a loading picture gets on the page, and the height of the strip. */
const LOADING_ROOM = [240, 160], STRIP_HEIGHT = 64;
/** The largest file read. */
export const OWN_ART_LIMIT = 25 * 1024 * 1024;

const keyOf = (login, name) => `own-${artKey(login)}:${name}`;

/** A size made to fit in a room, never larger than it is. */
export function fitWithin(w, h, [maxW, maxH]) {
  const by = Math.min(1, maxW / w, maxH / h);
  return [Math.max(1, Math.round(w * by)), Math.max(1, Math.round(h * by))];
}

/** How a picture is shown: its size, and whether its pixels stay sharp. Small pixel art grows by whole steps, so its pixels stay even. */
export function shownAs(name, w, h) {
  if (name === "strip") return { w: null, h: STRIP_HEIGHT, sharp: h <= STRIP_HEIGHT };
  const [fw, fh] = fitWithin(w, h, LOADING_ROOM);
  const times = Math.max(1, Math.floor(Math.min(LOADING_ROOM[0] / w, LOADING_ROOM[1] / h)));
  return { w: fw * times, h: fh * times, sharp: times > 1 };
}

/** Reads a picked file as a picture to keep: { blob, w, h }. Throws, in words for the person, when it can't be one. */
export async function readPicture(file, name) {
  if (file.size > OWN_ART_LIMIT) throw new Error("That picture is larger than 25 MB. Pick a smaller one.");
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error("The app can't read that file as a picture. Pick a PNG, JPEG, WebP or GIF."); }
  try {
    const [w, h] = fitWithin(bitmap.width, bitmap.height, KEPT[name]);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const draw = canvas.getContext("2d");
    draw.imageSmoothingQuality = "high";
    draw.drawImage(bitmap, 0, 0, w, h);
    // Small ones without loss, for pixel art; a browser that can't write WebP gives a PNG.
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, w * h <= 256 * 256 ? "image/png" : "image/webp", 0.9));
    if (!blob) throw new Error("The app couldn't make that picture ready. Pick another one.");
    return { blob, w, h };
  } finally { bitmap.close(); }
}

/** One person's picture on this device, or null. */
export const ownPicture = (login, name) => idb("meta", "readonly", (st) => st.get(keyOf(login, name)))
  .then((p) => (p?.blob instanceof Blob && p.w > 0 && p.h > 0 ? p : null), () => null);

/** One change, done only once the browser has really stored it: a full disk can refuse after the request itself went well. */
async function change(use) {
  let stored;
  try {
    await idb("meta", "readwrite", (st) => {
      const tx = st.transaction;
      stored = new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); });
      stored.catch(() => {}); // awaited below, unless the request fails first
      return use(st);
    });
    await stored;
  } catch { throw new Error("This browser couldn't change your picture: its storage is blocked or full."); }
}
export const keepPicture = (login, name, picture) => change((st) => st.put(picture, keyOf(login, name)));
export const forgetPicture = (login, name) => change((st) => st.delete(keyOf(login, name)));
