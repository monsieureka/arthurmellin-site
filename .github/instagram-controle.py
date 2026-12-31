#!/usr/bin/env python3
"""Alerte hébergée des publications photo : ce qui est prévu est-il vraiment sur Instagram et sur Pinterest ?

Instagram : lit la file (.github/instagram-file.json) et les dernières publications du compte
(crochet Make en lecture seule, adresse dans le secret MAKE_IG_LECTURE).
Pinterest : lit la file (.github/pinterest-file.json) et le flux public du compte.
Note chaque résultat dans le ticket journal ; une publication absente ouvre un ticket « Panne »
qui nomme la date, le réseau et la cause probable, et prévient le propriétaire du dépôt.
Si l'entrée du jour manque dans le flux du site, relance la tâche qui l'écrit.
Secours (clic d'Arthur du 31/12/2026) : si une publication Instagram manque encore 6 h après son heure alors que le
flux du site la porte depuis 90 min, le contrôle ouvre le ticket « Bascule », retire du flux lu par Zapier cette entrée
et les suivantes, attend que ce soit en ligne, relit le compte, puis la fait publier par Make. Tant que ce ticket existe
(ouvert ou fermé), Make est le seul publieur. Aucun envoi si le compte porte ce jour-là une publication non reconnue.
Usage : instagram-controle.py file.json [--a-blanc lignes_instagram [flux_pinterest.rss]]
"""
import html, json, os, re, subprocess, sys, urllib.request
import time as horloge
from datetime import date, datetime, time, timedelta, timezone

DEBUT = "2026-12-31"           # premier jour contrôlé sur Instagram
DEBUT_PIN = "2026-12-29"       # premier jour contrôlé sur Pinterest
DELAI_OK = timedelta(hours=3)  # après 5 h UTC, temps laissé au publieur
DELAI_MANQUE = timedelta(hours=11)
DELAI_SECOURS = timedelta(hours=6)    # sans publication après ce délai, Make prend le relais de Zapier
DELAI_SANS_FLUX = timedelta(hours=10)  # même si le flux du site ne porte pas l'entrée
RECUL_FLUX = timedelta(minutes=90)    # temps laissé à Zapier après l'arrivée de l'entrée dans le flux
RETARD_MAX = timedelta(hours=36)      # le secours ne publie jamais une entrée plus ancienne
BASCULE = "Bascule : Instagram photo publié par Make (secours)"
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


def a_suivre(file, maintenant, delai=DELAI_OK):
    """Entrées Instagram dont l'heure est passée depuis plus de `delai` et moins de SUIVI."""
    for e in file:
        heure = datetime.fromisoformat(e["date"] + "T05:00:00+00:00")
        if e["date"] >= DEBUT and heure + delai <= maintenant <= heure + SUIVI:
            yield e, heure


def controler(file, posts, maintenant, delai=DELAI_OK):
    """Renvoie [(entrée, état, détail)] ; état = OK, MANQUE ou ATTENTE."""
    sorties = []
    for e, heure in a_suivre(file, maintenant, delai):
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


def cause_instagram(e, make=False):
    if make:
        return ("Make est le publieur depuis la bascule et n'a pas publié cette entrée : connexion Facebook de Make expirée, "
                "quota Make du mois atteint, ou média refusé par Instagram (voir la réponse de Make dans le journal)")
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


def bascule():
    """Numéros des tickets « Bascule », ouverts ou fermés : tant qu'il en existe un, Make est le seul publieur."""
    liste = json.loads(gh("issue", "list", "--state", "all", "--limit", "200", "--json", "number,title"))
    return [str(i["number"]) for i in liste if i["title"] == BASCULE]


def flux_pret(e, maintenant):
    """Vrai si le flux du site porte l'entrée depuis au moins RECUL_FLUX (Zapier a eu le temps de la lire)."""
    try:
        if f"instagram-{e['id']}<" not in open("instagram.xml", encoding="utf-8").read():
            return False
        quand = gh("api", f"repos/{os.environ['GH_REPO']}/commits?path=instagram.xml&per_page=1", "-q", ".[0].commit.committer.date").strip()
        return datetime.fromisoformat(quand.replace("Z", "+00:00")) + RECUL_FLUX <= maintenant
    except Exception as x:
        print(f"âge du flux du site non établi : {x}")
        return False


def demande_secours(e):
    """Ce que le contrôle envoie à Make pour une entrée, ou None si un média sort du dossier img/ du site."""
    vues = [e["image"]] + list(e.get("suite") or [])
    if not all(v.startswith(SITE + "/img/") for v in vues):
        return None
    sorte = {"REELS": "video", "CAROUSEL_ALBUM": "carrousel", "IMAGE": "photo"}[genre(e)]
    return {"action": "publier", "type": sorte, "url": ",".join(vues), "caption": e["legende"]}


def publier_secours(e):
    demande = demande_secours(e)
    if not demande:
        return "refusé : média hors du dossier img/ du site"
    try:
        r = urllib.request.Request(os.environ["MAKE_IG_LECTURE"], data=json.dumps(demande).encode("utf-8"),
                                   headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(r, timeout=200) as rep:
            return rep.read().decode("utf-8", "replace")[:120]
    except Exception as x:
        return f"sans réponse ({type(x).__name__})"


def flux_gele(entrees):
    """Vrai si le flux en ligne, celui que lit Zapier, ne porte aucune de ces entrées (avec et sans cache)."""
    for url in (f"{SITE}/instagram.xml", f"{SITE}/instagram.xml?t={int(horloge.time())}"):
        x = lire(url)
        if any(f"instagram-{e['id']}<" in x for e in entrees):
            return False
    return True


def geler_flux(entrees):
    """Fait retirer du flux lu par Zapier les entrées reprises par Make et attend la mise en ligne."""
    try:
        if flux_gele(entrees):
            return True
        subprocess.run(["gh", "workflow", "run", "pinterest.yml"], check=False)
        for _ in range(24):
            horloge.sleep(30)
            if flux_gele(entrees):
                return True
    except Exception as x:
        print(f"flux du site illisible : {x}")
    return False


def a_secourir(file, resultats, posts, maintenant, make, deja, pret=flux_pret):
    """Entrées Instagram que Make doit publier maintenant. Aucune si le compte porte une publication non reconnue."""
    liste = []
    for reseau, e, etat, _ in resultats:
        if reseau != "Instagram" or etat == "OK":
            continue
        heure = datetime.fromisoformat(e["date"] + "T05:00:00+00:00")
        marque = f"[{e['date']} {e['id']}] "
        if maintenant > heure + RETARD_MAX or deja.count(marque + "SECOURS :") >= 2 or marque + "REPONSE DE MAKE : PUBLIE" in deja:
            continue
        if not make and (maintenant < heure + DELAI_SECOURS or not (pret(e, maintenant) or maintenant >= heure + DELAI_SANS_FLUX)):
            continue
        autres = {titre(x["legende"]) for x in file if x["id"] != e["id"]}
        inconnus = [p for p in posts if p["quand"] >= heure.replace(hour=0) and p["titre"] not in autres]
        if inconnus:
            print(f"Instagram {e['date']} {e['id']} : pas de secours, publication non reconnue sur le compte ({inconnus[0]['lien']})")
            continue
        liste.append(e)
    return sorted(liste, key=lambda e: e["date"])


def secourir(file, resultats, maintenant, make, deja, numero):
    """Make publie ce que Zapier n'a pas publié. La marque est écrite avant chaque envoi : deux envois au plus par entrée."""
    publies = set()
    if all(r[0] != "Instagram" or r[2] == "OK" for r in resultats):
        return publies
    liste = a_secourir(file, resultats, lire_compte(), maintenant, make, deja)
    if not liste:
        return publies
    if not make:
        e = liste[0]
        gh("issue", "create", "--title", BASCULE, "--body",
           f"{ALERTE} : Zapier n'a pas publié « {e['titre']} » ({e['date']}) sur Instagram, 6 h après son heure. Cause probable : {cause_instagram(e)}.\n\n"
           f"Le secours prend le relais : Make publie désormais chaque jour, et les entrées sont retirées du flux lu par Zapier pour éviter tout doublon. Rien à faire.\n\n"
           f"Première entrée reprise par Make : {e['date']}\n\n"
           f"Tant que ce ticket existe, ouvert ou fermé, Make reste le seul publieur ; le retour à Zapier se fait par une session (ops/PILOTAGE.md). Journal : #{numero}.")
    if not geler_flux(liste):
        print("secours : le flux lu par Zapier porte encore l'entrée, envoi reporté au prochain passage")
        return publies
    posts = lire_compte()  # relu après le gel : Zapier a pu publier entre-temps
    for e in a_secourir(file, [("Instagram", *r) for r in controler(file, posts, maintenant, timedelta(0))], posts, maintenant, True, deja):
        if e["id"] not in {x["id"] for x in liste}:
            continue
        marque = f"[{e['date']} {e['id']}]"
        gh("issue", "comment", numero, "--body", f"{marque} SECOURS : envoi à Make")
        reponse = publier_secours(e)
        print(f"Instagram {e['date']} {e['id']} : SECOURS : {reponse}")
        gh("issue", "comment", numero, "--body", f"{marque} REPONSE DE MAKE : {reponse}")
        if reponse.startswith("PUBLIE"):
            publies.add(e["id"])
    return publies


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

    deja, numero, make = "", None, False
    if not a_blanc:
        make = bool(bascule())
        if not make:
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
    delai = timedelta(0) if make else DELAI_OK
    if a_blanc or any(not note(e) for e, _ in a_suivre(file, maintenant, delai)):
        resultats += [("Instagram", *r) for r in controler(file, lire_compte(a_blanc), maintenant, delai)]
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
            if reseau == "Instagram" and etat != "OK":
                d = demande_secours(e)
                print("   secours : Make recevrait", d and {**d, "caption": d["caption"][:40] + "…"})
        return
    publies = secourir(file, resultats, maintenant, make, deja, numero)
    for reseau, e, etat, detail in resultats:
        marque = f"[{e['date']} {e['id']}] {etat}"
        panne = f"Panne : {reseau} photo non publié ({e['date']}, {e['id']})"
        if etat == "ATTENTE" or marque in deja or (reseau == "Instagram" and e["id"] in publies):
            continue
        gh("issue", "comment", numero, "--body", f"{marque} : {detail}")
        if etat == "MANQUE" and not ouverts(panne):
            cause = cause_instagram(e, make) if reseau == "Instagram" else cause_pinterest(e)
            gh("issue", "create", "--title", panne, "--body",
               f"{ALERTE} : une publication prévue n'est pas parue.\n\n- Date prévue : {e['date']}\n- Réseau : {reseau}\n- Publication : {e.get('titre') or e.get('nom')} ({e['id']})\n"
               f"- Constat : {detail}\n- Cause probable : {cause}.\n\nJournal : #{numero}. Secours Instagram : Make prend le relais seul 6 h après l'heure (ticket « Bascule »). Ce ticket se ferme seul si la publication paraît dans les 2 jours.")
        if etat == "OK":
            for n in ouverts(panne):
                gh("issue", "close", n, "--comment", f"Parue depuis : {detail}")


if __name__ == "__main__":
    main()
