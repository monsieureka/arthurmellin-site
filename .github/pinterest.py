"""Écrit pinterest.xml : deux nouvelles photos par jour, tirées de la file. Tourne aussi sur GitHub, sans Mac.

usage : python3 pinterest.py file.json pinterest.xml
"""
import datetime, json, sys
from email.utils import format_datetime
from xml.sax.saxutils import escape

PAR_JOUR, GARDEES = 2, 6
BASE = "https://www.arthurmellin.fr"


def flux(file, maintenant=None):
    maintenant = maintenant or datetime.datetime.now(datetime.timezone.utc)
    debut = datetime.date.fromisoformat(file["debut"])
    sorties = max(0, (maintenant.date() - debut).days + 1) * PAR_JOUR
    lignes = []
    for n, e in reversed(list(enumerate(file["photos"][:sorties]))[-GARDEES:]):
        jour = datetime.datetime.combine(debut + datetime.timedelta(days=n // PAR_JOUR), datetime.time(7 + 10 * (n % PAR_JOUR)), datetime.timezone.utc)
        url, image = f"{BASE}/photo-{e['id']}.html", f"{BASE}/pin/{e['id']}.jpg"
        lignes.append(
            f"<item><title>{escape(e['titre'])}</title><link>{url}</link><guid>{url}</guid>"
            f"<pubDate>{format_datetime(jour)}</pubDate><description>{escape(e['texte'])}</description>"
            f'<enclosure url="{image}" type="image/jpeg" length="{e["octets"]}"/>'
            f'<media:content url="{image}" medium="image" type="image/jpeg"/></item>')
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>'
            f"<title>Arthur Mellin, photographies</title><link>{BASE}/</link>"
            "<description>Photographies originales d’Arthur Mellin : brume, neige, chevaux, Mont-Saint-Michel. Tirages sur devis.</description>"
            "<language>fr</language>" + "".join(lignes) + "</channel></rss>\n")


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        file = json.load(f)
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        f.write(flux(file))
