// Contrôle du design sur toutes les pages : node verifier-design.mjs <dossier du site> [--pages=regex] [--captures=dossier] [--onglets=3] [--largeurs=320,360] [--lent=600]
// Échoue si, à 390, 768 ou 1440 px : photo recadrée, déformée ou masquée, débordement horizontal, texte trop petit,
// contraste sous AA, zone tactile sous 44 px, saut au chargement, focus invisible, image cassée, erreur console.
// Aucune dépendance : Node 22 ou plus récent, et Chrome.
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, statSync, mkdirSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { join, extname, normalize } from "node:path";
import { tmpdir } from "node:os";

const opt = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith("--")).map(a => a.slice(2).split("=")));
const RACINE = process.argv.slice(2).find(a => !a.startsWith("--")) || ".";
const LARGEURS = opt.largeurs ? opt.largeurs.split(",").map(l => [+l, 850]) : [[390, 844], [768, 1024], [1440, 900]];
const CHROME = process.env.CHROME || ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".avif": "image/avif", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon" };

// les adresses du sitemap, plus les pages publiées qui n'y sont pas (sélection, mentions, 404)
const plan = [...readFileSync(join(RACINE, "sitemap.xml"), "utf8").matchAll(/<loc>https?:\/\/[^/]+([^<]*)/g)].map(m => m[1] || "/");
for (const d of ["", "en/"]) for (const f of readdirSync(join(RACINE, d))) if (f.endsWith(".html")) {
  const u = "/" + d + (f === "index.html" ? "" : f); if (!plan.includes(u)) plan.push(u);
}
const PAGES = plan.filter(u => !opt.pages || new RegExp(opt.pages).test(u));

const serveur = http.createServer(async (q, r) => {
  let f = join(RACINE, normalize(decodeURIComponent(q.url.split("?")[0])));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) { r.writeHead(404); return r.end(); }
  if (opt.lent && f.endsWith(".woff2")) await new Promise(ok => setTimeout(ok, +opt.lent));   // polices lentes : rien ne doit sauter
  r.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream", "Cache-Control": "max-age=600" }); r.end(readFileSync(f));
});
await new Promise(ok => serveur.listen(0, "127.0.0.1", ok));
const BASE = `http://127.0.0.1:${serveur.address().port}`;

const profil = mkdtempSync(join(tmpdir(), "design-"));
const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", "--hide-scrollbars", "--no-first-run", "--disable-gpu", "--no-sandbox", `--user-data-dir=${profil}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const adresse = await new Promise((ok, ko) => { let t = ""; chrome.stderr.on("data", d => { t += d; const m = t.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); chrome.on("exit", () => ko(new Error("Chrome ne démarre pas\n" + t))); });
const ws = new WebSocket(adresse); await new Promise(ok => ws.onopen = ok);
let no = 0; const attente = new Map(), ecoutes = new Map();
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const a = attente.get(m.id); attente.delete(m.id); m.error ? a.ko(new Error(m.error.message)) : a.ok(m.result); }
  else ecoutes.get(m.sessionId)?.(m.method, m.params);
};
const cdp = (method, params = {}, sessionId) => new Promise((ok, ko) => { attente.set(++no, { ok, ko }); ws.send(JSON.stringify({ id: no, method, params, sessionId })); });

// ---------- ce qui est mesuré dans la page ----------
async function charger() {
  await document.fonts.ready;
  document.querySelectorAll("[data-n]").forEach(n => n.textContent = "12");   // cas d'un visiteur qui a déjà choisi des photos
  const imgs = [...document.images]; imgs.forEach(i => i.loading = "eager");
  await Promise.race([Promise.all(imgs.filter(i => i.currentSrc || i.src).map(i => i.decode().catch(() => {}))), new Promise(r => setTimeout(r, 25000))]);
}
function mesurer(largeur) {
  const out = [], vus = new Set();
  const nom = e => { const c = typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).join(".") : ""; return e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + c; };
  const chemin = e => (e.parentElement ? nom(e.parentElement) + ">" : "") + nom(e);
  const dire = (type, e, x) => { const k = type + chemin(e) + x; if (!vus.has(k)) { vus.add(k); out.push([type, chemin(e), String(x)]); } };
  const parents = function* (e) { for (; e; e = e.parentElement) yield e; };
  const visible = e => { const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; if (r.right < 0) return false; for (const p of parents(e)) { const s = getComputedStyle(p); if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false; } return true; };
  const fixe = e => { for (const p of parents(e)) if (["fixed", "sticky"].includes(getComputedStyle(p).position)) return true; return false; };
  const en3d = e => !!e.closest("#m");
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) {
    const c = [...document.querySelectorAll("body *")].find(e => e.getBoundingClientRect().right > de.clientWidth + 1 && !fixe(e)) || document.body;
    dire("débordement", c, de.scrollWidth + " px");
  }
  const tete = document.querySelector("header.nav");
  if (tete && tete.offsetHeight > 120) dire("en-tête sur plus de deux lignes", tete, tete.offsetHeight + " px");
  // photos
  const photos = [...document.images].filter(i => !i.closest("svg"));
  const textes = [], tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; n = tw.nextNode();) if (n.data.trim() && !["SCRIPT", "STYLE", "NOSCRIPT", "OPTION"].includes(n.parentElement.tagName)) textes.push(n);
  const boites = [];
  for (const n of textes) { const e = n.parentElement; if (!visible(e) || fixe(e) || en3d(e)) continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) boites.push([e, r]); }
  for (const b of document.querySelectorAll("main button")) if (visible(b) && !fixe(b)) boites.push([b, b.getBoundingClientRect()]);
  for (const i of photos) {
    if (i.closest(".cache-img")) continue;
    if (!i.currentSrc && !i.src) continue;                       // visite : posée à l'approche
    if (i.complete && !i.naturalWidth) { dire("image cassée", i, i.currentSrc || i.src); continue; }
    if (!visible(i)) continue;
    const s = getComputedStyle(i), r = i.getBoundingClientRect(), fichier = (i.currentSrc || i.src).split("/").pop();
    const w = i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), h = i.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    const vrai = i.naturalWidth / i.naturalHeight, ecart = Math.abs(w / h / vrai - 1), pixels = Math.abs(w - h * vrai);
    if (s.objectFit === "cover" && ecart > .004 && pixels > 1.5) dire("photo recadrée", i, fichier + " " + Math.round(ecart * 100) + " %");
    if (s.objectFit === "fill" && ecart > .015 && pixels > 2) dire("photo déformée", i, fichier + " " + Math.round(ecart * 100) + " %");
    if (en3d(i)) continue;
    if (r.left < -1 || r.right > de.clientWidth + 1) dire("photo recadrée", i, fichier + " sort de l'écran");
    for (const p of parents(i.parentElement)) {
      const q = getComputedStyle(p);
      if (p !== document.body && p !== de && /hidden|clip|auto|scroll/.test(q.overflowX + q.overflowY)) { const b = p.getBoundingClientRect(); if (r.left < b.left - 1.5 || r.right > b.right + 1.5 || r.top < b.top - 1.5 || r.bottom > b.bottom + 1.5) dire("photo recadrée", i, fichier + " coupée par " + nom(p)); }
      for (const pe of ["::before", "::after"]) { const a = getComputedStyle(p, pe); if (a.content !== "none" && a.content !== "normal" && a.position === "absolute" && (a.backgroundImage !== "none" || !/, 0\)$|^transparent/.test(a.backgroundColor)) && p.contains(i) && p.tagName !== "BODY") dire("photo masquée", i, "voile " + nom(p) + pe); }
    }
    for (const [e, b] of boites) if (Math.min(b.right, r.right) - Math.max(b.left, r.left) > 2 && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 2) dire("photo masquée", i, nom(e));
    for (const c of document.querySelectorAll("main canvas")) if (visible(c)) dire("photo masquée", i, "canvas");
  }
  // textes : taille et contraste
  const lire = c => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m[3] ?? 1]; };
  const sur = (a, b) => { const k = a[3]; return [0, 1, 2].map(n => a[n] * k + b[n] * (1 - k)).concat(1); };
  const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const juger = (e, coul, taille, gras, quoi) => {
    const pile = []; let flou = null, op = 1;
    for (const p of parents(e)) { const s = getComputedStyle(p); op *= +s.opacity; if (s.backgroundImage !== "none" && p !== e.closest("select")) flou ??= nom(p); const c = lire(s.backgroundColor); if (c[3]) { pile.push(c); if (c[3] === 1) break; } }
    if (flou) return dire("contraste", e, "fond non uni : " + flou);
    let fond = [255, 255, 255, 1]; for (const c of pile.reverse()) fond = sur(c, fond);
    const c = lire(coul); c[3] *= op; const t = sur(c, fond), a = lum(t.slice(0, 3)), b = lum(fond.slice(0, 3)), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    if (k < (taille >= 24 || (taille >= 18.66 && gras) ? 3 : 4.5)) dire("contraste", e, k.toFixed(2) + quoi);
  };
  for (const n of textes) {
    const e = n.parentElement; if (!visible(e)) continue;
    const s = getComputedStyle(e), t = parseFloat(s.fontSize);
    if (t < 11.99) dire("texte trop petit", e, t + " px");
    else if (t < 15.99 && e.closest("main p, main li, main dd") && !e.closest(".note,.eyebrow,.fil,figcaption,small,button,.btn,.cta,#h,#a")) dire("texte courant sous 16 px", e, t + " px");
    if (!e.closest("[disabled]")) juger(e, s.color, t, +s.fontWeight >= 700, "");
  }
  for (const i of document.querySelectorAll("input[placeholder],textarea[placeholder]")) if (visible(i)) { const s = getComputedStyle(i, "::placeholder"); juger(i, s.color, parseFloat(s.fontSize), false, " (indication)"); }
  // zones tactiles (les liens dans une phrase sont exemptés par WCAG)
  for (const e of document.querySelectorAll("button,summary,select,input:not([type=radio]):not([type=hidden]),textarea,.btn,.cta,header a,footer nav a,.chips label")) {
    if (!visible(e) || e.closest(".miel") || e.matches(".miel,.link") || en3d(e)) continue;
    const r = e.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) dire("zone tactile", e, Math.round(r.width) + " × " + Math.round(r.height));
  }
  return out;
}

const familles = new Set(), echecs = [];
async function controler(session, u) {
  const erreurs = [];
  let charge; const fini = new Promise(ok => charge = ok);
  ecoutes.set(session, (m, p) => {
    if (m === "Page.loadEventFired") charge();
    if (m === "Runtime.exceptionThrown") erreurs.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    if (m === "Runtime.consoleAPICalled" && p.type === "error") erreurs.push(p.args.map(a => a.value || a.description).join(" "));
    if (m === "Log.entryAdded" && p.entry.level === "error") erreurs.push(p.entry.text + " " + (p.entry.url || ""));
    if (m === "Fetch.requestPaused") cdp("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/javascript" }], body: "" }, session).catch(() => {});
  });
  const js = async (f, ...a) => { const r = await cdp("Runtime.evaluate", { expression: `(${f})(${a.map(x => JSON.stringify(x)).join()})`, awaitPromise: true, returnByValue: true }, session); if (r.exceptionDetails) throw new Error(u + " " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  const ecran = ([width, height]) => cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, session);
  await ecran(LARGEURS[0]);
  await cdp("Page.navigate", { url: BASE + u }, session); await Promise.race([fini, new Promise(r => setTimeout(r, 20000))]);
  await js(charger);
  const [saut, quoi] = await js(() => new Promise(ok => {
    let s = 0; const q = [];
    new PerformanceObserver(l => l.getEntries().forEach(e => { s += e.value; for (const x of e.sources) q.push((x.node?.nodeName || "?") + "." + (x.node?.className || "") + " " + [x.previousRect, x.currentRect].map(r => [r.x, r.y, r.width, r.height].map(Math.round)).join(" → ") + " à " + Math.round(e.startTime) + " ms"); })).observe({ type: "layout-shift", buffered: true });
    setTimeout(() => ok([s, q.slice(0, 3).join(" ; ")]), 60);
  }));
  if (saut > .05) echecs.push([u, 390, "saut au chargement", "page", saut.toFixed(3) + " " + quoi]);
  const classe = await js(() => document.body.className);
  for (const l of LARGEURS) {
    await ecran(l); await js(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    if (classe !== "p-visite") await js(charger); else await new Promise(r => setTimeout(r, 1200));
    for (const x of await js(mesurer, l[0])) echecs.push([u, l[0], ...x]);
    if (await js(() => !!document.querySelector("#art"))) {      // la photo reste entière dans chaque cadre
      await js(() => { document.querySelector("#art").dataset.f = "black"; });
      for (const x of await js(mesurer, l[0])) if (x[0].startsWith("photo") || x[0] === "débordement") echecs.push([u, l[0], x[0], x[1], x[2] + " (encadrée)"]);
      await js(() => { document.querySelector("#art").dataset.f = "none"; });
    }
    if (opt.captures) {
      mkdirSync(opt.captures, { recursive: true });
      const h = await js(() => document.documentElement.scrollHeight);
      const { data } = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 70, captureBeyondViewport: classe !== "p-visite", clip: { x: 0, y: 0, width: l[0], height: Math.min(h, 9000), scale: 1 } }, session);
      writeFileSync(join(opt.captures, `${u.replace(/^\/|\.html$/g, "").replace(/\//g, "_") || "accueil"}-${l[0]}.jpg`), Buffer.from(data, "base64"));
    }
  }
  if (!familles.has(classe)) {                                     // une page par gabarit : le focus se voit au clavier
    familles.add(classe);
    for (let k = 0; k < 30; k++) {
      for (const type of ["keyDown", "keyUp"]) await cdp("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, session);
      const x = await js(() => { const e = document.activeElement; if (!e || e === document.body) return null; const c = e.matches(".chips input") ? e.nextElementSibling : e, s = getComputedStyle(c); return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 ? null : e.tagName + "." + e.className; });
      if (x) echecs.push([u, 1440, "focus invisible", x, ""]);
    }
  }
  for (const x of new Set(erreurs)) echecs.push([u, 0, "erreur console", "page", x.slice(0, 200)]);
}

const file = [...PAGES]; let faites = 0; const debut = Date.now();
await Promise.all([...Array(+(opt.onglets || 3))].map(async () => {
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" }), { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  for (const d of ["Page", "Runtime", "Log"]) await cdp(d + ".enable", {}, sessionId);
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, sessionId);
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true }, sessionId);
  await cdp("Fetch.enable", { patterns: ["*goatcounter*", "*zgo.at*", "*formsubmit*"].map(urlPattern => ({ urlPattern })) }, sessionId);
  for (let u; u = file.shift();) {
    try { await controler(sessionId, u); } catch (e) { echecs.push([u, 0, "contrôle impossible", "page", e.message.slice(0, 300)]); }
    faites++;
  }
}));
ws.close(); chrome.kill(); serveur.close(); await new Promise(r => setTimeout(r, 300)); try { rmSync(profil, { recursive: true, force: true }); } catch {}

const par = {}; for (const [u, l, t, e, x] of echecs) { const g = par[t] ??= { n: 0, pages: new Set(), ex: new Map() }; g.n++; g.pages.add(u); const k = `${l} px ${e} ${x}`.replace(/[\w-]+\.(jpg|avif|webp)/, "photo"); g.ex.set(k, (g.ex.get(k) || 0) + 1); }
console.log(`${faites} pages × ${LARGEURS.length} largeurs en ${Math.round((Date.now() - debut) / 1000)} s : ${echecs.length} échec(s)`);
for (const [t, g] of Object.entries(par).sort((a, b) => b[1].n - a[1].n)) { console.log(`\n${t} : ${g.n} sur ${g.pages.size} page(s), ex. ${[...g.pages][0]}`); for (const [k, n] of [...g.ex].sort((a, b) => b[1] - a[1]).slice(0, +(opt.detail || 6))) console.log(`  ${n} × ${k}`); }
if (opt.rapport) writeFileSync(opt.rapport, JSON.stringify(echecs));
process.exit(echecs.length || !faites ? 1 : 0);
