---
name: newspaper-broadsheet
description: Lay out a daily newspaper as a single printable HTML broadsheet — masthead, front page, sections, pull quotes, weather strip. Use when the user wants a newspaper, a front page, a morning edition, or news laid out as a page rather than a list.
---

# Newspaper Broadsheet

Turn acquired stories into a page that looks like a newspaper. The layout is
most of the value: a list of summaries is not a newspaper, a page is.

## What is in this skill

```
SKILL.md                 this file — the procedure
reference/editorial.md   house style: headline, standfirst, inverted pyramid
templates/broadsheet.html  base layout (self-contained CSS, no web fonts)
templates/section.html     one section block
scripts/build.py         manifest JSON -> finished newspaper.html (stdlib only)
```

## Procedure

**1. Read the reference.** `reference/editorial.md` has the writing rules. Read
it before drafting; it is short.

**2. Copy the template into the workspace.** Do not edit files in
`/workspace/.skills/` — that directory is re-extracted on every load, so edits
there are lost.

```bash
cp -r /workspace/.skills/newspaper-broadsheet/templates /workspace/templates
cp /workspace/.skills/newspaper-broadsheet/scripts/build.py /workspace/build.py
```

**3. Write a manifest.** One JSON file describing the edition. See
`templates/manifest.example.json`. The shape:

```json
{
  "paper": "The Evening Standard",
  "edition": "Morning Edition",
  "date": "Friday 30 October 2026",
  "place": "London",
  "lead": {
    "headline": "Chip exports fall for a third month",
    "standfirst": "Analysts expect the slump to deepen before spring.",
    "byline": "Wire reports",
    "source": "Reuters",
    "url": "https://example.com/story",
    "paragraphs": ["First paragraph.", "Second paragraph."],
    "pullQuote": "optional — one striking line from the story"
  },
  "sections": [
    {
      "title": "Business",
      "stories": [
        {
          "headline": "Headline states the news",
          "standfirst": "Under 25 words.",
          "source": "The Verge",
          "url": "https://example.com/b",
          "paragraphs": ["..."]
        }
      ]
    }
  ],
  "weather": {
    "place": "London",
    "temperature": 11,
    "conditions": "Overcast",
    "high": 14,
    "low": 7
  }
}
```

`lead` is the front-page story — the biggest thing on the page. Pick one.
Everything else goes in `sections`, in the order the user would read them.

**4. Build.**

```bash
python3 /workspace/build.py /workspace/manifest.json /workspace/newspaper.html
```

It prints the output path and the byte count. If it exits non-zero, the message
names the missing or malformed key — fix the manifest, do not hand-write HTML.

**5. Present.** `sandbox_present_files` on `/workspace/newspaper.html`.

## Rules

- **The manifest is the source of truth.** Never hand-edit the generated HTML;
  edit the manifest and rebuild. Hand edits are how a page ends up with a story
  in two places and a broken column.
- **Every story needs `source` and `url`.** The builder renders them; a story
  without a source is a story you invented. Drop it instead.
- **Drop empty sections.** No sport today means no sport page. Do not write
  "no sport news today" filler.
- **Keep the template's CSS.** It is self-contained on purpose — the sandbox may
  have no network, so a CDN stylesheet or web font would render as unstyled
  text. If you need a new visual element, add it to the manifest and extend
  `build.py`, not the HTML.
- **Paragraphs are plain text.** No markdown, no HTML — the builder escapes
  them. A literal `<` in a headline must survive as text.
