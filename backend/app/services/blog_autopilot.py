"""Blog autopilot: plans the week from real searches and writes drafts for a human
to review. It never publishes and never emails readers - every post is saved as a
draft, and only an admin publishing it in the blog editor puts it live.

Sunday evening (UK): research US/UK searches -> pick 3 topics + 3 reserves -> email the plan.
At 6am UK on configured draft days: refresh questions -> save a draft -> email a review link.
"""

from __future__ import annotations

import html as _html
import json
import logging
import math
import re
from datetime import date, datetime, timedelta
from urllib.parse import urlparse

import httpx
from openai import OpenAI
from sqlalchemy import update
from sqlalchemy.orm import Session

from ..core.config import settings
from ..models.app_setting import AppSetting
from ..models.blog_post import BlogPost
from ..models.blog_topic import BlogTopic
from .blog_keyword_research import Candidate, autocomplete_questions, diverse, is_relevant, overlaps, research, topic_key
from .blog_search_console import load_export
from .google_keyword_volume import keyword_volume
from .html_sanitizer import RICH_CONTENT_ALLOWED_ATTRS, RICH_CONTENT_ALLOWED_TAGS, sanitize_html

logger = logging.getLogger(__name__)

AUTHOR_NAME = "GlucoForager Team"
RESERVES_PER_WEEK = 3
MIN_WORDS = 350
DAILY_DRAFTS_KEY = "blog_autopilot_daily_drafts"
SCHEDULE_ENABLED_KEY = "blog_autopilot_schedule_enabled"

# December 2026 Search Console review: practical breakfast, meal plan and carb
# queries already earn impressions for GlucoForager.
MEAL_INTENT = re.compile(
    r"\b(breakfasts?|lunch(?:es)?|dinners?|meal plans?|counting carbs|carb counting|"
    r"how many carbs\b.{0,65}\b(?:per day|a day|per meal|a meal))\b",
    re.I,
)
RECIPE_INTENT = re.compile(r"\b(recipes?|snacks?|meal prep|meal ideas|food swaps|shopping lists?)\b", re.I)

# Sources the writer may cite. Links are still checked live before saving; dead ones are unlinked.
TRUSTED_SOURCES = {
    "American Diabetes Association": "https://diabetes.org/food-nutrition",
    "Diabetes UK": "https://www.diabetes.org.uk/living-with-diabetes/eating",
    "NHS": "https://www.nhs.uk/conditions/type-2-diabetes/food-and-keeping-active/",
    "CDC": "https://www.cdc.gov/diabetes/healthy-eating/index.html",
    "CDC meal planning": "https://www.cdc.gov/diabetes/healthy-eating/diabetes-meal-planning.html",
    "NIDDK": "https://www.niddk.nih.gov/health-information/diabetes/overview/healthy-living-with-diabetes",
}
TRUSTED_HOSTS = {
    "diabetes.org", "www.diabetes.org", "www.diabetes.org.uk", "diabetes.org.uk", "www.nhs.uk", "nhs.uk",
    "www.cdc.gov", "cdc.gov", "www.niddk.nih.gov", "niddk.nih.gov", "nutritionsource.hsph.harvard.edu",
    "www.who.int", "who.int", "medlineplus.gov", "www.medlineplus.gov",
}


def _site() -> str:
    return (settings.site_url or "https://www.glucoforager.com").rstrip("/")


def week_monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def daily_drafts_enabled(db: Session) -> bool:
    row = db.get(AppSetting, DAILY_DRAFTS_KEY)
    return row.value == "1" if row else settings.blog_autopilot_daily_drafts


def schedule_enabled(db: Session) -> bool:
    row = db.get(AppSetting, SCHEDULE_ENABLED_KEY)
    return row.value == "1" if row else settings.blog_autopilot_enabled


def _save_switch(db: Session, key: str, enabled: bool) -> None:
    row = db.get(AppSetting, key) or AppSetting(key=key)
    row.value = "1" if enabled else "0"
    db.add(row)
    db.commit()


def set_daily_drafts(db: Session, enabled: bool) -> None:
    _save_switch(db, DAILY_DRAFTS_KEY, enabled)


def set_schedule_enabled(db: Session, enabled: bool) -> None:
    _save_switch(db, SCHEDULE_ENABLED_KEY, enabled)


def draft_weekdays(db: Session) -> tuple[int, ...]:
    return tuple(range(7)) if daily_drafts_enabled(db) else (0, 2, 4)


def planning_week(today: date) -> date:
    """The Sunday run plans the coming week; a run on any other day plans the current one."""
    return week_monday(today + timedelta(days=1)) if today.weekday() == 6 else week_monday(today)


def _client() -> OpenAI | None:
    key = (settings.openai_api_key or "").strip()
    return OpenAI(api_key=key, max_retries=1, timeout=180) if key else None


def _ask_json(system: str, user: str, *, temperature: float = 0.4) -> dict | None:
    client = _client()
    if not client:
        return None
    resp = client.chat.completions.create(
        model=settings.blog_autopilot_model,
        temperature=temperature,
        response_format={"type": "json_object"},
        messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
    )
    try:
        return json.loads(resp.choices[0].message.content or "{}")
    except (ValueError, IndexError):
        return None


# ---------- planning ----------


def covered_keys(db: Session) -> list[str]:
    keys = []
    for title, focus in db.query(BlogPost.title, BlogPost.focus_keyword).all():
        for text in (title, focus):
            if text:
                keys.append(topic_key(text))
    since = date.today() - timedelta(weeks=26)
    for (kw,) in db.query(BlogTopic.keyword).filter(BlogTopic.week_of >= since, BlogTopic.status != "skipped"):
        keys.append(topic_key(kw))
    return [k for k in keys if k]


def reason_text(signals: dict) -> str:
    parts = []
    if metrics := signals.get("search_console"):
        parts.append(f"Search Console: {metrics['name']} ({metrics['clicks']:,} clicks, {metrics['impressions']:,} impressions)")
    if volumes := signals.get("google_monthly_searches"):
        market_totals = ", ".join(f"{market} {volume:,}" for market, volume in volumes.items())
        parts.append(f"Google estimated monthly searches: {market_totals}")
    countries = "+".join(c.upper().replace("GB", "UK") for c in signals.get("countries") or [])
    engines = "+".join(e.title() for e in signals.get("engines") or [])
    if countries:
        parts.append(f"discovered for {countries}" + (f" via {engines}" if engines else ""))
    if signals.get("bing_volume"):
        parts.append(f"~{signals['bing_volume']:,} Bing searches in 4 weeks")
    trend = signals.get("trend")
    if trend and trend >= 1.1:
        parts.append(f"rising {round((trend - 1) * 100)}%")
    if signals.get("phrases", 0) > 1:
        parts.append(f"{signals['phrases']} related searches")
    if signals.get("recipe_matches"):
        parts.append(f"{min(signals['recipe_matches'], 99)} potential recipe matches")
    if signals.get("seasonal"):
        parts.append("seasonal, coming up soon")
    text = ", ".join(parts)
    return text[:1].upper() + text[1:] if text else "No recorded search signal"


def _topic_priority(candidate: Candidate) -> int:
    return _topic_fit([candidate.keyword, *candidate.phrases])


def _topic_fit(phrases: list[str]) -> int:
    if any(MEAL_INTENT.search(phrase) for phrase in phrases):
        return 2
    if any(RECIPE_INTENT.search(phrase) for phrase in phrases):
        return 1
    return 0


def topic_opportunity(topic: BlogTopic, existing_page: dict | None = None) -> dict:
    signals = topic.signals or {}
    google = signals.get("google_monthly_searches") or {}
    site = signals.get("search_console") or {}
    fit = _topic_fit([topic.keyword, *(topic.related or [])])
    google_points = round(40 * min(1, math.log1p(sum(google.values())) / math.log1p(10_000)))
    site_points = round(30 * min(1, math.log1p(site.get("impressions", 0)) / math.log1p(1_000)))
    position = site.get("position")
    position_points = 10 if position is not None and 4 <= position <= 15 else 0
    if existing_page and existing_page["id"] == topic.post_id:
        recommendation = "Measure the published post in Search Console"
    elif existing_page:
        recommendation = "Review matching published post"
    elif site.get("impressions"):
        recommendation = "Check the ranking page before publishing"
    elif google and fit:
        recommendation = "Review distinct draft and app next step"
    else:
        recommendation = "Gather more Google evidence"
    return {
        "score": google_points + site_points + position_points + 10 * fit if google or site else None,
        "provisional": not {"US", "UK"} <= google.keys() or not site,
        "points": {"google": google_points, "site": site_points, "position": position_points, "fit": 10 * fit},
        "recommendation": recommendation,
        "existing_page": existing_page,
    }


def add_search_console_candidates(candidates: list[Candidate], snapshot: dict, covered: list[str]) -> list[Candidate]:
    """Attach actual site visibility without interpreting it as Google search volume."""
    by_key = {candidate.key: candidate for candidate in candidates}
    for row in sorted(snapshot.get("queries", []), key=lambda metrics: metrics["impressions"], reverse=True):
        keyword = row["name"].lower()
        if not is_relevant(keyword) or row["impressions"] < 20:
            continue
        key = topic_key(keyword)
        if not key or any(overlaps(key, existing) for existing in covered):
            continue
        candidate = by_key.get(key) or Candidate(key, keyword, [keyword], set(), 99)
        if not _topic_priority(candidate) or candidate.search_console:
            continue
        candidate.search_console = row
        by_key[key] = candidate
    return list(by_key.values())


def choose_topics(candidates: list[Candidate], existing_titles: list[str], count: int) -> list[dict]:
    """AI editor picks a varied, safe set from the top candidates; falls back to pure score order."""
    ranked = sorted(
        candidates,
        key=lambda c: (
            bool(c.search_console),
            _topic_priority(c),
            (c.search_console or {}).get("impressions", 0),
            sum(c.google_monthly_searches.values()),
            c.score,
        ),
        reverse=True,
    )
    shortlist = diverse([c for c in ranked if _topic_priority(c)], 30)
    if not shortlist:
        return []
    picks: list[dict] = []
    try:
        listing = "\n".join(
            f"{i}. \"{c.keyword}\" | score {c.score} | {reason_text(c.signals())} | also: {'; '.join(c.phrases[1:5])}"
            for i, c in enumerate(shortlist)
        )
        data = _ask_json(
            "You are the content editor of GlucoForager, a diabetes-friendly recipe and meal-planning app "
            "for people in the US and UK. You choose blog topics from real search data.",
            f"""Pick up to {count} blog topics from this list, best first.
Rules:
- Prioritize practical breakfast, meal planning, carb counting, and recipe searches. Pick topics where a reader
  needs meal ideas, a useful comparison, recipe examples, or a planning task GlucoForager can help with.
- Favor Search Console evidence when it supports a distinct article. It measures this site's visibility.
- Prefer Google monthly estimates when comparing demand for similarly relevant topics. Keep Bing estimates
  separate. The discovery score alone is not search volume or a ranking forecast.
- Skip ingredient yes/no questions unless the actual search calls for a practical cooking or planning task.
- Skip topics where an existing article already serves the same intent. Leave the slot empty if no distinct
  article is justified. Existing posts: {json.dumps(existing_titles)}
- Skip diagnosis, medication, dosing, symptoms, complications and individualized treatment advice.
For each pick give: index, title_idea (a click-worthy, honest title under 65 characters that contains the
search phrase naturally), angle (what the article will give the reader), reason (why it warrants its own page).
Return JSON: {{"picks": [{{"index": 0, "title_idea": "", "angle": "", "reason": ""}}]}}

Candidates:
{listing}""",
            temperature=0.3,
        )
        seen = set()
        for p in (data or {}).get("picks") or []:
            i = p.get("index")
            if isinstance(i, int) and 0 <= i < len(shortlist) and i not in seen:
                seen.add(i)
                picks.append({"candidate": shortlist[i], **{k: str(p.get(k) or "")[:300] for k in ("title_idea", "angle", "reason")}})
        if data is not None and isinstance(data.get("picks"), list):
            return picks[:count]
    except Exception as exc:  # noqa: BLE001
        logger.warning("Blog autopilot: AI topic pick failed, using score order: %s", exc)
    for c in shortlist:
        if len(picks) >= count:
            break
        if all(p["candidate"] is not c for p in picks):
            picks.append({"candidate": c, "title_idea": "", "angle": "", "reason": "Practical meal or recipe query. Check existing coverage before publishing."})
    return picks[:count]


def plan_week(db: Session, *, today: date | None = None, force: bool = False, week_of: date | None = None) -> list[BlogTopic]:
    today = today or date.today()
    week_of = week_of or planning_week(today)
    existing = db.query(BlogTopic).filter(BlogTopic.week_of == week_of).order_by(BlogTopic.id).all()
    if existing and not force:
        return existing
    for t in existing:  # a forced re-plan replaces topics not yet written
        if t.status in {"planned", "reserve"}:
            db.delete(t)
    db.flush()

    from ..api.endpoints.public_recipes import _all_public  # local import: avoids an API<->service cycle

    recipe_names = [r.name for r in _all_public(db) if r.name]
    covered = covered_keys(db)
    candidates = research(covered_keys=covered, recipe_names=recipe_names, today=today)
    candidates = add_search_console_candidates(candidates, load_export(db), covered)
    candidates_to_measure = sorted(
        (candidate for candidate in candidates if _topic_priority(candidate)),
        key=lambda candidate: (bool(candidate.search_console), _topic_priority(candidate), candidate.score),
        reverse=True,
    )[:60]
    if candidates_to_measure:
        with httpx.Client(timeout=15) as client:
            volumes = keyword_volume(client, [candidate.keyword for candidate in candidates_to_measure])
        for candidate in candidates_to_measure:
            candidate.google_monthly_searches = volumes.get(candidate.keyword.casefold().strip(), {})
    if not candidates:
        db.commit()
        logger.warning("Blog autopilot: research returned no candidates for week %s", week_of)
        return []

    titles = [t for (t,) in db.query(BlogPost.title).all() if t]
    draft_days = draft_weekdays(db)
    picks = choose_topics(candidates, titles, len(draft_days) + RESERVES_PER_WEEK)
    taken = {t.planned_for for t in existing if t.status not in {"planned", "reserve"} and t.planned_for}
    days = [week_of + timedelta(days=d) for d in draft_days]
    open_days = [d for d in days if d not in taken and d >= today]
    topics = []
    for i, pick in enumerate(picks):
        c: Candidate = pick["candidate"]
        signals = c.signals()
        planned_for = open_days[i] if i < len(open_days) else None
        topic = BlogTopic(
            week_of=week_of,
            keyword=c.keyword,
            title_idea=pick["title_idea"] or None,
            angle=pick["angle"] or None,
            related=c.phrases[:20],
            signals=signals,
            score=c.score,
            reason=(reason_text(signals) + (f". {pick['reason']}" if pick["reason"] else ""))[:500],
            status="planned" if planned_for else "reserve",
            planned_for=planned_for,
        )
        db.add(topic)
        topics.append(topic)
    db.commit()
    logger.info("Blog autopilot: planned %s topics for week %s", len(topics), week_of)
    return topics


def swap_topic(db: Session, topic: BlogTopic) -> BlogTopic | None:
    """Skip a planned topic and move the best reserve into its slot."""
    day = topic.planned_for
    topic.status = "skipped"
    topic.planned_for = None
    reserve = (
        db.query(BlogTopic)
        .filter(BlogTopic.week_of == topic.week_of, BlogTopic.status == "reserve")
        .order_by(BlogTopic.score.desc())
        .first()
    )
    if reserve and day:
        reserve.status = "planned"
        reserve.planned_for = day
    db.commit()
    return reserve


STUCK_AFTER = timedelta(minutes=30)
INTERRUPTED = "Interrupted (the server restarted while writing) - press Write now to try again"


def release_stuck_drafts(db: Session, older_than: timedelta = STUCK_AFTER) -> int:
    """Mark drafts that never finished as failed so they can be retried.

    A write runs in a background thread; a restart kills it and the topic would
    otherwise stay "drafting" forever.
    """
    cutoff = datetime.utcnow() - older_than
    result = db.execute(
        update(BlogTopic)
        .where(BlogTopic.status == "drafting", BlogTopic.updated_at <= cutoff)
        .values(status="failed", error=INTERRUPTED, updated_at=datetime.utcnow())
    )
    db.commit()
    if result.rowcount:
        logger.warning("Blog autopilot: released %s interrupted draft(s)", result.rowcount)
    return result.rowcount or 0


def claim_topic(db: Session, *, today: date | None = None, topic_id: int | None = None) -> BlogTopic | None:
    """Atomically take today's planned topic (or a specific one), so a draft is written once."""
    query = db.query(BlogTopic.id)
    if topic_id is not None:
        query = query.filter(BlogTopic.id == topic_id, BlogTopic.status.in_(["planned", "reserve", "failed"]))
    else:
        query = query.filter(BlogTopic.planned_for == (today or date.today()), BlogTopic.status == "planned")
    row = query.order_by(BlogTopic.score.desc()).first()
    if not row:
        return None
    result = db.execute(
        update(BlogTopic)
        .where(BlogTopic.id == row.id, BlogTopic.status.in_(["planned", "reserve", "failed"]))
        .values(status="drafting", error=None, updated_at=datetime.utcnow())
    )
    db.commit()
    if result.rowcount != 1:
        return None
    return db.get(BlogTopic, row.id)


# ---------- drafting ----------


def _recipe_links(db: Session, keyword: str, limit: int = 6) -> list[dict]:
    from ..api.endpoints.public_recipes import _all_public, recipe_slug

    words = set(topic_key(keyword).split())
    recipes = _all_public(db)

    def match(r) -> int:
        text = " ".join([r.name or "", " ".join(str(i.get("name", "")) if isinstance(i, dict) else str(i) for i in (r.ingredients or []))])
        return len(words & set(topic_key(text).split()))

    meal = next((m for m in ("breakfast", "lunch", "dinner", "snack") if m in keyword), None)
    ranked = sorted(recipes, key=lambda r: (match(r), r.meal_type == meal), reverse=True)
    picked = [r for r in ranked if match(r) > 0 or (meal and r.meal_type == meal)][:limit]
    carbs = lambda r: (r.nutrition or {}).get("carbs")  # noqa: E731
    return [
        {
            "name": r.name,
            "url": f"{_site()}/recipes/{recipe_slug(r)}",
            "carbs_g": round(float(carbs(r))) if carbs(r) is not None else None,
            "image_url": r.image_url,
        }
        for r in picked
    ]


def _post_links(db: Session, limit: int = 25) -> list[dict]:
    rows = (
        db.query(BlogPost.title, BlogPost.slug)
        .filter(BlogPost.status == "published")
        .order_by(BlogPost.published_at.desc())
        .limit(limit)
        .all()
    )
    return [{"title": t, "url": f"{_site()}/blog/{s}"} for t, s in rows]


def unique_slug(db: Session, text: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")[:70].strip("-") or "post"
    slug, n = base, 2
    while db.query(BlogPost.id).filter(BlogPost.slug == slug).first():
        slug, n = f"{base}-{n}", n + 1
    return slug


_LINK_RE = re.compile(r'<a\s[^>]*href="([^"]+)"[^>]*>(.*?)</a>', re.I | re.S)


def _link_ok(client: httpx.Client, url: str) -> bool:
    try:
        r = client.head(url)
        if r.status_code in (403, 405) or r.status_code >= 500:
            r = client.get(url)
        return r.status_code < 400
    except Exception:  # noqa: BLE001
        return False


def clean_links(content: str, allowed_internal: set[str], check_external: bool = True) -> tuple[str, list[str]]:
    """Keep links to our own known pages and live trusted sources; unwrap anything else."""
    removed: list[str] = []
    client = httpx.Client(timeout=10, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) if check_external else None

    def repl(m: re.Match) -> str:
        url, text = m.group(1).strip(), m.group(2)
        host = urlparse(url).netloc.lower()
        if url.rstrip("/") in allowed_internal or url in allowed_internal:
            return f'<a href="{_html.escape(url)}">{text}</a>'
        if host in TRUSTED_HOSTS and (client is None or _link_ok(client, url)):
            return f'<a href="{_html.escape(url)}" target="_blank" rel="noopener noreferrer">{text}</a>'
        removed.append(url)
        return text

    try:
        return _LINK_RE.sub(repl, content), removed
    finally:
        if client:
            client.close()


def word_count(content: str) -> int:
    return len(re.findall(r"\b\w+\b", re.sub(r"<[^>]+>", " ", content)))


def quality_checks(post: dict, content: str, keyword: str) -> list[str]:
    warnings = []
    words = word_count(content)
    if words < MIN_WORDS:
        warnings.append(f"Short: {words} words. Check that the search question is fully answered.")
    if not any(urlparse(url).hostname in TRUSTED_HOSTS for url, _ in _LINK_RE.findall(content)):
        warnings.append("No source link found. Check any nutrition or health claims before publishing.")
    metadata = " ".join(str(post.get(field) or "") for field in ("title", "seo_title", "seo_description", "excerpt"))
    prose = metadata + " " + re.sub(r"<[^>]+>", " ", content)
    if re.search(r"\b(?:reverse(?:s)? diabetes|prevent(?:s)? (?:blood sugar|glucose) spikes|keep(?:s)? (?:your )?(?:blood sugar|glucose) steady|most adults .{0,40}\d+\s*(?:g|grams))\b", prose, re.I):
        warnings.append("Review glucose promises and broad carb targets before publishing.")
    core = [w for w in topic_key(keyword).split() if len(w) > 2]
    if core and not any(w in (post.get("title") or "").lower() for w in core):
        warnings.append("Search phrase not in the title")
    if not 50 <= len(post.get("seo_description") or "") <= 160:
        warnings.append("Meta description should be 50-160 characters")
    return warnings


DISCLAIMER_HTML = (
    "<hr/><p><em>This article is general information, not medical advice. Everyone's diabetes is different, "
    "so talk to your doctor, diabetes nurse or dietitian before making big changes to your diet or treatment.</em></p>"
)


def _cta_html(keyword: str) -> str:
    if re.search(r"\bbreakfasts?\b", keyword, re.I):
        return (
            "<h2>Find a breakfast to make</h2>"
            f'<p><a href="{_site()}/recipes?meal=breakfast">Browse breakfast recipes</a> '
            "with prep times and estimated carbs per serving.</p>"
        )
    if MEAL_INTENT.search(keyword):
        return (
            "<h2>Plan meals with ingredients you have</h2>"
            f'<p><a href="{_site()}/download">Get the GlucoForager app</a> to find meal ideas '
            "from your ingredients and see estimated carbs per serving.</p>"
        )
    return (
        "<h2>Find a recipe to make</h2>"
        f'<p><a href="{_site()}/recipes">Browse diabetes-friendly recipes</a> '
        "with ingredients, cooking steps and estimated carbs per serving.</p>"
    )


WRITER_SYSTEM = """You write for the GlucoForager blog: practical, warm, evidence-based articles about eating well
with diabetes and prediabetes, for adults in the US and UK. You are careful and accurate: you never invent
statistics, studies, quotes, carb counts or glucose readings. Avoid universal carb targets, promises about
glucose response, and medication or dosing advice. Signpost to the care team where individual advice is
needed. Use short paragraphs, plain English and US spelling with UK terms where helpful. If glucose units
are necessary, show mg/dL and mmol/L only when the values are supported by the source."""


def _writer_prompt(topic: BlogTopic, questions: list[str], recipes: list[dict], posts: list[dict]) -> str:
    return f"""Write a blog post targeting the search phrase: "{topic.keyword}"
Working title idea: {topic.title_idea or '(write your own)'}
Angle: {topic.angle or 'Answer the search directly and practically.'}
Related searches to cover naturally: {json.dumps((topic.related or [])[:12])}
Related autocomplete questions (use only if they help answer the main question): {json.dumps(questions[:12])}

Structure (HTML using only p, h2, h3, ul, ol, li, strong, em, a, table, thead, tbody, tr, th, td):
1. Open with a direct answer in two or three sentences. Avoid repeating the question as an introduction.
2. Give a usable comparison, recipe selection, or meal-planning example. Use headings and tables where the
   reader needs them. Keep the length proportional to the question and omit repetitive sections.
3. Link relevant GlucoForager recipes using these exact URLs. Use carbs_g only where supplied, label it
   estimated per serving, and omit missing figures: {json.dumps([{k: r[k] for k in ('name', 'url', 'carbs_g')} for r in recipes])}
4. Link a related guide if it answers the reader's next question (exact URLs only): {json.dumps(posts)}
5. Add a visible FAQ only if it answers a useful question the body has not covered.
6. Use inline sources for health or nutrition claims. Use a source only when its page directly supports the
   claim. If the evidence cannot be verified, omit the claim: {json.dumps(TRUSTED_SOURCES)}
The application adds the disclaimer and the next action.

Return JSON: {{"title": "under 65 chars, contains the phrase naturally", "seo_title": "under 60 chars",
"seo_description": "up to 155 chars describing the specific recipes, examples or comparison in the article", "excerpt": "1-2 sentences, under 250 chars",
"focus_keyword": "{topic.keyword}", "content_html": "..."}}"""


def write_draft(db: Session, topic: BlogTopic, *, check_links: bool = True) -> BlogPost:
    questions = []
    try:
        questions = autocomplete_questions(topic.keyword)
    except Exception as exc:  # noqa: BLE001
        logger.info("Blog autopilot: question refresh failed: %s", exc)
    topic.questions = questions

    recipes = _recipe_links(db, topic.keyword)
    posts = _post_links(db)
    data = _ask_json(WRITER_SYSTEM, _writer_prompt(topic, questions, recipes, posts), temperature=0.5)
    if not data or not str(data.get("content_html") or "").strip():
        raise RuntimeError("AI returned no article")

    allowed = {r["url"] for r in recipes} | {p["url"] for p in posts} | {f"{_site()}/recipes", f"{_site()}/download"}
    content, removed = clean_links(str(data["content_html"]), allowed, check_external=check_links)
    content = sanitize_html(
        content + _cta_html(topic.keyword) + DISCLAIMER_HTML,
        allowed_tags=RICH_CONTENT_ALLOWED_TAGS,
        allowed_attrs=RICH_CONTENT_ALLOWED_ATTRS,
        max_length=1_000_000,
    )
    title = str(data.get("title") or topic.title_idea or topic.keyword).strip()[:160]
    warnings = quality_checks(data, content, topic.keyword)
    if removed:
        warnings.append(f"Removed {len(removed)} unverified link(s)")
    image_url = next((r["image_url"] for r in recipes if r.get("image_url")), None)
    if not image_url:
        warnings.append("No cover image - upload one before publishing")

    post = BlogPost(
        slug=unique_slug(db, title),
        title=title,
        excerpt=(str(data.get("excerpt") or "").strip()[:280] or None),
        image_url=image_url,
        seo_title=(str(data.get("seo_title") or "").strip()[:220] or None),
        seo_description=(str(data.get("seo_description") or "").strip()[:320] or None),
        focus_keyword=topic.keyword[:120],
        content=content,
        status="draft",
        author_name=AUTHOR_NAME,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(post)
    db.flush()
    topic.post_id = post.id
    topic.status = "drafted"
    topic.signals = {**(topic.signals or {}), "checks": warnings, "words": word_count(content)}
    db.commit()
    return post


def draft_topic(db: Session, topic: BlogTopic, *, notify: bool = True) -> BlogPost | None:
    try:
        post = write_draft(db, topic)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        topic = db.get(BlogTopic, topic.id)
        topic.status = "failed"
        topic.error = str(exc)[:500]
        db.commit()
        logger.exception("Blog autopilot: draft failed for topic %s", topic.id)
        if notify:
            from .email_service import send_blog_autopilot_failed_email

            _notify(db, lambda to: send_blog_autopilot_failed_email(to, topic))
        return None
    if notify:
        from .email_service import send_blog_draft_ready_email

        _notify(db, lambda to: send_blog_draft_ready_email(to, post, topic))
    return post


def notify_recipients(db: Session) -> list[str]:
    explicit = [e.strip() for e in (settings.blog_autopilot_notify_email or "").split(",") if e.strip()]
    if explicit:
        return explicit
    from .settings_service import get_signup_notification_settings

    try:
        recipients = list(get_signup_notification_settings(db).recipients or [])
    except Exception:  # noqa: BLE001
        recipients = []
    return recipients or ["hello@glucoforager.com"]


def _notify(db: Session, send) -> None:
    for to in notify_recipients(db):
        try:
            send(to)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Blog autopilot email to %s failed: %s", to, exc)


# ---------- scheduled jobs ----------


def run_weekly_plan_job() -> None:
    from ..database import SessionLocal
    from .email_service import send_blog_week_plan_email

    db = SessionLocal()
    try:
        if not schedule_enabled(db):
            return
        topics = plan_week(db)
        if topics:
            _notify(db, lambda to: send_blog_week_plan_email(to, topics))
    except Exception:
        logger.exception("Blog autopilot weekly plan failed")
    finally:
        db.close()


def run_draft_day_job() -> None:
    from ..database import SessionLocal

    db = SessionLocal()
    try:
        if not schedule_enabled(db):
            return
        today = date.today()
        if today.weekday() not in draft_weekdays(db):
            return
        week_of = week_monday(today)
        if not db.query(BlogTopic.id).filter(BlogTopic.week_of == week_of).first():
            plan_week(db, today=today, week_of=week_of)
        topic = claim_topic(db, today=today)
        if topic:
            draft_topic(db, topic)
    except Exception:
        logger.exception("Blog autopilot draft day failed")
    finally:
        db.close()
