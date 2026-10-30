---
name: news-acquisition
description: Find, triage and verify today's news from wire services, primary sources and reputable outlets. Use when the user wants today's news, a news briefing, stories about a topic or place, or before writing any news article — it decides what is worth reporting and proves each story is real.
---

# News acquisition

The hard part of news is not writing. It is deciding **what is true, what is
new, and what is worth space**. This skill is the front half of a newspaper:
acquire, triage, verify — then hand the editor something defensible.

## The one rule

**A search snippet is not a source.** `web_search` returns each result with a
snippet cut at 240 characters — enough to decide whether to open a page, not
enough to write from. A story written from snippets is a story you invented in
the gaps. Retrieve the page, or drop the story.

## Procedure

**1. Fix the window.** Today's news means roughly the last 24 hours. Call
`datetime` and anchor to it — do not assume. For a weekly or topical edition,
widen deliberately and say so.

**2. Search in three angles.** `web_search` takes up to 3 queries at once; use
all three rather than issuing one broad query:

- **What happened** — the day's hard news: `"top news {date}"`,
  `"breaking news today"`.
- **The user's beat** — whatever they named: a topic, company, city, team.
- **The secondary** — one lighter or specialist strand (science, culture,
  local). A paper with only one register reads like a feed.

Set `location` to the user's country code for regional relevance. For a local
paper, name the city in the query — "news today" returns national wires.

**3. Triage before reading.** From the results, shortlist by:

- **New** — the event happened in the window, not last month.
- **Consequential** — it changes something: a decision, a number, a rule.
- **Specific** — a named actor and a concrete event. "Experts worry about AI"
  fails; "Regulator opens inquiry into X" passes.
- **Distinct** — not the same wire story at six outlets.

Target 6–10 candidates to end with 5–9 stories. Shortlisting more than you need
is fine; retrieving more than you need is a waste of turns.

**4. Retrieve what you shortlisted.** Call `retrieve` on each shortlisted URL.
Content comes back in 4000-character chunks — `page: 1` is the lede and the
first quotes, which is usually all a news story needs. Ask for `page: 2` only
when the story turns on detail further down. Request `links: true` only when you
need the story's own citations.

**5. Verify each story on four points.**

| Check | Fail looks like |
|---|---|
| **Date** | The page has no date, or it is older than the window |
| **Actor** | No named organisation or person — "sources say" with no who |
| **Number** | A figure with no source, or two sources disagreeing |
| **Origin** | Only aggregators carry it, no primary outlet or filing |

A story failing **date** or **origin** is dropped. One failing only **number** is
kept if you can state the range or drop the figure. One failing **actor** is kept
only if the primary source itself is the anonymity.

**6. Prefer the primary source.** If a wire report says "according to a
filing", look for the filing. The company's own announcement, a regulator's
notice, a court record, or the agency's own wire beats every retelling. This is
also the cheapest way to get a quote you can actually attribute.

**7. Hand off.** Produce a structured list — one entry per story:

```
HEADLINE      states the news, sentence case, no full stop
STANDfirst    one sentence, < 25 words, adds the stakes
SOURCE        outlet name
URL           the page you retrieved (not the search result)
DATE          publication date you saw on the page
FACTS         2-4 bullet points, each traceable to the page
QUOTE         optional, verbatim, attributed
```

That is what the editor and the layout skill consume. Do not write the article
prose here — this skill stops at verified facts.

## Failure modes to avoid

- **Padding.** Filling the space because the layout has room. The layout
  handles short editions; a padded one is worse than a thin one.
- **Snippet inflation.** Expanding a 240-character snippet into three
  paragraphs by inference. This is the most common way a generated paper
  contains fiction.
- **Wire echo.** Six outlets running one agency story is one story. Pick the
  origin and note that others carried it.
- **Recency theatre.** "Breaking" on something 36 hours old because it ranks
  well. The window is the window.
- **False balance.** Two sources with wildly unequal standing presented as a
  dispute. Say which is which.
