"""Pull Redfin's monthly city data and keep the latest numbers for Illinois towns.

Source: Redfin Data Center, Housing Market Tracker, monthly, all cities
(rolling 3-month figures, all residential).

Writes data/market-stats.json:
  {"updated": "...", "source": "...", "towns": {"naperville": {"name": "Naperville",
    "median_sale_price": 525000, "median_dom": 21, "homes_sold": 410,
    "period_begin": "2026-08-01", "period_end": "2026-10-31"}}}
"""
import csv, io, json, os, re, sys, traceback, urllib.request, datetime

URL = "https://redfin-public-data.s3.us-west-2.amazonaws.com/redfin_data_center/housing_market/monthly/all_cities.csv"
OUT = "data/market-stats.json"
DEBUG = []


def log(msg):
    print(msg, flush=True)
    DEBUG.append(str(msg))


def slug(name):
    s = name.lower().replace("&", "and")
    s = re.sub(r"\bst\.?\s", "st-", s)  # St. Charles -> st-charles
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def num(v):
    try:
        v = v.replace(",", "").replace("$", "").strip()
        return None if v in ("", "NA", "N/A") else float(v)
    except Exception:
        return None


def open_source(src):
    if src:
        return open(src, "rb")
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (market-stats; chrisgrano.com)"})
    resp = urllib.request.urlopen(req, timeout=900)
    log("HTTP %s, %s bytes" % (resp.status, resp.headers.get("Content-Length")))
    return resp


def main(src=None):
    text = io.TextIOWrapper(open_source(src), encoding="utf-8", newline="")
    csv.field_size_limit(10**8)
    reader = csv.reader(text)
    head = [h.strip().upper() for h in next(reader)]
    ix = {h: i for i, h in enumerate(head)}

    def col(*names):
        for n in names:
            if n in ix:
                return ix[n]
        for h, i in ix.items():  # loose match, e.g. a renamed unit suffix
            if any(h.startswith(n) for n in names):
                return i
        return None

    c = {
        "name": col("REGION NAME"), "begin": col("PERIOD BEGIN"), "end": col("PERIOD END"),
        "sa": col("IS SEASONALLY ADJUSTED"), "price": col("MEDIAN SALE PRICE NSA ($)", "MEDIAN SALE PRICE ($)", "MEDIAN SALE PRICE"),
        "dom": col("MEDIAN DAYS ON MARKET (DAYS)", "MEDIAN DAYS ON MARKET"), "sold": col("HOMES SOLD"),
        "type": col("REGION TYPE"),
    }
    missing = [k for k, v in c.items() if v is None and k not in ("sa", "type", "sold")]
    if missing:
        log("Columns: %s" % head)
        sys.exit("Redfin file is missing columns: %s" % missing)

    best, seen, il = {}, 0, 0
    for r in reader:
        seen += 1
        if len(r) <= max(v for v in c.values() if v is not None):
            continue
        name = r[c["name"]].strip()
        if not name.endswith(", IL"):
            continue
        if c["type"] is not None and r[c["type"]].strip().lower() not in ("city", "place", ""):
            continue
        if c["sa"] is not None and r[c["sa"]].strip().lower() in ("true", "t", "1"):
            continue
        il += 1
        price = num(r[c["price"]])
        if price is None:
            continue
        city = name[:-4].strip()
        key, end = slug(city), r[c["end"]].strip()
        sold = num(r[c["sold"]]) if c["sold"] is not None else None
        cur = best.get(key)
        if cur and (cur["period_end"] > end or (cur["period_end"] == end and (cur["homes_sold"] or 0) >= (sold or 0))):
            continue  # keep the newest period; for duplicate region ids keep the busier one
        dom = num(r[c["dom"]])
        best[key] = {
            "name": city,
            "median_sale_price": int(round(price)),
            "median_dom": int(round(dom)) if dom is not None else None,
            "homes_sold": int(sold) if sold is not None else None,
            "period_begin": r[c["begin"]].strip(),
            "period_end": end,
        }
    log("Rows read: %d; Illinois rows: %d; Illinois towns kept: %d" % (seen, il, len(best)))
    if len(best) < 50:
        sys.exit("Only %d Illinois towns found; not overwriting the data file." % len(best))
    out = {
        "updated": datetime.date.today().isoformat(),
        "source": "Redfin Data Center, Housing Market Tracker (rolling 3 months, all residential)",
        "towns": dict(sorted(best.items())),
    }
    os.makedirs("data", exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    log("Wrote %d towns" % len(best))


if __name__ == "__main__":
    try:
        main(sys.argv[1] if len(sys.argv) > 1 else None)
    except BaseException:
        DEBUG.append(traceback.format_exc())
        os.makedirs("data", exist_ok=True)
        with open("data/market-stats-debug.txt", "w") as f:
            f.write("\n".join(DEBUG))
        raise
