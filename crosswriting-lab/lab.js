(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const store = {
    get: (k) => { try { return localStorage.getItem(`lab.${k}`); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(`lab.${k}`, v); } catch {} },
  };
  const params = new URLSearchParams(location.search);
  const DEFAULT_URLS = { v1: "https://t.contentsquare.net/uxa/c61760b9fc4fa.js" /* same tag as csq/copy.html */, v2: "http://localhost:5173/uxa/web.js" };
  const tag = params.get("tag") || store.get("tag") || "v2";
  const urls = { v1: params.get("v1url") || store.get("url-v1") || DEFAULT_URLS.v1, v2: params.get("v2url") || store.get("url-v2") || DEFAULT_URLS.v2 };
  store.set("tag", tag); store.set("url-v1", urls.v1); store.set("url-v2", urls.v2);
  const tagUrl = urls[tag];
  let enricherRules;
  let discoveredTracker = "";
  const ENDPOINT_KEYS = ["trackerDomain", "ed", "uxaDomain", "tagDomain", "dynamicConfDomain", "settingsFileUri", "tagVerificationDomain", "malkaRecordingDomain", "malkaQuotaServiceDomain", "staticResourceManagerDomain"];
  $("#tracker-host").value = params.get("tracker") || store.get("tracker") || "";
  const spy = window.LabSpy;

  // ---- Header: tag switch ----------------------------------------------------------------------------
  for (const b of document.querySelectorAll("#tagSwitch button")) {
    b.classList.toggle("on", b.dataset.tag === tag);
    b.onclick = () => { store.set("tag", b.dataset.tag); const p = new URLSearchParams(location.search); p.delete("tag"); location.search = p; };
  }
  $("#url-v1").value = urls.v1; $("#url-v2").value = urls.v2;
  $("#apply").onclick = () => { store.set("url-v1", $("#url-v1").value.trim()); store.set("url-v2", $("#url-v2").value.trim()); store.set("tracker", $("#tracker-host").value.trim()); const p = new URLSearchParams(location.search); p.delete("v1url"); p.delete("v2url"); p.delete("tag"); location.search = p; };
  document.title = `Crosswriting lab (${tag})`;

  // ---- Tabs -------------------------------------------------------------------------------------------
  for (const b of document.querySelectorAll(".tabs button")) b.onclick = () => {
    document.querySelectorAll(".tabs button, .pane").forEach((e) => e.classList.remove("on"));
    b.classList.add("on"); $(`#${b.dataset.pane}`).classList.add("on");
  };

  // ---- Logs -------------------------------------------------------------------------------------------
  const stamp = (t) => `${(t / 1000).toFixed(2)}s`;
  const logLine = (entry) => {
    const el = document.createElement("div");
    el.className = `log ${entry.level}`; el.dataset.level = entry.level;
    el.textContent = `${stamp(entry.t)} [${entry.level}] ${entry.text}`;
    return el;
  };
  const logsPass = (entry) => (entry.level === "action" ? $("#logs-act").checked : $("#logs-all").checked) && (!$("#logs-filter").value || `${entry.level} ${entry.text}`.toLowerCase().includes($("#logs-filter").value.toLowerCase()));
  const renderLogs = () => { const list = $("#logs-list"); list.replaceChildren(...spy.logs.filter(logsPass).map(logLine)); list.parentElement.scrollTop = list.parentElement.scrollHeight; };
  const action = (text) => { const entry = { t: performance.now(), level: "action", text }; spy.logs.push(entry); if (logsPass(entry)) $("#logs-list").append(logLine(entry)); };
  $("#logs-clear").onclick = () => { spy.logs.length = 0; renderLogs(); };
  for (const id of ["#logs-all", "#logs-act", "#logs-filter"]) $(id).oninput = renderLogs;

  // ---- Network ----------------------------------------------------------------------------------------
  let selected = null;
  const isTag = (r) => r.kind !== "other" && r.kind !== "script" || /contentsquare|clicktale|heap/i.test(r.host);
  const netPass = (r) => (!$("#net-tag").checked || isTag(r)) && (!$("#net-filter").value || `${r.kind} ${r.host} ${r.path} ${r.url}`.toLowerCase().includes($("#net-filter").value.toLowerCase()));
  const netRow = (r) => {
    const tr = document.createElement("tr");
    tr.className = `req k-${r.kind}${r === selected ? " sel" : ""}`;
    tr.innerHTML = "<td></td><td></td><td></td><td></td><td></td>";
    [stamp(r.t), r.realm, r.method, r.kind, r.path].forEach((v, i) => (tr.children[i].textContent = v));
    tr.title = r.url;
    tr.onclick = () => { selected = r; renderNet(); showDetail(r); };
    return tr;
  };
  const renderNet = () => $("#net-list").replaceChildren(...spy.requests.filter(netPass).map(netRow));
  const showDetail = (r) => {
    const rows = Object.entries(r.q).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("");
    $("#net-detail").innerHTML = `<h4>${esc(r.method)} ${esc(r.url)}</h4><table>${rows}</table>${r.body ? `<details open><summary>Body</summary><pre>${esc(typeof r.body === "string" ? r.body : JSON.stringify(r.body, null, 2))}</pre></details>` : ""}`;
  };
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  $("#net-clear").onclick = () => { spy.requests.length = 0; selected = null; $("#net-detail").innerHTML = ""; renderNet(); };
  $("#net-filter").oninput = renderNet; $("#net-tag").onchange = renderNet;
  spy.listeners.add((type, entry) => {
    if (type === "logs") { if (logsPass(entry)) { $("#logs-list").append(logLine(entry)); } }
    else if (netPass(entry)) $("#net-list").append(netRow(entry));
  });
  renderLogs(); renderNet();

  // ---- Events (the events inside the /v2/events payloads, filterable by type) ---------------------------
  // The event types of the analytics format (numeric `type`, same in v1 and v2).
  const TYPE_NAMES = { 0: "RESIZE", 1: "SCROLL", 2: "MOUSEMOVE", 3: "MOUSEDOWN", 4: "MOUSEUP", 5: "CLICK", 6: "MOUSEOVER", 7: "MOUSEOUT", 10: "CHANGE", 11: "FOCUSIN", 12: "FOCUSOUT", 14: "TAP", 15: "KEYDOWN", 16: "KEYUP", 17: "COMMAND", 19: "PERFORMANCE", 20: "DRAG", 21: "FLICK", 22: "KEYBOARD_NAVIGATION", 23: "ZOOM", 24: "VIEWPORT_SCALE", 25: "TEXT_HIGHLIGHT", 30: "DEAD_CLICK", 31: "DEAD_ZOOM", 32: "PAGE_RELOAD", 33: "THRASHED_CURSOR", 34: "BLANK_PAGE", 35: "EXTERNAL_EVENT", 36: "SUBMIT", 37: "CUSTOM_EVENT" };
  const typeName = (t) => TYPE_NAMES[t] ?? `type ${t}`;
  const events = [];
  const offTypes = new Set(); // types hidden by the chips
  const collect = (value, out) => {
    if (Array.isArray(value)) value.forEach((v) => collect(v, out));
    else if (value && typeof value === "object") {
      if (typeof value.type === "number" && "ts" in value) out.push(value);
      else Object.values(value).forEach((v) => collect(v, out));
    }
  };
  const evtPass = (e) => !offTypes.has(e.event.type) && (!$("#evt-filter").value || JSON.stringify(e.event).toLowerCase().includes($("#evt-filter").value.toLowerCase()));
  const evtRow = (e) => {
    const d = document.createElement("details"); d.className = "evt";
    const s = document.createElement("summary");
    const brief = Object.entries(e.event).filter(([k, v]) => k !== "type" && k !== "ts" && typeof v !== "object").map(([k, v]) => `${k}=${String(v).slice(0, 40)}`).join(" ");
    s.innerHTML = `<span class="n">${esc(typeName(e.event.type))}</span> <span>${esc(stamp(e.t))} ts=${esc(e.event.ts)} ${esc(brief)}</span>`;
    const pre = document.createElement("pre"); pre.textContent = JSON.stringify(e.event, null, 2);
    d.append(s, pre); return d;
  };
  const renderChips = () => {
    const counts = new Map(); for (const e of events) counts.set(e.event.type, (counts.get(e.event.type) ?? 0) + 1);
    $("#evt-chips").replaceChildren(...[...counts].sort((a, b) => a[0] - b[0]).map(([t, n]) => {
      const b = document.createElement("button"); b.className = `chip${offTypes.has(t) ? "" : " on"}`; b.textContent = `${typeName(t)} ${n}`;
      b.onclick = () => { if (offTypes.has(t)) offTypes.delete(t); else offTypes.add(t); renderEvents(); }; return b;
    }));
  };
  const renderEvents = () => { renderChips(); $("#evt-list").replaceChildren(...events.filter(evtPass).map(evtRow)); };
  const addEvents = (req) => { const out = []; collect(req.body, out); for (const event of out) events.push({ t: req.t, event, req }); };
  spy.requests.filter((r) => r.kind === "events").forEach(addEvents);
  spy.listeners.add((type, entry) => { if (type === "requests" && entry.kind === "events") { addEvents(entry); renderChips(); const last = events[events.length - 1]; if (last && evtPass(last)) $("#evt-list").append(evtRow(last)); } });
  $("#evt-clear").onclick = () => { events.length = 0; renderEvents(); };
  $("#evt-filter").oninput = renderEvents;
  $("#evt-all").onclick = () => { offTypes.clear(); renderEvents(); };
  $("#evt-none").onclick = () => { for (const e of events) offTypes.add(e.event.type); renderEvents(); };
  renderEvents();

  // ---- Config -----------------------------------------------------------------------------------------
  const decodeCookie = async (v) => {
    const d = decodeURIComponent(v);
    if (!d.startsWith("c:")) return d;
    try {
      const bytes = Uint8Array.from(atob(d.slice(2)), (c) => c.charCodeAt(0));
      return `(compressed) ${await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()}`;
    } catch { return d; }
  };
  const section = (title, body) => `<details open><summary><b>${esc(title)}</b></summary>${body}</details>`;
  const json = (v) => `<pre>${esc(JSON.stringify(v, (k, x) => (typeof x === "function" ? "[function]" : x), 2) ?? "undefined")}</pre>`;
  let lastConf = "";
  async function renderConf() {
    const cookies = await Promise.all(document.cookie.split("; ").filter(Boolean).map(async (c) => { const i = c.indexOf("="); const k = c.slice(0, i); return [k, await decodeCookie(c.slice(i + 1))]; }));
    const storage = (s) => { try { return Object.fromEntries(Object.keys(s).filter((k) => /cs|heap|uxa/i.test(k) && !k.startsWith("lab.")).map((k) => [k, s.getItem(k)])); } catch { return {}; } };
    const heapFns = window.heap ? Object.keys(window.heap).filter((k) => typeof window.heap[k] === "function") : null;
    const html =
      section("Tag", json({ selected: tag, url: tagUrl, started: Boolean(window.heap && !Array.isArray(window.heap)), "heap.appid": window.heap?.appid, "_uxa length": window._uxa?.length, location: location.href })) +
      section("CS_CONF (project configuration exposed by the tag)", window.CS_CONF ? json(window.CS_CONF) : "<p>No <code>window.CS_CONF</code>. Use “Search the tag script” to read the configuration embedded in the tag file.</p>") +
      section("window.heap functions", json(heapFns)) +
      section("Cookies (decoded)", `<table>${cookies.map(([k, v]) => `<tr><td class="mono">${esc(k)}</td><td class="mono">${esc(v)}</td></tr>`).join("")}</table>`) +
      section("localStorage / sessionStorage (cs, heap, uxa keys)", json({ localStorage: storage(localStorage), sessionStorage: storage(sessionStorage) })) +
      section("Sample eventEnricher for the elements on this page", `<pre id="enricher-sample">loading…</pre>`);
    if (html === lastConf) return;
    lastConf = html;
    const pane = $("#conf"), top = pane.scrollTop;
    const closed = new Set([...document.querySelectorAll("#conf-body > details:not([open])")].map((d) => d.firstChild.textContent));
    const pres = [...document.querySelectorAll("#conf-body pre")].map((p) => p.scrollTop);
    $("#conf-body").innerHTML = html;
    document.querySelectorAll("#conf-body pre").forEach((p, i) => { p.scrollTop = pres[i] ?? 0; });
    for (const d of document.querySelectorAll("#conf-body > details")) if (closed.has(d.firstChild.textContent)) d.open = false;
    pane.scrollTop = top;
    fetch("enricher-config.json").then((r) => r.text()).then((t) => { const e = $("#enricher-sample"); if (e) e.textContent = t; }).catch(() => {});
  }
  $("#conf-refresh").onclick = renderConf;
  $("#conf-fetch").onclick = async () => {
    try {
      const text = await (await nativeFetch(tagUrl)).text();
      const found = [];
      for (const key of ["heapEnvironment", "eventEnricher", "collectHierarchy", "identityEncryptionKey", "paProxyDomainUri", "useHttps", "queryParamControl", "sharedContext", "startMode"]) {
        const re = new RegExp(`["']?${key}["']?\\s*[:=]\\s*(\\{[^{}]*\\}|"[^"]*"|[\\w.]+)`, "g");
        for (const m of text.matchAll(re)) found.push(`${key}: ${m[1].slice(0, 300)}`);
      }
      action(`searched ${tagUrl} (${text.length} chars): ${found.length} config fragments`);
      $("#conf-body").insertAdjacentHTML("afterbegin", section(`Fragments found in the tag script (${found.length})`, `<pre>${esc(found.join("\n") || "nothing matched; the configuration may be minified or stored differently")}</pre>`));
    } catch (e) { action(`could not fetch the tag script (${e.message}); open it in a tab instead`); }
  };
  const nativeFetch = window.fetch.bind(window);
  setInterval(() => { if ($("#conf").classList.contains("on")) renderConf(); }, 3000);
  renderConf();

  // ---- Commands -----------------------------------------------------------------------------------------
  const parse = (kind, v) => {
    if (kind === "json") return v.trim() === "" ? undefined : JSON.parse(v);
    if (kind === "auto") { try { return JSON.parse(v); } catch { return v; } }
    if (kind === "bool") return Boolean(v);
    return v;
  };
  const heapCall = (name) => (...args) => { if (!window.heap?.[name]) throw new Error(`window.heap.${name} is not available`); return window.heap[name](...args); };
  // Each command: the window.heap function, and the _uxa command(s) doing the same (the spec's names).
  const drop = (args) => { const out = [...args]; while (out.length && out[out.length - 1] === undefined) out.pop(); return out; };
  const ACTIONS = [
    { name: "identify", fields: [["identity", "auto", "user@example.com"], ["hash", "bool"]], heap: (i, h) => heapCall("identify")(i, h ? { hash: true } : undefined), uxa: [["identify", (i, h) => drop(["identify", i, h ? { hash: true } : undefined])]] },
    { name: "identifyHashed", fields: [["identity", "auto", "user@example.com"]], heap: heapCall("identifyHashed"), uxa: [["identify (hash: true)", (i) => ["identify", i, { hash: true }]]] },
    { name: "resetIdentity", fields: [], heap: heapCall("resetIdentity"), uxa: [["resetIdentity", () => ["resetIdentity"]]] },
    { name: "getIdentity", fields: [], heap: heapCall("getIdentity"), uxa: [["getIdentity", () => ["getIdentity"]]] },
    { name: "addUserProperties", fields: [["properties", "json", '{"plan":"pro","seats":3}']], heap: heapCall("addUserProperties"), uxa: [["addUserProperties", (p) => ["addUserProperties", p]]] },
    { name: "addEventProperties", fields: [["properties", "json", '{"visit":"yes","tags":["a","b"]}']], heap: heapCall("addEventProperties"), uxa: [["addEventProperties", (p) => ["addEventProperties", p]], ["customProperties:visit:add", (p) => ["customProperties:visit:add", p]]] },
    { name: "removeEventProperty", fields: [["name", "text", "visit"]], heap: heapCall("removeEventProperty"), uxa: [["removeEventProperty", (n) => ["removeEventProperty", n]], ["customProperties:visit:remove", (n) => ["customProperties:visit:remove", n]]] },
    { name: "clearEventProperties", fields: [], heap: heapCall("clearEventProperties"), uxa: [["clearEventProperties", () => ["clearEventProperties"]], ["customProperties:visit:clear", () => ["customProperties:visit:clear"]]] },
    { name: "addPageviewProperties", fields: [["properties", "json", '{"page":"p"}']], heap: heapCall("addPageviewProperties"), uxa: [["addPageviewProperties", (p) => ["addPageviewProperties", p]], ["customProperties:page:add", (p) => ["customProperties:page:add", p]]] },
    { name: "removePageviewProperty", fields: [["name", "text", "page"]], heap: heapCall("removePageviewProperty"), uxa: [["removePageviewProperty", (n) => ["removePageviewProperty", n]], ["customProperties:page:remove", (n) => ["customProperties:page:remove", n]]] },
    { name: "clearPageviewProperties", fields: [], heap: heapCall("clearPageviewProperties"), uxa: [["clearPageviewProperties", () => ["clearPageviewProperties"]], ["customProperties:page:clear", () => ["customProperties:page:clear"]]] },
    { name: "track", fields: [["name", "text", "My event"], ["properties", "json", '{"a":1}'], ["source", "text", ""]],
      heap: (n, p, s) => heapCall("track")(...(s ? [n, p ?? {}, s] : p === undefined ? [n] : [n, p])),
      uxa: [["trackEvent", (n, p, s) => ["trackEvent", Object.fromEntries([["name", n], ["properties", p], ["source", s || undefined]].filter(([, v]) => v !== undefined))]]] },
    { name: "trackPageview", fields: [["url", "text", "/virtual/page?step=2"], ["properties", "json", '{"plan":"pro"}']],
      heap: (u, p) => heapCall("trackPageview")(Object.fromEntries([["url", u || undefined], ["properties", p]].filter(([, v]) => v !== undefined))),
      uxa: [["heap.trackPageview", (u, p) => ["heap.trackPageview", Object.fromEntries([["url", u || undefined], ["properties", p]].filter(([, v]) => v !== undefined))]]] },
    { name: "stopTracking", fields: [["clearState", "bool"]], heap: (c) => heapCall("stopTracking")(c || undefined), uxa: [["optout", () => ["optout"]]] },
    { name: "raw _uxa.push", fields: [["command (JSON array)", "json", '["hidePageTitle"]']], uxa: [["_uxa.push", (cmd) => cmd]] },
  ];
  const presets = [["hidePageTitle"], ["hidePageTitle", "onNextPageviewOnly"], ["resetHidePageTitle"], ["optout"], ["data-collection:stop"], ["data-collection:start"], ["trackPageview", "/legacy/path"]];
  const host = $("#actions");
  for (const a of ACTIONS) {
    const box = document.createElement("div"); box.className = "act";
    box.innerHTML = `<div class="row"><b class="mono">${esc(a.name)}</b></div>`;
    const inputs = a.fields.map(([label, kind, def]) => {
      const wrap = document.createElement("label"); wrap.textContent = label;
      const input = document.createElement("input");
      if (kind === "bool") { input.type = "checkbox"; wrap.prepend(input); } else { input.type = "text"; input.value = def ?? ""; wrap.append(input); }
      box.append(wrap); return [kind, input];
    });
    const readArgs = () => inputs.map(([kind, input]) => parse(kind, kind === "bool" ? input.checked : input.value));
    const row = box.querySelector(".row");
    const button = (label, kind, run) => {
      const b = document.createElement("button"); b.innerHTML = `<small>${kind}</small> ${esc(label)}`; b.className = kind === "window.heap" ? "heap" : "uxa"; b.title = kind;
      b.onclick = () => { try { run(readArgs()); } catch (e) { action(`${a.name} failed: ${e.message}`); console.error(`${a.name}: ${e.message}`); } };
      row.append(b);
    };
    if (a.heap) button(`heap.${a.name}()`, "window.heap", (args) => action(`window.heap.${a.name}(${args.map((x) => JSON.stringify(x)).join(", ")}) → ${JSON.stringify(a.heap(...args))}`));
    for (const [label, build] of a.uxa ?? []) button(label, "_uxa", (args) => { const cmd = build(...args); const r = (window._uxa = window._uxa || []).push(cmd); action(`_uxa.push(${JSON.stringify(cmd)}) → ${JSON.stringify(r)}`); });
    host.append(box);
  }
  const quick = document.createElement("div"); quick.className = "act"; quick.innerHTML = `<div class="row"><b>_uxa presets</b></div>`;
  for (const cmd of presets) { const b = document.createElement("button"); b.textContent = cmd.join(" "); b.onclick = () => { (window._uxa = window._uxa || []).push(cmd); action(`_uxa.push(${JSON.stringify(cmd)})`); }; quick.querySelector(".row").append(b); }
  host.append(quick);

  // ---- Page behaviours ------------------------------------------------------------------------------------
  const originalTitle = document.title;
  $("#nav-push").onclick = () => { history.pushState({}, "", "?virtual=push" + location.hash); action("history.pushState ?virtual=push"); };
  $("#nav-replace").onclick = () => { history.replaceState({}, "", "?q=1"); action("history.replaceState ?q=1"); };
  $("#nav-hash").onclick = () => { location.hash = `#h${Date.now() % 1000}`; };
  $("#title-long").onclick = () => { document.title = "T".repeat(400); action("document.title set to 400 characters"); };
  $("#title-reset").onclick = () => { document.title = originalTitle; action("document.title restored"); };
  const shadowHost = $("#ign-host");
  const root = shadowHost.attachShadow({ mode: "open" });
  root.innerHTML = `<button id="ign-shadow">inside shadow root of a heap-ignore host</button>`;
  for (const id of ["btn-plain", "ign-plain"]) $(`#${id}`)?.addEventListener("click", () => console.log(`clicked #${id}`));
  addEventListener("click", (e) => { const t = e.composedPath()[0]; if (t?.id) action(`click on #${t.id}${e.isTrusted ? "" : " (synthetic)"}`); }, true);

  // ---- Load the tag -------------------------------------------------------------------------------------------
  if (!tagUrl) {
    $("#status").textContent = `No ${tag} URL: fill it in above and press Apply.`;
  } else {
    // Same pre-load commands as csq/copy.html (custom variables of each scope, setPath), for both tags.
    const q = (window._uxa = window._uxa || []);
    q.push(["setCustomVariable", 1, "cvar_default_test", "cvalue"]);
    q.push(["setCustomVariable", 2, "cvar_page_test", "cvalue", "page"]);
    q.push(["setCustomVariable", 3, "cvar_nextPageOnly_test", "cvalue", "nextPageOnly"]);
    q.push(["setCustomVariable", 4, "cvar_visit_test", "cvalue", "visit"]);
    q.push(["setPath", location.pathname + location.hash.replace("#", "?__")]);
    const loadTag = () => {
    const script = document.createElement("script");
    script.async = true; script.src = tagUrl;
    script.onload = () => {
      if (tag === "v1") {
        // The v1 loader defines CS_CONF, then fetches the real tag, which reads it when it runs: add the rules in between.
        if (window.CS_CONF) { window.CS_CONF.eventEnricher = enricherRules; action("eventEnricher added to the v1 CS_CONF"); }
        else console.error("v1: CS_CONF not defined after the loader, eventEnricher not added");
      }
      $("#status").textContent = `${tag} loaded`; action(`tag script loaded: ${tagUrl}`); };
    script.onerror = () => { $("#status").textContent = `${tag} failed to load`; console.error(`tag script failed to load: ${tagUrl}`); };
    document.head.append(script);
    $("#status").textContent = `Loading ${tag}…`;
    };
    const start = () => {
    if (tag === "v2") {
      // v1 carries its project configuration (CS_CONF) in the tag file. The local v2 tag has a test
      // default instead, so give it the same configuration (project-config.json, a copy of the one in
      // https://t.contentsquare.net/uxa/c61760b9fc4fa.js, with the test-only keys set to null).
      // CS_CONF is read over the default configuration. Not set for v1: it would make v1 skip itself.
      const discover = nativeFetch(tagUrl).then((r) => r.text()).then((text) => { discoveredTracker = /tracker\.localhost:\d+/.exec(text)?.[0] ?? ""; }).catch(() => {});
      discover.then(() => fetch("project-config.json")).then((r) => r.json()).then((conf) => {
          // Endpoints stay the dev server's (its fake tracker): drop the project's own, so the tag's defaults apply.
          for (const key of ENDPOINT_KEYS) delete conf[key];
          // The dev server bakes the fake tracker's address (tracker.localhost:<port>) into the tag: read it from the script.
          const typed = $("#tracker-host").value.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
          const host = typed || discoveredTracker;
          if (host) conf.paProxyDomainUri = host; else delete conf.paProxyDomainUri;
          conf.eventEnricher = enricherRules;
          window.CS_CONF = conf;
          action(`CS_CONF set from project-config.json (project c61760b9fc4fa), endpoints left to the fake tracker${host ? `, identity requests to ${host}` : " (no fake tracker found in the tag script and none typed: identity requests use the default host, the real one)"}, eventEnricher added`);
        })
        .catch((e) => console.error(`project-config.json not loaded: ${e.message}`)).finally(loadTag);
    } else loadTag();
    };
    fetch("enricher-config.json").then((r) => r.json()).then((rules) => { enricherRules = rules; }).catch((e) => console.error(`enricher-config.json not loaded: ${e.message}`)).finally(start);
  }
})();
