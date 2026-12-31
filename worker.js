// Runs the backend in a Web Worker. Messages in: {id, method, path, type, body}. Messages out: {progress} | {ready} | {failed} | {id, status, ...}.
import { loadPyodide } from "./py/pyodide.mjs";

const DB = "/data/hunt.db";
const base = new URL("./py/", import.meta.url).href;

// The only sites that the engine may ask, and the most that it reads from one answer.
const SOURCES = new Set(["dns.google", "security.cloudflare-dns.com", "rdap.org", "crt.sh", "api.certspotter.com", "internetdb.shodan.io", "api.first.org", "raw.githubusercontent.com"]), MOST = 25_000_000;
async function limited(r) {
  const parts = [], from = r.body?.getReader(); let size = 0;
  if (!from) return "";
  for (;;) { const { done, value } = await from.read(); if (done) break; size += value.byteLength; if (size > MOST) { from.cancel(); throw new Error("too large"); } parts.push(value); }
  return new Blob(parts).text();
}

// What boot.py needs from JavaScript. Live lookups are on only where the page may reach other sites (?live).
self.hunt = {
  live: new URL(self.location.href).searchParams.has("live"),
  grab: async (url, ms) => { try { if (!SOURCES.has(new URL(url).host) || !url.startsWith("https://")) return [0, ""]; const r = await plain(url, { signal: AbortSignal.timeout(ms), credentials: "omit", ...(url.includes("/dns-query?") ? { headers: { accept: "application/dns-json" } } : {}), referrerPolicy: "no-referrer" }); return [r.status, await limited(r)]; } catch { return [0, ""]; } },
  changed: () => save(),
};

// Counts the bytes of every download, to show real progress.
const plain = self.fetch.bind(self);
let bytes = 0;
self.fetch = async (url, init) => {
  if (String(url) === EMPTY) return new Response(Uint8Array.from(atob(EMPTY.split(",")[1]), (c) => c.charCodeAt(0)));
  const r = await plain(url, init);
  if (!r.ok || !r.body || handle) return r;
  const count = new TransformStream({ transform(chunk, c) { bytes += chunk.byteLength; postMessage({ progress: bytes }); c.enqueue(chunk); } });
  return new Response(r.body.pipeThrough(count), { status: r.status, headers: r.headers });
};

// Python's standard library arrives as plain source files, so the archive that Pyodide asks for is an empty one.
const EMPTY = "data:application/zip;base64,UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==";
const write = (FS, root, files) => { for (const [name, text] of files) { const f = `${root}/${name}`; FS.mkdirTree(f.slice(0, f.lastIndexOf("/"))); FS.writeFile(f, text); FS.utime(f, 1e12, 1e12); } }; // a fixed time keeps the compiled copies valid

// The saved copy of the database. Every step may fail in a private window, and the portal then works without saving.
const store = async (mode, use) => {
  const db = await new Promise((ok, no) => { const q = indexedDB.open("hercyber-hunt", 1); q.onupgradeneeded = () => q.result.createObjectStore("files"); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  try { return await new Promise((ok, no) => { const t = db.transaction("files", mode), q = use(t.objectStore("files")); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); }
};

// On the public website the work belongs to one tab (?visit). The next person at the same computer starts empty.
const asked = new URL(self.location.href).searchParams, KEPT = "hunt.db", mine = asked.has("visit") ? `visit ${asked.get("visit")}` : KEPT;
const others = self.BroadcastChannel && new BroadcastChannel("hercyber-hunt");
if (others) others.onmessage = () => { if (handle) save(); };
let slot = asked.has("keep") ? KEPT : mine;
async function saved_work() {
  const old = await store("readonly", (s) => s.get(slot)).catch(() => null);
  if (slot === KEPT || old) return old;
  const first = asked.has("moved") ? await store("readonly", (s) => s.get(KEPT)).catch(() => null) : null;
  await store("readwrite", (s) => { s.delete(KEPT); return s.delete(IDBKeyRange.bound("visit ", "visit ~")); }).catch(() => {});
  others?.postMessage("saved work was cleared"); // tabs that are still open save theirs again
  return first;
}

let py, handle;
let saved = true;
async function save() {
  try { const copy = py.FS.readFile(DB); await store("readwrite", (s) => s.put(copy, slot)); if (!saved) postMessage({ saved: (saved = true) }); }
  catch { if (saved) postMessage({ saved: (saved = false) }); }
}

async function start() {
  const get = (f, as) => fetch(base + f).then((r) => { if (!r.ok) throw new Error("A part of the portal could not be downloaded."); return r[as](); });
  const live = self.hunt.live;
  const [lib, packages, core, engine] = await Promise.all([get("stdlib.json", "json"), get("site.json", "json"), get("pydantic_core.wasm", "arrayBuffer"), live ? get("engine.zip", "arrayBuffer") : get("app.json", "json")]);
  const site = live ? packages : [...packages, ...engine];
  // Compiled copies from the last visit make the next start faster.
  const tag = `${lib.length} ${site.length} ${[...lib, ...site].reduce((n, [, t]) => (n * 31 + t.length) >>> 0, 7)}`;
  const known = await store("readonly", (s) => s.get("compiled")).catch(() => null), compiled = known?.tag === tag ? known.files : [];
  py = await loadPyodide({ indexURL: base, stdLibURL: EMPTY, env: { HOME: "/home/pyodide", PYTHONPATH: "/lib/python3.14" }, fsInit: (FS) => { write(FS, "/lib/python3.14", lib); write(FS, "/site", site); write(FS, "", compiled); FS.writeFile("/site/pydantic_core/_pydantic_core.cpython-314-wasm32-emscripten.so", new Uint8Array(core)); } });
  py.FS.mkdirTree("/data");
  if (live) py.unpackArchive(engine, "zip", { extractDir: "/site" });
  const old = await saved_work();
  if (old) py.FS.writeFile(DB, old);
  postMessage({ starting: true });
  await py.runPythonAsync("import sys; sys.dont_write_bytecode = False; sys.path.insert(0, '/site'); import boot; await boot.start()");
  handle = py.pyimport("boot").handle;
  await save();
  postMessage({ ready: true });
  if (!compiled.length) {
    const files = [], walk = (d) => { for (const n of py.FS.readdir(d)) { if (n === "." || n === "..") continue; const f = `${d}/${n}`; if (py.FS.isDir(py.FS.stat(f).mode)) walk(f); else if (d.endsWith("__pycache__")) files.push([f.slice(1), py.FS.readFile(f)]); } };
    walk("/lib/python3.14"); walk("/site");
    await store("readwrite", (s) => s.put({ tag, files }, "compiled")).catch(() => {});
  }
}
const started = start().catch((e) => { postMessage({ failed: String(e?.message ?? e).trim().split("\n").pop().slice(0, 300) }); throw e; });

let queue = started; // one request at a time, in order
self.onmessage = ({ data: q }) => {
  if ("keep" in q) { queue = queue.then(async () => { slot = q.keep ? KEPT : mine; await store("readwrite", (s) => s.delete(q.keep ? mine : KEPT)).catch(() => {}); await save(); }); return; }
  if (q.clear) { queue = queue.then(async () => { await store("readwrite", (s) => { s.delete(KEPT); return s.delete(mine); }).catch(() => {}); postMessage({ cleared: true }); }); return; }
  queue = queue.then(async () => {
    try {
      const r = await handle(q.method, q.path, q.type, q.body), [status, type, name, body] = r.toJs();
      r.destroy();
      if (q.method !== "GET") await save();
      postMessage({ id: q.id, status, type, name, body }, [body.buffer]);
    } catch { postMessage({ id: q.id, status: 500, type: "application/json", name: "", body: new TextEncoder().encode('{"detail":"The portal had a problem with this step. Try again."}') }); }
  });
};
