// In-memory stand-in for firebase/database, for tests/regressionsStartupCoverage:
// a tree, refs by path, get/set/update/remove/onValue/runTransaction/
// serverTimestamp, a pluggable "rules" check so a write can be refused the
// way the deployed database refuses it, per-path delays (late responses, in
// any order), and an offline switch (every read and write fails as the SDK
// fails without a connection). Derived from the MR-84 replay harness.
export const control = {
  tree: {},
  /** (path, newValueAtPath, oldValueAtPath, uid) => true | false */
  allow: () => true,
  /** (path) => true | false: a read the rules refuse. */
  allowRead: null,
  uid: () => "owner",
  log: [],
  /** Default delay of every response, ms. */
  latencyMs: 0,
  /** (path, op) => ms: the delay for one response (overrides latencyMs). */
  latencyOf: null,
  /** No connection: reads and writes reject, listeners never fire. */
  offline: false,
  /** (path) => true: a transaction on this path throws (a network error mid-write). */
  failTransaction: null,
  reset() {
    this.tree = {};
    this.allow = () => true;
    this.allowRead = null;
    this.uid = () => "owner";
    this.log = [];
    this.latencyMs = 0;
    this.latencyOf = null;
    this.offline = false;
    this.failTransaction = null;
    listeners.clear();
  },
};
const SV = { ".sv": "timestamp" };
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const parts = (path) => String(path || "").split("/").filter(Boolean);
const read = (path) => {
  let node = control.tree;
  for (const p of parts(path)) {
    if (node === null || typeof node !== "object" || !(p in node)) return null;
    node = node[p];
  }
  return node === undefined ? null : node;
};
const resolveSV = (v, now) => {
  if (v && typeof v === "object") {
    if (v[".sv"] === "timestamp") return now;
    const out = Array.isArray(v) ? [] : {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = resolveSV(x, now);
    return out;
  }
  return v;
};
const prune = (v) => {
  if (v && typeof v === "object") {
    for (const k of Object.keys(v)) {
      v[k] = prune(v[k]);
      if (v[k] === null || v[k] === undefined || (typeof v[k] === "object" && Object.keys(v[k]).length === 0)) delete v[k];
    }
  }
  return v;
};
const write = (path, value) => {
  const ps = parts(path);
  if (ps.length === 0) { control.tree = value ?? {}; return; }
  let node = control.tree;
  for (const p of ps.slice(0, -1)) {
    if (!node[p] || typeof node[p] !== "object") node[p] = {};
    node = node[p];
  }
  const last = ps[ps.length - 1];
  if (value === null || value === undefined) delete node[last];
  else node[last] = value;
  prune(control.tree);
};
const listeners = new Set();
const delayOf = (path, op) => (control.latencyOf ? control.latencyOf(path, op) ?? control.latencyMs : control.latencyMs);
const notify = () => {
  if (control.offline) return;
  for (const l of [...listeners]) {
    const v = read(l.path);
    const s = JSON.stringify(v);
    if (s !== l.last) { l.last = s; setTimeout(() => l.cb(snap(l.path, clone(v))), delayOf(l.path, "listen")); }
  }
};
const deny = () => Object.assign(new Error("PERMISSION_DENIED: Permission denied"), { code: "PERMISSION_DENIED" });
const unreachable = () => Object.assign(new Error("Client is offline."), { code: "unavailable" });
const delay = (path, op) => new Promise((r) => setTimeout(r, delayOf(path, op)));
const snap = (path, v) => ({
  key: parts(path).slice(-1)[0] ?? null,
  val: () => clone(v),
  exists: () => v !== null && v !== undefined,
  forEach: (cb) => {
    if (v && typeof v === "object") for (const k of Object.keys(v)) { if (cb(snap(`${path}/${k}`, v[k])) === true) break; }
    return false;
  },
});
export const getDatabase = () => ({});
export const ref = (_db, path) => ({ path: parts(path).join("/") });
export const serverTimestamp = () => SV;
export const get = async (r) => {
  await delay(r.path, "get");
  if (control.offline) throw unreachable();
  if (control.allowRead && !control.allowRead(r.path)) throw deny();
  control.log.push({ op: "get", path: r.path });
  return snap(r.path, clone(read(r.path)));
};
const doSet = (path, value) => {
  if (control.offline) throw unreachable();
  const now = Date.now();
  const next = resolveSV(clone(value), now);
  const before = clone(read(path));
  if (!control.allow(path, next, before, control.uid())) { control.log.push({ op: "denied", path }); throw deny(); }
  control.log.push({ op: "set", path });
  write(path, next);
  notify();
};
export const set = async (r, value) => { await delay(r.path, "set"); doSet(r.path, value); };
export const update = async (r, values) => {
  await delay(r.path, "update");
  for (const [k, v] of Object.entries(values)) doSet(`${r.path}/${k}`, v);
};
export const remove = async (r) => { await delay(r.path, "remove"); doSet(r.path, null); };
export const push = (r) => ({ path: `${r.path}/k${Math.random().toString(36).slice(2, 10)}`, key: "k" });
export const onValue = (r, cb, _err) => {
  if (control.allowRead && !control.allowRead(r.path)) { setTimeout(() => _err && _err(deny()), 0); return () => {}; }
  const l = { path: r.path, cb, last: undefined };
  listeners.add(l);
  l.last = JSON.stringify(read(r.path));
  if (!control.offline) setTimeout(() => cb(snap(r.path, clone(read(r.path)))), delayOf(r.path, "listen"));
  return () => listeners.delete(l);
};
export const off = () => {};
export const runTransaction = async (r, fn) => {
  await delay(r.path, "transaction");
  if (control.offline) throw unreachable();
  if (control.failTransaction && control.failTransaction(r.path)) { control.log.push({ op: "transaction-error", path: r.path }); throw unreachable(); }
  const current = clone(read(r.path));
  const next = fn(current);
  if (next === undefined) return { committed: false, snapshot: snap(r.path, current) };
  doSet(r.path, next);
  return { committed: true, snapshot: snap(r.path, clone(read(r.path))) };
};
export const query = (r) => r;
export const orderByChild = () => ({});
export const equalTo = () => ({});
export const limitToLast = () => ({});
export const child = (r, p) => ({ path: `${r.path}/${p}` });
