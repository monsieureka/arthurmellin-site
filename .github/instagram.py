"""Écrit instagram.xml : les photos d'Instagram dont la date est arrivée. Make lit ce flux et publie. Tourne sur GitHub, sans Mac.

usage : python3 instagram.py instagram-file.json instagram.xml
"""
import datetime, json, sys
from email.utils import format_datetime
from xml.sax.saxutils import escape

BASE = "https://www.arthurmellin.fr"


def flux(file, maintenant=None):
    jour = (maintenant or datetime.datetime.now(datetime.timezone.utc)).date().isoformat()
    lignes = []
    for e in reversed([e for e in file if e["date"] <= jour]):
        quand = datetime.datetime.combine(datetime.date.fromisoformat(e["date"]), datetime.time(5), datetime.timezone.utc)
        lignes.append(f"<item><title>{escape(e['titre'])}</title><link>{escape(e['image'])}</link>"
                      f'<guid isPermaLink="false">instagram-{e["id"]}</guid><pubDate>{format_datetime(quand)}</pubDate>'
                      f"<description>{escape(e['legende'])}</description></item>")
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Arthur Mellin, Instagram</title>'
            f"<link>{BASE}/</link><description>Photographies d’Arthur Mellin.</description>" + "".join(lignes) + "</channel></rss>\n")


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        file = json.load(f)
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        f.write(flux(file))
