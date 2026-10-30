#!/usr/bin/env python3
"""Build a newspaper HTML page from a manifest.

    python3 build.py manifest.json newspaper.html

Stdlib only — the sandbox image has no pip extras. Every value from the
manifest is HTML-escaped, so a headline containing "<" renders as text.

The CSS lives here rather than in the template because the output is a single
self-contained file: no network at render time, no web fonts, no CDN.
"""

import html
import json
import sys
from pathlib import Path

CSS = """
:root {
  --ink: #14120f;
  --ink-soft: #4a453d;
  --rule: #c9c2b6;
  --paper: #faf7f2;
  --accent: #8a1c1c;
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  line-height: 1.55;
}
.page {
  max-width: 74rem;
  margin: 0 auto;
  padding: 1.5rem 1rem 4rem;
}
/* ── masthead ─────────────────────────────────────────────── */
.masthead {
  text-align: center;
  border-bottom: 3px double var(--ink);
  padding-bottom: 0.75rem;
}
.masthead h1 {
  margin: 0;
  font-size: clamp(2.1rem, 7vw, 4.5rem);
  line-height: 1;
  letter-spacing: -0.02em;
  font-weight: 700;
}
.masthead .edition {
  margin-top: 0.4rem;
  font-size: 0.72rem;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: var(--ink-soft);
}
.dateline {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--rule);
  padding: 0.4rem 0;
  margin-bottom: 1.25rem;
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-soft);
}
/* ── lead story ───────────────────────────────────────────── */
.lead {
  border-bottom: 2px solid var(--ink);
  padding-bottom: 1.25rem;
  margin-bottom: 1.5rem;
}
.lead h2 {
  margin: 0 0 0.5rem;
  font-size: clamp(1.6rem, 4.6vw, 2.9rem);
  line-height: 1.08;
  letter-spacing: -0.015em;
}
.standfirst {
  margin: 0 0 0.9rem;
  font-size: clamp(1rem, 2.2vw, 1.2rem);
  color: var(--ink-soft);
  font-style: italic;
}
.lead .body { columns: 2 18rem; column-gap: 2rem; }
.lead .body p:first-child::first-letter {
  float: left;
  font-size: 3.4em;
  line-height: 0.82;
  padding: 0.06em 0.1em 0 0;
  font-weight: 700;
}
p { margin: 0 0 0.85rem; }
.byline {
  font-size: 0.72rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ink-soft);
  margin-bottom: 0.75rem;
}
.pullquote {
  margin: 1rem 0;
  padding: 0.5rem 0 0.5rem 1rem;
  border-left: 3px solid var(--accent);
  font-size: 1.15rem;
  font-style: italic;
  break-inside: avoid;
}
/* ── sections ─────────────────────────────────────────────── */
.section { border-bottom: 1px solid var(--rule); padding-bottom: 1.25rem; margin-bottom: 1.5rem; }
.section > h3 {
  margin: 0 0 0.9rem;
  font-size: 0.8rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 0.3rem;
}
.stories { columns: 2 20rem; column-gap: 2rem; }
.story { break-inside: avoid; margin-bottom: 1.2rem; }
.story h4 {
  margin: 0 0 0.3rem;
  font-size: 1.12rem;
  line-height: 1.2;
}
.story .standfirst { font-size: 0.92rem; margin-bottom: 0.5rem; }
.story p { font-size: 0.92rem; }
/* ── weather ──────────────────────────────────────────────── */
.weather {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem 1.25rem;
  background: var(--ink);
  color: var(--paper);
  padding: 0.7rem 1rem;
  margin-bottom: 1.5rem;
  font-size: 0.82rem;
  letter-spacing: 0.04em;
}
.weather .temp { font-size: 1.35rem; font-weight: 700; letter-spacing: 0; }
.weather .label { text-transform: uppercase; letter-spacing: 0.16em; font-size: 0.68rem; opacity: 0.75; }
/* ── sources ──────────────────────────────────────────────── */
a { color: var(--accent); text-decoration-thickness: 1px; text-underline-offset: 2px; }
.src { font-size: 0.72rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-soft); }
.colophon {
  border-top: 3px double var(--ink);
  margin-top: 2rem;
  padding-top: 0.75rem;
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-soft);
  text-align: center;
}
@media (max-width: 34rem) {
  .page { padding: 1rem 0.85rem 3rem; }
  .lead .body, .stories { columns: 1; }
  .weather { gap: 0.35rem 0.9rem; }
}
@media print {
  body { background: #fff; }
  .page { max-width: none; padding: 0; }
}
"""


def esc(value) -> str:
    """Escape for text content. None and missing keys become ''."""
    return html.escape(str(value if value is not None else ""), quote=True)


def source_line(story: dict) -> str:
    """The 'Source · link' footer under a story."""
    src = esc(story.get("source")).strip()
    url = str(story.get("url") or "").strip()
    if not src and not url:
        return ""
    if url and (url.startswith("http://") or url.startswith("https://")):
        label = src or "Source"
        return f'<p class="src">{label} · <a href="{esc(url)}" rel="noopener noreferrer">{esc(url.split("//", 1)[-1].split("/")[0])}</a></p>'
    return f'<p class="src">{src}</p>' if src else ""


def paragraphs(items) -> str:
    if not isinstance(items, list):
        return ""
    return "".join(f"<p>{esc(p)}</p>" for p in items if str(p).strip())


def render_lead(lead: dict) -> str:
    if not lead:
        return ""
    pull = ""
    if str(lead.get("pullQuote") or "").strip():
        pull = f'<blockquote class="pullquote">{esc(lead["pullQuote"])}</blockquote>'
    byline = f'<p class="byline">{esc(lead["byline"])}</p>' if str(lead.get("byline") or "").strip() else ""
    return f"""<article class="lead">
  <h2>{esc(lead.get("headline"))}</h2>
  {f'<p class="standfirst">{esc(lead["standfirst"])}</p>' if str(lead.get("standfirst") or "").strip() else ""}
  {byline}
  <div class="body">{paragraphs(lead.get("paragraphs"))}{pull}</div>
  {source_line(lead)}
</article>"""


def render_story(story: dict) -> str:
    stand = (
        f'<p class="standfirst">{esc(story["standfirst"])}</p>'
        if str(story.get("standfirst") or "").strip()
        else ""
    )
    return f"""<article class="story">
  <h4>{esc(story.get("headline"))}</h4>
  {stand}
  {paragraphs(story.get("paragraphs"))}
  {source_line(story)}
</article>"""


def render_section(section: dict) -> str:
    stories = [s for s in section.get("stories") or [] if str(s.get("headline") or "").strip()]
    if not stories:
        return ""  # empty sections are dropped, never padded
    body = "".join(render_story(s) for s in stories)
    return f"""<section class="section">
  <h3>{esc(section.get("title"))}</h3>
  <div class="stories">{body}</div>
</section>"""


def render_weather(w: dict) -> str:
    if not w:
        return ""
    parts = ['<span class="label">Weather</span>']
    if w.get("place"):
        parts.append(f'<span>{esc(w["place"])}</span>')
    if w.get("temperature") is not None:
        parts.append(f'<span class="temp">{esc(w["temperature"])}°</span>')
    if w.get("conditions"):
        parts.append(f"<span>{esc(w['conditions'])}</span>")
    if w.get("high") is not None and w.get("low") is not None:
        parts.append(f'<span>H {esc(w["high"])}° · L {esc(w["low"])}°</span>')
    return f'<div class="weather">{"".join(parts)}</div>'


def build(manifest: dict) -> str:
    lead = render_lead(manifest.get("lead") or {})
    sections = "".join(render_section(s) for s in manifest.get("sections") or [])
    if not lead and not sections:
        raise SystemExit("build.py: manifest has no lead story and no non-empty sections")

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(manifest.get("paper") or "The Daily")}</title>
<style>{CSS}</style>
</head>
<body>
<div class="page">
  <header class="masthead">
    <h1>{esc(manifest.get("paper") or "The Daily")}</h1>
    {f'<p class="edition">{esc(manifest["edition"])}</p>' if manifest.get("edition") else ""}
  </header>
  <div class="dateline">
    <span>{esc(manifest.get("date"))}</span>
    <span>{esc(manifest.get("place"))}</span>
  </div>
  {render_weather(manifest.get("weather") or {})}
  {lead}
  {sections}
  <footer class="colophon">Compiled by The Daily · every story is linked to its source</footer>
</div>
</body>
</html>
"""


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit("usage: build.py <manifest.json> <output.html>")
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    try:
        manifest = json.loads(src.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise SystemExit(f"build.py: no manifest at {src}")
    except json.JSONDecodeError as err:
        raise SystemExit(f"build.py: manifest is not valid JSON — {err}")
    if not isinstance(manifest, dict):
        raise SystemExit("build.py: manifest must be a JSON object")

    page = build(manifest)
    dst.write_text(page, encoding="utf-8")
    print(f"{dst} ({len(page.encode('utf-8'))} bytes)")


if __name__ == "__main__":
    main()
