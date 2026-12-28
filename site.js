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

  // Filtres de l'accueil
  const barre = $("[data-filters]");
  if (barre) {
    let k = "all";
    const q = $("#q", barre), cartes = $$("#oeuvres figure");
    const norm = x => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").replace(/-/g, " ").toLowerCase();
    $$("button", barre).forEach(x => x.setAttribute("aria-pressed", x.classList.contains("on")));
    const filtrer = () => {
      const t = norm(q.value.trim());
      let n = 0;
      cartes.forEach(c => {
        const ok = (k === "all" || c.closest("[data-ton]").dataset.ton === k || c.dataset.serie === k || c.dataset.f === k) && (!t || norm(c.dataset.q + " " + $(".fav", c).dataset.id).includes(t));
        c.hidden = !ok; if (ok) n++;
      });
      $$("[data-ton]").forEach(g => { g.hidden = !$("figure:not([hidden])", g); });
      $("[data-vide]").hidden = n > 0;
    };
    barre.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b) return;
      k = b.dataset.k; $$("button", barre).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }); filtrer();
    });
    q.addEventListener("input", filtrer);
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
      d.innerHTML = '<img alt=""><button class="btn" type="button">✕</button>';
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
      a.append(img, c); f.append(a, b); grille.append(f);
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

  // Visite en plein écran
  const visite = $("#visite");
  if (visite) visite.onclick = () => {
    const images = JSON.parse(visite.dataset.images), en = document.body.dataset.lang === "en";
    const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const d = document.createElement("div"); d.id = "tour"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", visite.textContent);
    d.innerHTML = '<img alt=""><p><a></a></p><div><button type="button" data-d="-1">←</button><button type="button" data-p></button><button type="button" data-d="1">→</button><button type="button" data-x>✕</button></div>';
    const img = $("img", d), lien = $("a", d), pause = $("[data-p]", d);
    let n = 0, minuterie = null;
    const montrer = () => {
      const x = images[n];
      img.classList.remove("vu"); void img.offsetWidth; img.src = x.s; img.alt = x.t; img.classList.add("vu"); lien.href = x.u; lien.textContent = x.t;
      new Image().src = images[(n + 1) % images.length].s;
    };
    const aller = k => { n = (n + k + images.length) % images.length; montrer(); };
    const jouer = oui => {
      clearInterval(minuterie); minuterie = oui ? setInterval(() => aller(1), 6000) : null;
      pause.textContent = oui ? "❚❚" : "▶"; pause.setAttribute("aria-label", oui ? "Pause" : (en ? "Play" : "Lecture"));
    };
    const fermer = () => { jouer(false); d.remove(); document.documentElement.style.overflow = ""; removeEventListener("keydown", touche); visite.focus(); };
    const touche = e => {
      if (e.key === "Escape") fermer();
      else if (e.key === "ArrowRight") { jouer(false); aller(1); }
      else if (e.key === "ArrowLeft") { jouer(false); aller(-1); }
      else if (e.key === "Tab") {
        const f = $$("a,button", d), k = f.indexOf(document.activeElement);
        e.preventDefault(); f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    };
    $$("[data-d]", d).forEach(b => { b.setAttribute("aria-label", b.dataset.d === "1" ? (en ? "Next" : "Suivante") : (en ? "Previous" : "Précédente")); b.onclick = () => { jouer(false); aller(+b.dataset.d); }; });
    $("[data-x]", d).setAttribute("aria-label", en ? "Close" : "Fermer"); $("[data-x]", d).onclick = fermer;
    pause.onclick = () => jouer(!minuterie);
    let x0 = null;
    d.addEventListener("touchstart", e => x0 = e.touches[0].clientX, { passive: true });
    d.addEventListener("touchend", e => { const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) { jouer(false); aller(dx < 0 ? 1 : -1); } });
    addEventListener("keydown", touche); document.documentElement.style.overflow = "hidden"; document.body.append(d);
    montrer(); jouer(!calme); pause.focus();
  };

  // La barre « devis » s'efface quand un autre bouton « devis » est déjà à l'écran
  const dock = $(".dock");
  if (dock && "IntersectionObserver" in window) {
    const vus = new Set();
    const veille = new IntersectionObserver(es => {
      es.forEach(x => x.isIntersecting ? vus.add(x.target) : vus.delete(x.target));
      dock.classList.toggle("cache", vus.size > 0);
    });
    $$("main .cta").forEach(x => veille.observe(x));
  }

  // Salle simulée : la pièce suit la souris, les boutons changent le format et le cadre
  $$(".echelle").forEach(sec => {
    const salle = sec.querySelector(".salle");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const tourne = (x, y) => { salle.style.setProperty("--ry", x); salle.style.setProperty("--rx", y); };
      salle.addEventListener("pointermove", ev => {
        const r = salle.getBoundingClientRect();
        tourne(((ev.clientX - r.left) / r.width - .5) * 9, -((ev.clientY - r.top) / r.height - .5) * 4);
      });
      salle.addEventListener("pointerleave", () => tourne(0, 0));
    }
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
})();
