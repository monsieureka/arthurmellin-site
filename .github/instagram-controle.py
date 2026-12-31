#!/usr/bin/env python3
"""Alerte hébergée des publications photo : ce qui est prévu est-il vraiment sur Instagram et sur Pinterest ?

Instagram : lit la file (.github/instagram-file.json) et les dernières publications du compte
(crochet Make en lecture seule, adresse dans le secret MAKE_IG_LECTURE).
Pinterest : lit la file (.github/pinterest-file.json) et le flux public du compte.
Note chaque résultat dans le ticket journal ; une publication absente ouvre un ticket « Panne »
qui nomme la date, le réseau et la cause probable, et prévient le propriétaire du dépôt.
Si l'entrée du jour manque dans le flux du site, relance la tâche qui l'écrit. Ne publie rien.
Usage : instagram-controle.py file.json [--a-blanc lignes_instagram [flux_pinterest.rss]]
"""
import html, json, os, re, subprocess, sys, urllib.request
from datetime import date, datetime, time, timedelta, timezone

DEBUT = "2026-12-31"           # premier jour contrôlé sur Instagram
DEBUT_PIN = "2027-01-01"       # premier jour contrôlé sur Pinterest
DELAI_OK = timedelta(hours=3)  # après 5 h UTC, temps laissé au publieur
DELAI_MANQUE = timedelta(hours=11)
DELAI_PIN = timedelta(hours=40)  # depuis 0 h UTC du jour : Pinterest relève le flux une fois par jour
SUIVI = timedelta(days=2)      # durée pendant laquelle une entrée sans OK est relue
JOURNAL = "Contrôle Instagram photo : journal"
SITE = "https://www.arthurmellin.fr"
PIN_COMPTE = "https://www.pinterest.com/arthurmellin2024/feed.rss"
NAVIGATEUR = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"
ALERTE = "@" + os.environ.get("GITHUB_REPOSITORY_OWNER", "monsieureka")


def titre(texte):
    return " ".join((texte or "").split("\n")[0].split(" / ")[0].split()).rstrip(".").lower()


def cle(texte):
    return re.sub(r"[^a-z0-9]", "", html.unescape(texte or "").lower())


def genre(e):
    if e["image"].endswith(".mp4"):
        return "REELS"
    return "CAROUSEL_ALBUM" if e.get("suite") else "IMAGE"


def lire(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": NAVIGATEUR}), timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def lire_compte(source=None):
    if source:
        brut = open(source, encoding="utf-8").read()
    else:
        with urllib.request.urlopen(os.environ["MAKE_IG_LECTURE"], timeout=90) as r:
            brut = r.read().decode("utf-8")
    posts = []
    for ligne in brut.splitlines():
        p = ligne.split("|", 4)
        if len(p) == 5 and p[0][:2] == "20":
            posts.append({"quand": datetime.fromisoformat(p[0].replace("Z", "+00:00")),
                          "genre": "REELS" if p[1] == "REELS" else p[2], "lien": p[3], "titre": titre(p[4])})
    if not posts:
        sys.exit("non exécuté : la lecture du compte Instagram n'a rien renvoyé (crochet Make : quota du mois atteint ou connexion Facebook expirée)")
    return posts


def a_suivre(file, maintenant):
    """Entrées Instagram dont l'heure est passée depuis plus de DELAI_OK et moins de SUIVI."""
    for e in file:
        heure = datetime.fromisoformat(e["date"] + "T05:00:00+00:00")
        if e["date"] >= DEBUT and heure + DELAI_OK <= maintenant <= heure + SUIVI:
            yield e, heure


def controler(file, posts, maintenant):
    """Renvoie [(entrée, état, détail)] ; état = OK, MANQUE ou ATTENTE."""
    sorties = []
    for e, heure in a_suivre(file, maintenant):
        jour = heure.replace(hour=0)
        trouve = [p for p in posts if p["quand"] >= jour and p["titre"] == titre(e["legende"])]
        if trouve:
            p = trouve[-1]
            ecart = "" if p["genre"] == genre(e) else f" ; ATTENTION genre {p['genre']} au lieu de {genre(e)}"
            sorties.append((e, "OK", f"{p['lien']} ({p['quand']:%d/%m %H:%M} UTC, {p['genre']}){ecart}"))
        elif maintenant >= heure + DELAI_MANQUE:
            sorties.append((e, "MANQUE", f"aucune publication « {e['titre']} » sur le compte depuis le {e['date']}"))
        else:
            sorties.append((e, "ATTENTE", "pas encore sur le compte"))
    return sorties


def epingles_prevues(file, maintenant):
    """Épingles dont le jour est passé depuis moins de 4 jours : [(jour, langue, entrée)]."""
    prevues = []
    for langue, depart, liste in (("fr", file["debut"], file["photos"]), ("en", file.get("debut_en", file["debut"]), file.get("en", []))):
        for n, e in enumerate(liste):
            prevues.append((date.fromisoformat(depart) + timedelta(days=n // 2), langue, e))
    for e in file.get("ponctuelles", []):
        prevues.append((datetime.fromisoformat(e["date"]).date(), "fr", e))
    return [(j, l, e) for j, l, e in prevues
            if j.isoformat() >= DEBUT_PIN and timedelta(0) <= maintenant.date() - j <= timedelta(days=3)]


def controler_pinterest(file, flux, maintenant):
    """Compare les épingles prévues au flux public du compte ; même forme de sortie que controler()."""
    parues = [(cle(t), l) for t, l in re.findall(r"<item>.*?<title>(.*?)</title>.*?<link>(.*?)</link>", flux, re.S)]
    sorties = []
    for jour, langue, e in epingles_prevues(file, maintenant):
        e = dict(e, date=jour.isoformat(), id=f"pinterest-{langue}-{e['id']}", nom=e["titre"])
        debut = cle(e["texte"])[:60]
        lien = next((l for t, l in parues if t.startswith(debut)), None)
        if lien:
            sorties.append((e, "OK", lien))
        elif maintenant >= datetime.combine(jour, time(0), timezone.utc) + DELAI_PIN:
            sorties.append((e, "MANQUE", f"aucune épingle « {e['nom']} » sur le compte Pinterest depuis le {e['date']}"))
        else:
            sorties.append((e, "ATTENTE", "pas encore sur le compte"))
    return sorties


def cause_instagram(e):
    try:
        present = f"instagram-{e['id']}<" in lire(f"{SITE}/instagram.xml")
    except Exception as x:
        return f"cause non établie : flux du site illisible ({x})"
    if not present:
        return ("le flux du site ne contient pas cette entrée : la tâche GitHub « File Pinterest » n'a pas tourné "
                "depuis 5 h UTC (retard des tâches planifiées de GitHub). Elle vient d'être relancée")
    return ("l'entrée est bien dans le flux du site, Zapier (01a2bebb) ne l'a pas publiée : fin de l'essai gratuit Zapier "
            "(31/12/2026), quota de tâches du mois atteint, ou connexion Instagram de Zapier expirée")


def cause_pinterest(e):
    try:
        present = cle(e["texte"])[:60] in cle(lire(f"{SITE}/pinterest.xml"))
    except Exception as x:
        return f"cause non établie : flux du site illisible ({x})"
    if not present:
        return ("l'épingle n'est pas, ou plus, dans le flux du site : la tâche GitHub « File Pinterest » a tourné trop tard, "
                "Pinterest ne relève le flux qu'une fois par jour vers 9 h UTC")
    return ("l'épingle est dans le flux du site, Pinterest ne l'a pas relevée : flux RSS débranché ou en pause dans les "
            "réglages Pinterest (Création groupée d'épingles), ou image refusée")


def gh(*args, entree=None):
    return subprocess.run(["gh", *args], input=entree, capture_output=True, text=True, check=True).stdout


def ouverts(titre_exact):
    liste = json.loads(gh("issue", "list", "--state", "open", "--limit", "100", "--json", "number,title"))
    return [str(i["number"]) for i in liste if i["title"] == titre_exact]


def relancer_flux(file, maintenant):
    """Si l'entrée Instagram du jour manque dans le flux du site après 5 h UTC, relance la tâche qui l'écrit."""
    jour = [e for e in file if e["date"] == f"{maintenant:%Y-%m-%d}"]
    if not jour or maintenant.hour < 5:
        return
    try:
        flux = lire(f"{SITE}/instagram.xml")
    except Exception as x:
        print(f"flux du site illisible : {x}")
        return
    if any(f"instagram-{e['id']}<" not in flux for e in jour):
        print("entrée du jour absente du flux du site : relance de « File Pinterest »")
        subprocess.run(["gh", "workflow", "run", "pinterest.yml"], check=False)


def main():
    file = json.load(open(sys.argv[1], encoding="utf-8"))
    a_blanc = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == "--a-blanc" else None
    pin_blanc = sys.argv[4] if a_blanc and len(sys.argv) > 4 else None
    maintenant = datetime.fromisoformat(os.environ["MAINTENANT"]) if os.environ.get("MAINTENANT") else datetime.now(timezone.utc)
    file_pin = json.load(open(os.path.join(os.path.dirname(sys.argv[1]), "pinterest-file.json"), encoding="utf-8"))

    deja, numero = "", None
    if not a_blanc:
        relancer_flux(file, maintenant)
        numeros = ouverts(JOURNAL)
        if numeros:
            numero = numeros[0]
        else:
            numero = gh("issue", "create", "--title", JOURNAL, "--body",
                        "Une ligne par publication prévue : OK avec son adresse, ou MANQUE. Écrit par le contrôle hébergé (.github/workflows/instagram-controle.yml), sans le Mac. Comptes : Instagram @arthurmellin.photo, Pinterest arthurmellin2024.").strip().rsplit("/", 1)[1]
        deja = gh("issue", "view", numero, "--json", "comments", "-q", ".comments[].body")

    def note(e):
        return f"[{e['date']} {e['id']}] OK" in deja

    resultats = []
    # Instagram : le compte n'est lu que s'il reste une entrée sans OK (chaque lecture compte dans le quota Make)
    if a_blanc or any(not note(e) for e, _ in a_suivre(file, maintenant)):
        resultats += [("Instagram", *r) for r in controler(file, lire_compte(a_blanc), maintenant)]
    try:
        if pin_blanc or (not a_blanc and any(not note(dict(e, date=j.isoformat(), id=f"pinterest-{l}-{e['id']}")) for j, l, e in epingles_prevues(file_pin, maintenant))):
            flux = open(pin_blanc, encoding="utf-8", errors="replace").read() if pin_blanc else lire(PIN_COMPTE)
            if "<item>" not in flux:
                raise ValueError("flux public du compte sans épingle")
            resultats += [("Pinterest", *r) for r in controler_pinterest(file_pin, flux, maintenant)]
    except Exception as x:
        print(f"Pinterest : non lu ({x})")
        marque = f"[{maintenant:%Y-%m-%d} pinterest] NON LU"
        if numero and marque not in deja:
            gh("issue", "comment", numero, "--body", f"{marque} : le flux public du compte Pinterest n'a pas pu être lu ({x}). Les épingles de ce passage ne sont pas vérifiées.")

    for reseau, e, etat, detail in resultats:
        print(f"{reseau} {e['date']} {e['id']} : {etat} : {detail}")
    if a_blanc:
        for reseau, e, etat, detail in resultats:
            if etat == "MANQUE":
                print("   cause probable :", cause_instagram(e) if reseau == "Instagram" else cause_pinterest(e))
        return
    for reseau, e, etat, detail in resultats:
        marque = f"[{e['date']} {e['id']}] {etat}"
        panne = f"Panne : {reseau} photo non publié ({e['date']}, {e['id']})"
        if etat == "ATTENTE" or marque in deja:
            continue
        gh("issue", "comment", numero, "--body", f"{marque} : {detail}")
        if etat == "MANQUE" and not ouverts(panne):
            cause = cause_instagram(e) if reseau == "Instagram" else cause_pinterest(e)
            gh("issue", "create", "--title", panne, "--body",
               f"{ALERTE} : une publication prévue n'est pas parue.\n\n- Date prévue : {e['date']}\n- Réseau : {reseau}\n- Publication : {e.get('titre') or e.get('nom')} ({e['id']})\n"
               f"- Constat : {detail}\n- Cause probable : {cause}.\n\nJournal : #{numero}. Secours Instagram éteint et marche à suivre : equipe/instagram/plan-2027.md. Ce ticket se ferme seul si la publication paraît dans les 2 jours.")
        if etat == "OK":
            for n in ouverts(panne):
                gh("issue", "close", n, "--comment", f"Parue depuis : {detail}")


if __name__ == "__main__":
    main()
