"""Écrit pinterest.xml : deux nouvelles photos par jour, tirées de la file. Tourne aussi sur GitHub, sans Mac.

usage : python3 pinterest.py file.json pinterest.xml
"""
import datetime, json, sys
from email.utils import format_datetime
from xml.sax.saxutils import escape

PAR_JOUR, GARDEES = 2, 6
BASE = "https://www.arthurmellin.fr"
SUIVI_FR = datetime.date(2026, 12, 29)


def flux(file, maintenant=None):
    maintenant = maintenant or datetime.datetime.now(datetime.timezone.utc)
    debut = datetime.date.fromisoformat(file["debut"])
    sorties = max(0, (maintenant.date() - debut).days + 1) * PAR_JOUR
    sorties_en = max(0, (maintenant.date() - datetime.date.fromisoformat(file.get("debut_en", file["debut"]))).days + 1) * PAR_JOUR

    def jour(depart, n, heure):
        d = datetime.date.fromisoformat(depart) + datetime.timedelta(days=n // PAR_JOUR)
        return datetime.datetime.combine(d, datetime.time(heure + 10 * (n % PAR_JOUR)), datetime.timezone.utc)

    # lien suivi pour les épingles françaises à partir du 29/12/2026 ; les précédentes gardent leur lien, sinon Pinterest pourrait les republier
    def lien(n, i):
        return f"{BASE}/photo-{i}.html" + ("?utm_source=pinterest&utm_campaign=fr" if jour(file["debut"], n, 7).date() >= SUIVI_FR else "")

    fr = [(jour(file["debut"], n, 7), lien(n, e["id"]), f"{BASE}/photo-{e['id']}.html", f"{BASE}/pin/{e['id']}.jpg", e)
          for n, e in list(enumerate(file["photos"][:sorties]))[-GARDEES:]]
    # épingles anglaises : image au titre anglais, lien suivi dans GoatCounter
    en = [(jour(file["debut_en"], n, 5), e["url"] + "?utm_source=pinterest&utm_campaign=en", e["guid"], f"{BASE}/pin-en/{e['id']}.jpg", e)
          for n, e in list(enumerate(file.get("en", [])[:sorties_en]))[-GARDEES:]]
    # épingles ajoutées à la main (images en situation), à partir de leur date
    ponctuelles = [(datetime.datetime.fromisoformat(e["date"]), e["url"], e["guid"], f"{BASE}/pin/{e['id']}.jpg", e)
                   for e in file.get("ponctuelles", []) if datetime.datetime.fromisoformat(e["date"]) <= maintenant][-GARDEES:]
    lignes = []
    for quand, url, guid, image, e in sorted(fr + en + ponctuelles, key=lambda x: x[0], reverse=True):
        lignes.append(
            f"<item><title>{escape(e['titre'])}</title><link>{escape(url)}</link><guid>{escape(guid)}</guid>"
            f"<pubDate>{format_datetime(quand)}</pubDate><description>{escape(e['texte'])}</description>"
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
