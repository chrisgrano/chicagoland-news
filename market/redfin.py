"""Pull Redfin's city market tracker and keep the latest numbers for Illinois towns.

Writes data/market-stats.json:
  {"updated": "...", "source": "...", "towns": {"naperville": {"name": "Naperville",
    "median_sale_price": 525000, "median_dom": 21, "homes_sold": 410,
    "period_begin": "2026-08-01", "period_end": "2026-10-31"}}}
"""
import csv, gzip, io, json, re, sys, urllib.request, datetime

URL = "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_market_tracker/city_market_tracker.tsv000.gz"
OUT = "data/market-stats.json"


def slug(name):
    s = name.lower().replace("&", "and")
    s = re.sub(r"\bst\.?\s", "st-", s)  # St. Charles -> st-charles
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def num(v):
    try:
        return float(v.replace(",", ""))
    except Exception:
        return None


def rows(stream):
    text = io.TextIOWrapper(gzip.GzipFile(fileobj=stream), encoding="utf-8", newline="")
    csv.field_size_limit(10**8)
    reader = csv.reader(text, delimiter="\t")
    head = [h.strip().strip('"').upper() for h in next(reader)]
    log("Columns: %s" % head)
    ix = {h: i for i, h in enumerate(head)}
    need = ["PERIOD_BEGIN", "PERIOD_END", "STATE_CODE", "PROPERTY_TYPE", "MEDIAN_SALE_PRICE", "MEDIAN_DOM"]
    missing = [n for n in need if n not in ix]
    if missing:
        sys.exit("Redfin file is missing columns: %s" % missing)
    city_col = ix.get("CITY", ix.get("REGION"))
    seen = 0
    states, ptypes = {}, {}
    for r in reader:
        seen += 1
        if len(r) < len(head):
            continue
        sc = r[ix["STATE_CODE"]].strip().strip('"')
        if len(states) < 80:
            states[sc] = states.get(sc, 0) + 1
        if sc == "IL":
            pt = r[ix["PROPERTY_TYPE"]].strip().strip('"')
            ptypes[pt] = ptypes.get(pt, 0) + 1
        g = lambda k: r[ix[k]].strip().strip('"') if k in ix else ""
        if g("STATE_CODE") != "IL" or g("PROPERTY_TYPE") != "All Residential":
            continue
        if g("IS_SEASONALLY_ADJUSTED").lower() in ("true", "t", "1"):
            continue
        city = r[city_col].strip().strip('"').split(",")[0].strip()
        yield city, g
    log("Rows read: %d; IL property types: %s" % (seen, ptypes))


DEBUG = {"lines": []}


def log(msg):
    print(msg, flush=True)
    DEBUG["lines"].append(str(msg))


def open_source(src):
    if src:
        return open(src, "rb")
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (market-stats; chrisgrano.com)"})
    resp = urllib.request.urlopen(req, timeout=900)
    log("HTTP %s, %s bytes" % (resp.status, resp.headers.get("Content-Length")))
    return resp


def main(src=None):
    stream = open_source(src)
    best = {}
    for city, g in rows(stream):
        end = g("PERIOD_END")
        key = slug(city)
        if key in best and best[key]["period_end"] >= end:
            continue
        price, dom, sold = num(g("MEDIAN_SALE_PRICE")), num(g("MEDIAN_DOM")), num(g("HOMES_SOLD"))
        if price is None:
            continue
        best[key] = {
            "name": city,
            "median_sale_price": int(round(price)),
            "median_dom": int(round(dom)) if dom is not None else None,
            "homes_sold": int(sold) if sold is not None else None,
            "period_begin": g("PERIOD_BEGIN"),
            "period_end": end,
        }
    log("Illinois towns kept: %d" % len(best))
    if len(best) < 50:
        sys.exit("Only %d Illinois towns found; not overwriting the data file." % len(best))
    out = {
        "updated": datetime.date.today().isoformat(),
        "source": "Redfin Data Center (city market tracker, all residential)",
        "towns": dict(sorted(best.items())),
    }
    import os
    os.makedirs("data", exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print("Wrote %d towns" % len(best))


if __name__ == "__main__":
    import os, traceback
    try:
        main(sys.argv[1] if len(sys.argv) > 1 else None)
    except BaseException as e:
        DEBUG["lines"].append(traceback.format_exc())
        os.makedirs("data", exist_ok=True)
        with open("data/market-stats-debug.txt", "w") as f:
            f.write("\n".join(DEBUG["lines"]))
        raise
