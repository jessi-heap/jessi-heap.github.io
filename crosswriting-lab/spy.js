/* Loaded synchronously in <head>, before the tag: records console output, errors and network calls
   (page realm and, through a wrapper, the tag's worker) into window.LabSpy. */
(() => {
  const spy = (window.LabSpy = { logs: [], requests: [], listeners: new Set(), channel: new BroadcastChannel("crosswriting-lab") });
  const emit = (type, entry) => { spy[type].push(entry); for (const l of spy.listeners) l(type, entry); };
  const now = () => performance.now();
  const stringify = (v) => {
    if (typeof v === "string") return v;
    if (v instanceof Error) return `${v.name}: ${v.message}`;
    try { return JSON.stringify(v); } catch { return String(v); }
  };

  for (const level of ["log", "info", "warn", "error", "debug"]) {
    const original = console[level].bind(console);
    console[level] = (...args) => { emit("logs", { t: now(), level, text: args.map(stringify).join(" ") }); original(...args); };
  }
  addEventListener("error", (e) => emit("logs", { t: now(), level: "error", text: `Uncaught: ${e.message} (${e.filename}:${e.lineno})` }));
  addEventListener("unhandledrejection", (e) => emit("logs", { t: now(), level: "error", text: `Unhandled rejection: ${stringify(e.reason)}` }));

  const kindOf = (p) => /identify_v3$/.test(p) ? "identify" : /add_user_properties_v3$/.test(p) ? "userprops" : /\/pageview$/.test(p) ? "pageview" : /\/v2\/events$/.test(p) ? "events" : /\.(js|map)$/.test(p) ? "script" : "other";
  async function gunzipBase64(text) {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  async function decode(q, raw) {
    if (typeof raw !== "string" || !raw) return null;
    try { return JSON.parse(q.ct === "2" ? await gunzipBase64(raw) : raw); } catch { return raw.length > 400 ? `${raw.slice(0, 400)}…` : raw; }
  }
  async function record(m) {
    let url; try { url = new URL(m.url, location.href); } catch { return; }
    const q = Object.fromEntries(url.searchParams);
    const entry = { t: m.t ?? now(), realm: m.realm, method: m.method, kind: kindOf(url.pathname), url: url.href, host: url.host, path: url.pathname, q, body: await decode(q, m.body) };
    emit("requests", entry);
  }
  spy.channel.onmessage = (e) => void record(e.data);
  const report = (realm, method, url, body) => void record({ realm, method, url: String(url), body: typeof body === "string" ? body : null, t: now() });

  // Patches the network entry points of a window. The tag also reads the natives of a pristine same-origin
  // iframe (to avoid the page's patches), so every iframe window is patched when its contentWindow is read.
  const patched = new WeakSet();
  function install(win) {
    if (patched.has(win)) return;
    patched.add(win);
    const nativeFetch = win.fetch;
    win.fetch = function (input, init) { report("page", init?.method ?? input?.method ?? "GET", input?.url ?? input, init?.body); return nativeFetch.apply(this, arguments); };
    const open = win.XMLHttpRequest.prototype.open, send = win.XMLHttpRequest.prototype.send;
    win.XMLHttpRequest.prototype.open = function (method, url) { this.__lab = { method, url }; return open.apply(this, arguments); };
    win.XMLHttpRequest.prototype.send = function (body) { if (this.__lab) report("page", this.__lab.method, this.__lab.url, body); return send.apply(this, arguments); };
    if (win.navigator.sendBeacon) { const b = win.navigator.sendBeacon.bind(win.navigator); win.navigator.sendBeacon = (u, d) => { report("page", "BEACON", u, d); return b(u, d); }; }
    const desc = Object.getOwnPropertyDescriptor(win.HTMLImageElement.prototype, "src");
    Object.defineProperty(win.HTMLImageElement.prototype, "src", { ...desc, set(v) { report("page", "IMG", v, null); desc.set.call(this, v); } });
    const setAttribute = win.Element.prototype.setAttribute;
    win.Element.prototype.setAttribute = function (n, v) { if (this instanceof win.HTMLImageElement && n === "src") report("page", "IMG", v, null); return setAttribute.apply(this, arguments); };
  }
  install(window);
  const cw = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
  Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", { ...cw, get() { const w = cw.get.call(this); if (w) { try { install(w); } catch {} } return w; } });
  const cd = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentDocument");
  Object.defineProperty(HTMLIFrameElement.prototype, "contentDocument", { ...cd, get() { const d = cd.get.call(this); if (d?.defaultView) { try { install(d.defaultView); } catch {} } return d; } });

  function workerSpy() {
    const bc = new BroadcastChannel("crosswriting-lab");
    const send = (method, url, body) => { try { bc.postMessage({ realm: "worker", method, url: String(url), body: typeof body === "string" ? body : null }); } catch {} };
    const f = self.fetch; self.fetch = function (i, init) { send(init?.method ?? "GET", i?.url ?? i, init?.body); return f.apply(this, arguments); };
    if (self.XMLHttpRequest) {
      const o = XMLHttpRequest.prototype.open, s = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (m, u) { this.__lab = { m, u }; return o.apply(this, arguments); };
      XMLHttpRequest.prototype.send = function (b) { if (this.__lab) send(this.__lab.m, this.__lab.u, b); return s.apply(this, arguments); };
    }
    if (self.navigator?.sendBeacon) { const b = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => { send("BEACON", u, d); return b(u, d); }; }
  }
  const NativeWorker = window.Worker;
  window.Worker = function (url, options) {
    const abs = new URL(url, location.href).href;
    const code = `(${workerSpy})();${options?.type === "module" ? `await import(${JSON.stringify(abs)});` : `importScripts(${JSON.stringify(abs)});`}`;
    return new NativeWorker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })), options);
  };
  window.Worker.prototype = NativeWorker.prototype;
})();
