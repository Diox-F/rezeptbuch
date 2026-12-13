import json, statistics, sys, urllib.parse, urllib.request
FIELDS = "code,product_name,categories_tags,countries_tags,nutriments"
def fetch(cat, extra=""):
    url = ("https://world.openfoodfacts.org/api/v2/search?categories_tags_en=" + urllib.parse.quote(cat)
           + "&countries_tags_en=germany&page_size=100&fields=" + FIELDS + extra)
    req = urllib.request.Request(url, headers={"User-Agent": "rezeptbuch-naehrwerte/1.0 (offline recipe app)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r).get("products", [])
keys = ["energy-kcal_100g", "proteins_100g", "carbohydrates_100g", "sugars_100g", "fat_100g", "fiber_100g"]
def stats(name, cat, filt=lambda n: True):
    try:
        prods = fetch(cat)
    except Exception as e:
        print(name, "FEHLER", e); return None
    rows = []
    for p in prods:
        n = p.get("nutriments") or {}
        if all(isinstance(n.get(k), (int, float)) for k in keys[:5]) and filt(n):
            rows.append(n)
    if not rows:
        print(name, "keine Daten", len(prods)); return None
    med = {k: statistics.median([r[k] for r in rows if isinstance(r.get(k), (int, float))] or [0]) for k in keys}
    print(f"{name:12s} n={len(rows):3d} " + " ".join(f"{k.split('_')[0][:8]}={med[k]:.1f}" for k in keys))
    return {"n": len(rows), **med}
out = {}
out["joghurt"] = stats("Joghurt3,5", "Plain yogurts", lambda n: 3.0 <= n["fat_100g"] <= 4.0)
out["hafer"] = stats("Haferflocken", "Rolled oats")
out["heidel"] = stats("Heidelbeeren", "Blueberries")
out["honig"] = stats("Honig", "Honeys")
out["walnuss"] = stats("Walnuss", "Walnuts")
out["zimt"] = stats("Zimt", "Cinnamon")
json.dump(out, open("off_medians.json", "w"), indent=1)
