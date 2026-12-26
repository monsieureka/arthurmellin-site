(function () {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const KEY = "am-selection";
  const lire = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  const ecrire = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  let sel = lire();

  function maj() {
    $$("[data-n]").forEach(n => n.textContent = sel.length || "");
    $$(".fav").forEach(b => b.setAttribute("aria-pressed", sel.includes(b.dataset.id)));
    $$("[data-fav]").forEach(b => b.textContent = sel.includes(b.dataset.fav) ? b.dataset.on : b.dataset.off);
    rendre();
  }
  function basculer(id) { sel = sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id]; ecrire(sel); maj(); }

  document.addEventListener("click", ev => {
    const f = ev.target.closest(".fav,[data-fav]");
    if (f) { basculer(f.dataset.id || f.dataset.fav); return; }
    const c = ev.target.closest("[data-copy]");
    if (c && navigator.clipboard) navigator.clipboard.writeText(c.dataset.copy).then(() => { c.textContent = c.id === "sel-copy" ? (document.body.dataset.lang === "en" ? "✓ List copied" : "✓ Liste copiée") : "✓ " + c.dataset.copy; });
    $$(".pro[open]").forEach(d => { if (!d.contains(ev.target)) d.open = false; });
  });

  // Filtres de l'accueil
  const barre = $("[data-filters]");
  if (barre) {
    let k = "all";
    const q = $("#q", barre), cartes = $$("#oeuvres figure");
    const filtrer = () => {
      const t = q.value.trim().toLowerCase();
      let n = 0;
      cartes.forEach(c => {
        const ok = (k === "all" || c.dataset.serie === k || c.dataset.f === k) && (!t || c.dataset.q.includes(t));
        c.hidden = !ok; if (ok) n++;
      });
      $("[data-vide]").hidden = n > 0;
    };
    barre.addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b) return;
      k = b.dataset.k; $$("button", barre).forEach(x => x.classList.toggle("on", x === b)); filtrer();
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
      const d = document.createElement("div"); d.id = "lb"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
      d.innerHTML = '<img alt=""><button class="btn" aria-label="✕">✕</button>';
      d.firstChild.src = img.currentSrc || img.src; d.firstChild.alt = img.alt;
      const fermer = () => { d.remove(); removeEventListener("keydown", touche); zoom.focus(); };
      const touche = e => { if (e.key === "Escape") fermer(); };
      d.onclick = fermer; addEventListener("keydown", touche); document.body.append(d); $("button", d).focus();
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
      b.className = "fav"; b.dataset.id = i; b.setAttribute("aria-pressed", "true"); b.setAttribute("aria-label", conf.retirer + " : " + w[i].t); b.textContent = "✕";
      a.append(img, c); f.append(a, b); grille.append(f);
    });
    $("#sel-vide").hidden = ids.length > 0; $("#sel-actions").hidden = !ids.length;
    const liste = ids.map(i => "- " + w[i].t + " (" + i + ")");
    $("#sel-cta").href = conf.devis + "?images=" + encodeURIComponent(liste.join("\n"));
    $("#sel-copy").dataset.copy = liste.join("\n");
  }

  const partage = new URLSearchParams(location.search).get("s");
  if (partage) { sel = [...new Set([...sel, ...partage.split(",").filter(x => /^[PM]\d{4}$/.test(x))])]; ecrire(sel); }
  maj();
})();
