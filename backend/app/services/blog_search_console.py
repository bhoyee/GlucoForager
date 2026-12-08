"""Import the aggregate Queries and Pages tables from Search Console."""

import csv
import io
import json
import math
import zipfile
from urllib.parse import urlsplit

from sqlalchemy.orm import Session

from ..models.app_setting import AppSetting

SETTING_KEY = "blog_search_console"
MAX_UPLOAD = 2_000_000
MAX_ROWS = 5_000


def _read_table(archive: zipfile.ZipFile, filename: str, dimension: str) -> list[dict]:
    entry = archive.getinfo(filename)
    if entry.file_size > MAX_UPLOAD:
        raise ValueError(f"{filename} is too large.")
    with archive.open(entry) as raw, io.TextIOWrapper(raw, encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not {dimension, "Clicks", "Impressions", "CTR", "Position"}.issubset(reader.fieldnames or []):
            raise ValueError(f"{filename} needs the original Search Console columns.")
        results = []
        for row in reader:
            if len(results) >= MAX_ROWS:
                raise ValueError(f"{filename} has too many rows.")
            name = row[dimension].strip()
            clicks = int(row["Clicks"])
            impressions = int(row["Impressions"])
            position = float(row["Position"])
            if not name or len(name) > 2_048 or not 0 <= clicks <= impressions or not math.isfinite(position) or position < 0:
                raise ValueError(f"Invalid row in {filename}.")
            if impressions:
                results.append({
                    "name": name,
                    "clicks": clicks,
                    "impressions": impressions,
                    "ctr": round(100 * clicks / impressions, 2),
                    "position": position,
                })
        return results


def read_export(content: bytes, site_url: str) -> dict:
    if len(content) > MAX_UPLOAD:
        raise ValueError("Upload a Search Console ZIP smaller than 2 MB.")
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            queries = _read_table(archive, "Queries.csv", "Top queries")
            pages = _read_table(archive, "Pages.csv", "Top pages")
    except (KeyError, UnicodeError, zipfile.BadZipFile, csv.Error, TypeError, AttributeError) as exc:
        raise ValueError("Upload an English Search Console ZIP containing Queries.csv and Pages.csv.") from exc
    site = urlsplit(site_url).hostname or ""
    hosts = {site.removeprefix("www."), f"www.{site.removeprefix('www.')}"}
    urls = [urlsplit(row["name"]) for row in pages]
    if not queries or not pages or any(
        url.scheme not in {"http", "https"} or url.netloc.lower() not in hosts for url in urls
    ):
        raise ValueError("Use a GlucoForager Search Console export with query and page data.")
    return {"queries": queries, "pages": pages}


def load_export(db: Session) -> dict:
    row = db.get(AppSetting, SETTING_KEY)
    if not row or not row.value:
        return {}
    return {**json.loads(row.value), "imported_at": row.updated_at.isoformat() if row.updated_at else None}


def save_export(db: Session, snapshot: dict) -> None:
    row = db.get(AppSetting, SETTING_KEY) or AppSetting(key=SETTING_KEY)
    row.value = json.dumps(snapshot, separators=(",", ":"))
    db.add(row)
    db.commit()


def refresh_opportunities(snapshot: dict) -> list[dict]:
    pages = [
        row for row in snapshot.get("pages", [])
        if urlsplit(row["name"]).path.startswith(("/blog/", "/recipes/"))
        and row["impressions"] >= 100
        and 3 <= row["position"] <= 20
    ]
    return sorted(pages, key=lambda row: row["impressions"], reverse=True)[:8]
