"""Écrit instagram.xml : les photos d'Instagram dont la date est arrivée. Zapier lit ce flux et publie. Tourne sur GitHub, sans Mac.

usage : python3 instagram.py instagram-file.json instagram.xml
"""
import datetime, json, sys
from email.utils import format_datetime
from xml.sax.saxutils import escape

BASE = "https://www.arthurmellin.fr"


def flux(file, maintenant=None):
    maintenant = maintenant or datetime.datetime.now(datetime.timezone.utc)
    lignes = []
    for e in reversed(file):
        quand = datetime.datetime.combine(datetime.date.fromisoformat(e["date"]), datetime.time(5), datetime.timezone.utc)
        # pas avant l'heure : Zapier refuse une photo en avance et ne la relit jamais (perte du 30/12/2026)
        if quand > maintenant:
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
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        f.write(flux(file))
