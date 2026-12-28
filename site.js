(function () {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = "am-selection";
  let sel = [];
  const lire = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return sel; } };
  const ecrire = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  sel = lire();

  function maj() {
    $$("[data-n]").forEach(n => n.textContent = sel.length || "");
    $$(".fav").forEach(b => b.setAttribute("aria-pressed", sel.includes(b.dataset.id)));
    $$("[data-fav]").forEach(b => b.textContent = sel.includes(b.dataset.fav) ? b.dataset.on : b.dataset.off);
    rendre();
  }
  function basculer(id) { sel = lire(); sel = sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]; ecrire(sel); maj(); }

  document.addEventListener("click", ev => {
    const f = ev.target.closest(".fav,[data-fav]");
    if (f) { basculer(f.dataset.id || f.dataset.fav); return; }
    const c = ev.target.closest("[data-copy]");
    if (c && navigator.clipboard) navigator.clipboard.writeText(c.dataset.copy).then(() => { c.textContent = c.id === "sel-copy" ? (document.body.dataset.lang === "en" ? "✓ List copied" : "✓ Liste copiée") : "✓ " + c.dataset.copy; });
    $$(".pro[open]").forEach(d => { if (!d.contains(ev.target)) d.open = false; });
  });

  const relire = () => { sel = lire(); maj(); };
  addEventListener("pageshow", ev => { if (ev.persisted) relire(); });
  addEventListener("storage", ev => { if (ev.key === KEY) relire(); });
  document.addEventListener("keydown", ev => {
    const d = ev.key === "Escape" && $(".pro[open]");
    if (d) { d.open = false; $("summary", d).focus(); }
  });

  // Filtres : couleur, série, format et recherche, combinés
  const barre = $("[data-filters]");
  if (barre) {
    const q = $("#q", barre), cartes = $$("#oeuvres figure"), menus = $$("[data-filtre]", barre);
    const norm = x => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").replace(/-/g, " ").toLowerCase();
    const filtrer = () => {
      const t = norm(q.value.trim());
      let n = 0;
      cartes.forEach(c => {
        const de = { ton: c.closest("[data-ton]").dataset.ton, serie: c.dataset.serie, f: c.dataset.f };
        const ok = menus.every(m => !m.value || de[m.dataset.filtre] === m.value) && (!t || norm(c.dataset.q + " " + $(".fav", c).dataset.id).includes(t));
        c.hidden = !ok; if (ok) n++;
      });
      $$("[data-ton]").forEach(g => { g.hidden = !$("figure:not([hidden])", g); });
      $("[data-vide]").hidden = n > 0; $("[data-compte]").textContent = n;
    };
    barre.addEventListener("change", filtrer);
    q.addEventListener("input", filtrer);
    filtrer();
  }

  // Finition : aperçu du cadre et e-mail pré-rempli
  const fin = $("[data-devis]");
  if (fin) fin.addEventListener("change", ev => {
    $("#art").dataset.f = ev.target.dataset.fr;
    $$("[data-cta], .dock a").forEach(a => {
      const u = new URL(a.href, location.href); u.searchParams.set("fin", ev.target.dataset.fr); a.href = u.pathname + u.search;
    });
  });

  // Formulaire de devis
  const form = $("#devis");
  if (form) {
    const p = new URLSearchParams(location.search);
    form.images.value = p.get("ref") || p.get("images") || "";
    for (const [champ, cle] of [["finition", "fin"], ["lieu", "lieu"]]) {
      const o = [...form[champ].options].find(o => o.dataset.k === p.get(cle)); if (o) o.selected = true;
    }
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(form)), bouton = $("button[type=submit]", form), texte = bouton.textContent;
      if (d._honey) return;
      const sujet = (/^test\b/i.test(d.nom) ? "[TEST] " : "") + form.dataset.sujet + " : " + d.nom;
      bouton.disabled = true; bouton.textContent = form.dataset.envoi; $("#devis-ko").hidden = true;
      const echec = () => {
        const corps = Object.entries(d).filter(([k, v]) => k[0] !== "_" && v).map(([k, v]) => k + " : " + v).join("\n");
        $("#devis-mail").href = "mailto:" + form.dataset.mail + "?subject=" + encodeURIComponent(sujet) + "&body=" + encodeURIComponent(corps);
        $("#devis-ko").hidden = false; bouton.disabled = false; bouton.textContent = texte;
      };
      fetch("https://formsubmit.co/ajax/" + form.dataset.cible, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined, // sans réponse : lien e-mail de secours
        body: JSON.stringify({ ...d, _subject: sujet, _template: "table", _captcha: "false" })
      }).then(r => r.json()).then(r => {
        if (String(r.success) !== "true") throw new Error();
        form.hidden = true; $("#devis-ok").hidden = false;
      }).catch(echec);
    });
  }

  // Agrandissement
  const zoom = $("#zoom");
  if (zoom) {
    const img = $("#art img");
    const ouvrir = () => {
      const d = document.createElement("div"); d.id = "lb"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", img.alt);
      d.innerHTML = '<img alt=""><button class="btn" type="button">✕</button>'; d.style.setProperty("--r", img.naturalWidth / img.naturalHeight);
      const grand = d.firstChild; grand.alt = img.alt; grand.src = (img.currentSrc || img.src).replace("-1000.", ".");
      $("button", d).setAttribute("aria-label", document.body.dataset.lang === "en" ? "Close" : "Fermer");
      const fermer = () => { d.remove(); document.documentElement.style.overflow = ""; removeEventListener("keydown", touche); zoom.focus(); };
      const touche = e => { if (e.key === "Escape") fermer(); else if (e.key === "Tab") { e.preventDefault(); $("button", d).focus(); } };
      d.onclick = fermer; addEventListener("keydown", touche); document.documentElement.style.overflow = "hidden"; document.body.append(d); $("button", d).focus();
    };
    zoom.onclick = ouvrir; img.style.cursor = "zoom-in"; img.onclick = ouvrir;
  }

  // Page « Ma sélection »
  function rendre() {
    const data = $("#sel-data"); if (!data) return;
    const { conf, w } = JSON.parse(data.textContent);
    const ids = sel.filter(i => w[i]), grille = $("#sel");
    grille.textContent = "";
    ids.forEach(i => {
      const f = document.createElement("figure"), a = document.createElement("a"), img = new Image(), c = document.createElement("figcaption"), b = document.createElement("button");
      a.href = w[i].u; img.src = w[i].s; img.alt = w[i].t; c.textContent = w[i].t + " (" + i + ")";
      b.className = "fav"; b.dataset.id = i; b.setAttribute("aria-pressed", "true"); b.setAttribute("aria-label", conf.retirer + (document.body.dataset.lang === "en" ? ": " : " : ") + w[i].t); b.textContent = "✕";
      f.style.setProperty("--r", w[i].r); a.append(img, c); f.append(a, b); grille.append(f);
    });
    $("#sel-vide").hidden = ids.length > 0; $("#sel-actions").hidden = !ids.length;
    const liste = ids.map(i => "- " + w[i].t + " (" + i + ")");
    $("#sel-cta").href = conf.devis + "?images=" + encodeURIComponent(liste.join("\n"));
    $("#sel-copy").dataset.copy = liste.join("\n");
  }

  // Le menu se range à la descente sur petit écran
  const nav = $("header.nav");
  if (nav) {
    let avant = scrollY;
    addEventListener("scroll", () => {
      const y = scrollY;
      nav.classList.toggle("off", y > avant && y > 160 && !$(".pro[open]"));
      avant = y;
    }, { passive: true });
  }

  // Petit écran : la barre « devis » prend le relais quand l'en-tête est rangé et qu'aucun autre bouton « devis » n'est visible
  const dock = $(".dock");
  if (dock && nav && "IntersectionObserver" in window) {
    const vus = new Set(), voir = () => dock.classList.toggle("cache", vus.size > 0 || !nav.classList.contains("off"));
    const veille = new IntersectionObserver(es => { es.forEach(x => x.isIntersecting ? vus.add(x.target) : vus.delete(x.target)); voir(); });
    $$("main .cta, footer .cta").forEach(x => veille.observe(x));
    addEventListener("scroll", voir, { passive: true });
  }

  // Salle simulée : les boutons changent le format et le cadre
  $$(".echelle").forEach(sec => {
    const salle = sec.querySelector(".salle");
    sec.querySelector(".reglages").addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if (!b) return;
      [...b.parentNode.children].forEach(x => x.classList.toggle("on", x === b));
      salle.style.setProperty(b.parentNode.dataset.p, b.dataset.v);
      if (b.parentNode.dataset.p === "--l") salle.classList.toggle("pres", !!b.dataset.pres);
    });
  });

  const partage = new URLSearchParams(location.search).get("s");
  if (partage) { sel = [...new Set([...sel, ...partage.split(",").filter(x => /^[A-Z]\d{4}$/.test(x))])]; ecrire(sel); history.replaceState(null, "", location.pathname); }
  maj();

  // Pages préparées au survol
  if (HTMLScriptElement.supports?.("speculationrules")) {
    const r = document.createElement("script"); r.type = "speculationrules";
    r.textContent = JSON.stringify({ prefetch: [{ where: { href_matches: "/*" }, eagerness: "moderate" }] }); document.head.append(r);
  }
})();
