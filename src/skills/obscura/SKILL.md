---
name: obscura
description: Drive Obscura, the headless browser in this sandbox, to read pages that a search snippet cannot answer. Use when the user wants the real content of a URL, a page's pricing/table/changelog, a screenshot of a site or of its mobile layout, several pages at once, or proof that a site renders. Covers fetch, eval, screenshot, scrape, PDF and the CDP server, plus the flags that actually work.
---

# Obscura

A Rust headless browser that embeds V8 and owns its own DOM and rendering
pipeline. No Chromium. It is already installed in this container as
`obscura` (on `$PATH`), with rendering and stealth compiled in.

Treat it as a browser, not a scraper: it renders, runs JavaScript, and can hand
back a picture.

## The one rule

**Open the page. Never answer from memory.** Everything below exists to make
that cheap; nothing below justifies skipping it.

## The four commands you actually use

```bash
obscura fetch <url> --dump text          # rendered text — start here
obscura fetch <url> --eval "<js>"        # one value out of the page
obscura fetch <url> --screenshot out.png # a picture of the page
obscura scrape <url1> <url2> ...         # many URLs in one go
```

Add `--quiet` for script-friendly output. Add `--stealth` to present a
consistent browser fingerprint (TLS, headers, user agent, navigator, WebGL,
tracker blocking) — useful when a page behaves differently for bots.

### `--dump` modes

| Mode | What you get | Use for |
|---|---|---|
| `text` | Rendered DOM text | The default. Articles, docs, pricing copy. |
| `original` | Raw HTTP body, no JS | APIs, feeds, raw HTML, "is this server-rendered" |

`--dump original` bypasses the DOM entirely. If JavaScript is the question, it is
the wrong flag.

### `--eval`

Runs a snippet in the page and prints the result. This is the cheapest way to
get one fact without dragging a whole page into the conversation.

```bash
obscura fetch https://example.com --eval "document.title"
obscura fetch https://example.com --eval "document.querySelectorAll('h2').length"
obscura fetch https://example.com --eval "JSON.stringify([...document.querySelectorAll('table tr')].map(r => r.innerText))"
```

Prefer `--eval` over `--dump text` when you only need a number, a count, or one
table.

### `--screenshot`

Writes a PNG. One URL per call. An omitted `--wait` uses adaptive settling with
a five-second cap; `--wait N` is a fixed delay in seconds.

```bash
# Above the fold
obscura fetch https://example.com --screenshot hero.png

# The bottom of a long page
obscura fetch https://example.com \
  --eval "window.scrollTo(0, document.documentElement.scrollHeight)" \
  --screenshot bottom.png
```

A screenshot is **only delivered if you present it**:

```
sandbox_present_files({ path: "hero.png" })
```

A path in a code block is not a deliverable.

### `scrape` — many pages

```bash
obscura scrape <url1> <url2> <url3> \
  --concurrency 5 --format json --quiet \
  --eval "document.querySelector('h1')?.innerText"
```

`scrape` is for when the output does not need one screenshot per URL. For a
single page, `fetch` is simpler.

## Time and settling

- `--timeout N` bounds **navigation**, in seconds.
- `--wait N` is a fixed post-navigation delay, in seconds.
- Omitted `--wait` = adaptive settling, five-second cap.

A page that never settles (an infinite animation, a websocket that keeps
repainting) will hit the cap. Raise the script deadline for heavy SPAs:

```bash
OBSCURA_SCRIPT_DEADLINE_MS=60000 obscura fetch <url> --dump text
```

Also available: `OBSCURA_MODULE_BUDGET_MS`, and
`--v8-flags "--max-old-space-size=4096"` for a page that exhausts the heap.

## Local and private addresses

A `http://127.0.0.1:N` or any RFC1918/link-local address needs the **global**
flag — it goes before the subcommand:

```bash
obscura --allow-private-network fetch http://127.0.0.1:3000 --dump text
```

Without it: `Access to private/internal IP address 127.0.0.1 is not allowed`.
This is how you check a dev server running in this container.

## PDF

```bash
obscura fetch <url> --pdf page.pdf
```

Raster-backed print output. Supports paper size, margins, landscape, scale,
backgrounds and page ranges. It does **not** give selectable text, tagged PDF,
outlines or headers/footers — if the user needs those, say so instead of
delivering a PDF that fails their requirement.

## CDP, when the CLI is not enough

For clicking, typing, or a full-page capture with viewport control, start the
server and drive it from `puppeteer-core` or Playwright's
`chromium.connectOverCDP`:

```bash
obscura serve --port 9222 &
```

- Standard `page.screenshot()` gives viewport and full-page capture.
- `page.pdf()` gives raster-backed print output.
- Raw CDP: `Page.captureScreenshot`, `Page.startScreencast`, `Page.printToPDF`.
  A screencast client **must** ack every `Page.screencastFrame` with
  `Page.screencastFrameAck`, or frames stop.
- **v0.2.3 refuses a non-loopback bind without `OBSCURA_CDP_TOKEN`** (≥32 bytes).
  Keep it on loopback and this never comes up.
- A server started with `&` is a process — it dies when the container sleeps
  (~10 minutes idle). Restart it before you reconnect.

## MCP mode (rarely what you want here)

`obscura mcp` (stdio) or `obscura mcp --http --port 3000`. Render-enabled builds
expose `browser_screenshot` and `browser_pdf` over MCP. This is for wiring
Obscura into an MCP host, not for reading one page — use `fetch`.

## Limits you must state rather than paper over

Obscura is **not** a bundled Chrome. These can differ from Chromium:

- long-tail CSS and newer layout features
- service workers and some Web APIs
- native media playback
- GPU and compositor effects
- platform font rasterisation

When the user is asking about rendering *fidelity* — "does my site look right in
Chrome" — say that the engine is not Chrome, and describe what you saw. Do not
present an engine difference as a bug in their site.

## Reading a big page without flooding the context

`--dump text` on a long page returns a lot. Instead:

```bash
obscura fetch <url> --dump text > page.txt
wc -l page.txt
grep -n "pricing\|per month\|/mo" page.txt | head -40
sed -n '120,180p' page.txt
```

Write to a file, then `grep` and slice with `sandbox_view`. The model reads
slices; the file holds the whole page.
