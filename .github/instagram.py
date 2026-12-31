"""Écrit instagram.xml : les photos d'Instagram dont la date est arrivée. Zapier lit ce flux et publie. Tourne sur GitHub, sans Mac.

usage : python3 instagram.py instagram-file.json instagram.xml [tickets.json]
tickets.json (gh issue list --state all --json title,body) : si le ticket « Bascule » existe, ouvert ou fermé, Make a pris
le relais de Zapier ; les entrées à partir de la date qu'il porte sortent du flux, pour que Zapier ne les publie jamais.
"""
import datetime, json, re, sys
from email.utils import format_datetime
from xml.sax.saxutils import escape

BASE = "https://www.arthurmellin.fr"


BASCULE = "Bascule : Instagram photo publié par Make (secours)"


def plafond(tickets):
    """Date à partir de laquelle Make publie à la place de Zapier, ou None. Ticket sans date lisible : flux vidé."""
    dates = []
    for t in tickets:
        if t.get("title") == BASCULE:
            m = re.search(r"reprise par Make : (\d{4}-\d{2}-\d{2})", t.get("body") or "")
            dates.append(m.group(1) if m else "0000-00-00")
    return min(dates) if dates else None


def flux(file, maintenant=None, avant=None):
    maintenant = maintenant or datetime.datetime.now(datetime.timezone.utc)
    lignes = []
    for e in reversed(file):
        quand = datetime.datetime.combine(datetime.date.fromisoformat(e["date"]), datetime.time(5), datetime.timezone.utc)
        # pas avant l'heure : Zapier refuse une photo en avance et ne la relit jamais (perte du 30/12/2026)
        if quand > maintenant or (avant and e["date"] >= avant):
            continue
        # carrousel : les vues suivantes voyagent dans le lien, le publieur les relit (même dossier img/)
        lien = e["image"] + ("?suite=" + ",".join(u.rsplit("/", 1)[1] for u in e["suite"]) if e.get("suite") else "")
        lignes.append(f"<item><title>{escape(e['titre'])}</title><link>{escape(lien)}</link>"
                      f'<guid isPermaLink="false">instagram-{e["id"]}</guid><pubDate>{format_datetime(quand)}</pubDate>'
                      f"<description>{escape(e['legende'])}</description></item>")
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Arthur Mellin, Instagram</title>'
            f"<link>{BASE}/</link><description>Photographies d’Arthur Mellin.</description>" + "".join(lignes) + "</channel></rss>\n")


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        file = json.load(f)
    avant = None
    if len(sys.argv) > 3:
        with open(sys.argv[3], encoding="utf-8") as f:
            avant = plafond(json.load(f))
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        f.write(flux(file, avant=avant))
