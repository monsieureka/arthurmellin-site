#!/usr/bin/env python3
"""Contrôle hébergé de l'Instagram photo : chaque publication prévue existe-t-elle sur le compte ?

Lit la file (.github/instagram-file.json) et la liste des dernières publications du compte
(crochet Make en lecture seule, adresse dans le secret MAKE_IG_LECTURE), puis note le résultat
dans le ticket « Contrôle Instagram photo : journal ». Ne publie rien.
Usage : instagram-controle.py file.json [--a-blanc fichier_de_lignes]
"""
import json, os, subprocess, sys, urllib.request
from datetime import datetime, timedelta, timezone

DEBUT = "2026-12-31"          # premier jour contrôlé
DELAI_OK = timedelta(hours=3)  # après 5 h UTC, temps laissé au publieur
DELAI_MANQUE = timedelta(hours=11)
JOURNAL = "Contrôle Instagram photo : journal"


def titre(texte):
    return " ".join((texte or "").split("\n")[0].split(" / ")[0].split()).rstrip(".").lower()


def genre(e):
    if e["image"].endswith(".mp4"):
        return "REELS"
    return "CAROUSEL_ALBUM" if e.get("suite") else "IMAGE"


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
        sys.exit("non exécuté : la lecture du compte n'a rien renvoyé")
    return posts


def controler(file, posts, maintenant):
    """Renvoie [(entrée, état, détail)] ; état = OK, MANQUE ou ATTENTE."""
    sorties = []
    for e in file:
        if e["date"] < DEBUT:
            continue
        heure = datetime.fromisoformat(e["date"] + "T05:00:00+00:00")
        if maintenant < heure + DELAI_OK or maintenant > heure + timedelta(days=4):
            continue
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


def gh(*args, entree=None):
    return subprocess.run(["gh", *args], input=entree, capture_output=True, text=True, check=True).stdout


def main():
    file = json.load(open(sys.argv[1], encoding="utf-8"))
    a_blanc = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == "--a-blanc" else None
    maintenant = datetime.fromisoformat(os.environ["MAINTENANT"]) if os.environ.get("MAINTENANT") else datetime.now(timezone.utc)
    resultats = controler(file, lire_compte(a_blanc), maintenant)
    for e, etat, detail in resultats:
        print(f"{e['date']} {e['id']} : {etat} : {detail}")
    if a_blanc:
        return
    numeros = json.loads(gh("issue", "list", "--state", "open", "--search", f'"{JOURNAL}" in:title', "--json", "number,title"))
    numeros = [i["number"] for i in numeros if i["title"] == JOURNAL]
    if numeros:
        numero = str(numeros[0])
    else:
        url = gh("issue", "create", "--title", JOURNAL, "--body",
                 "Une ligne par publication prévue : OK avec son adresse, ou MANQUE. Écrit par le contrôle hébergé (.github/workflows/instagram-controle.yml), sans le Mac. Compte : @arthurmellin.photo.")
        numero = url.strip().rsplit("/", 1)[1]
    deja = gh("issue", "view", numero, "--json", "comments", "-q", ".comments[].body")
    for e, etat, detail in resultats:
        marque = f"[{e['date']} {e['id']}] {etat}"
        if etat == "ATTENTE" or marque in deja:
            continue
        gh("issue", "comment", numero, "--body", f"{marque} : {detail}")
        if etat == "MANQUE":
            gh("issue", "create", "--title", f"Panne : Instagram photo non publié ({e['date']}, {e['id']})",
               "--body", f"{detail}. Journal : #{numero}. Publieur : Zapier 01a2bebb ; secours éteint : voir equipe/instagram/plan-2027.md.")


if __name__ == "__main__":
    main()
