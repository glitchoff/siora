"use client";

import { useMemo, useSyncExternalStore } from "react";
import { cn } from "#/lib/utils";
import { goTo } from "#/lib/router";

/** True on devices with a fine pointer — a double-click is not a touch gesture. */
function canDoubleClick(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: fine)").matches;
}

const POOLS: [number, string[]][] = [
  [5, [
    "Still awake, <name>?",
    "The world is quiet now",
    "What's keeping you up, <name>?",
    "Some questions don't wait for morning",
    "Still pulling at that thread, <name>?",
    "Insomnia or inspiration, <name>?",
    "What won't let you sleep, <name>?",
    "The night is patient. What's the question?",
    "What's the rabbit hole tonight, <name>?",
    "Down another rabbit hole, <name>?",
    "Just one more tab, right?",
    "The algorithm brought you here. Let's see where you go.",
    "What are we convincing ourselves of at this hour?",
    "Last video, last article, last question. Sure.",
    "Whatever it is, it's worth looking up.",
  ]],

  [8, [
    "Good morning, <name>",
    "Morning, <name>",
    "Good morning",
    "A fresh start",
    "The world is waking up",
    "What are we looking up first, <name>?",
    "Morning. What's the first question?",
    "Let's see what today uncovers",
    "What's worth knowing today, <name>?",
    "A good question is a good start",
    "What's on your mind, <name>?",
    "Coffee first, or questions first?",
    "What did you wake up wondering about, <name>?",
    "The internet is open. What are we finding?",
    "Morning. Let's go find something interesting.",
  ]],

  [12, [
    "What are you curious about, <name>?",
    "What's worth looking up?",
    "What's the idea, <name>?",
    "What are we figuring out?",
    "Ask anything. We'll find out.",
    "What don't you know yet, <name>?",
    "What's the thing you've been meaning to look up?",
    "Every answer opens two more questions",
    "What have you been wondering about, <name>?",
    "What's the question?",
    "Something you read? Something you heard? Let's dig.",
    "What's the thing you almost googled three times today?",
    "What did someone say that you wanted to fact-check?",
    "What corner of the internet are we going to today?",
    "Recommend me something. Or ask me something.",
  ]],

  [15, [
    "Still in the flow, <name>?",
    "What are you working through, <name>?",
    "What's next, <name>?",
    "Still on that thing, <name>?",
    "What's the sticking point, <name>?",
    "Getting somewhere interesting, <name>?",
    "What's the next question?",
    "What did that last search lead to?",
    "Fell down a rabbit hole, <name>?",
    "What started as five minutes is now an hour. What is it?",
    "What did you find that made you want to find more?",
    "Still reading, <name>?",
    "What's the tab you can't close?",
    "What's the thing you can't stop thinking about?",
    "Where did the afternoon take you, <name>?",
  ]],

  [18, [
    "The evening is yours, <name>",
    "What did you find today, <name>?",
    "One more question before the day ends?",
    "Anything worth exploring tonight, <name>?",
    "What's still unsettled, <name>?",
    "What stayed with you today, <name>?",
    "What's worth one more look, <name>?",
    "What are we watching tonight, <name>?",
    "Need a recommendation, <name>?",
    "What are we getting into tonight?",
    "Evening. Good time for the questions you didn't have time for.",
    "What's the thing you bookmarked and never got back to?",
    "What did someone recommend you that you haven't checked out yet?",
    "Nothing on? Let's find something.",
    "What do you feel like tonight, <name>?",
  ]],

  [22, [
    "Still curious, <name>?",
    "What stayed on your mind today?",
    "Anything left unsolved, <name>?",
    "One last idea?",
    "Still on it, <name>?",
    "The hard questions tend to come out at night",
    "What didn't get answered today, <name>?",
    "One more question, <name>?",
    "What are you still turning over, <name>?",
    "What's the thing you can't stop thinking about?",
    "Late is fine. Good questions keep no schedule.",
    "What are we watching, reading, or falling into tonight?",
    "Doomscrolling or actually looking for something, <name>?",
    "What's the one thing you keep almost searching?",
    "What did the thread lead to, <name>?",
  ]],

  [23, [
    "Burning the midnight oil, <name>?",
    "Still chasing something, <name>?",
    "The night isn't done with you yet",
    "One more rabbit hole, <name>?",
    "Just one more search. Sure.",
    "It's late. The question must be worth it.",
    "Still here. What are we looking for?",
    "Some things only get looked up at this hour",
    "You and the question. Everyone else is asleep.",
    "Late enough to be honest. What's the real question, <name>?",
    "The search bar doesn't judge. What is it, <name>?",
    "Whatever brought you here at this hour — let's find it.",
    "No context needed. Just ask.",
    "The night shift. What are we finding, <name>?",
    "Still going, <name>? Let's find it.",
  ]],
];

function getPoolForHour(hour: number): string[] {
  for (const [cutoff, pool] of POOLS) {
    if (hour < cutoff) return pool;
  }
  return POOLS[POOLS.length - 1]![1];
}

function seededRandom(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0xffffffff;
}

function hasNameToken(phrase: string): boolean {
  return phrase.includes("<name>");
}

function pickRaw(name?: string | null): string {
  const now = new Date();
  const hour = now.getHours();
  const dateKey = now.toDateString();

  const pool = getPoolForHour(hour);
  const displayName = name?.trim().split(/\s+/)[0];

  const nameBias = seededRandom(`${dateKey}:${hour}:bias`) < 0.6;

  const candidates =
    displayName && nameBias
      ? pool.filter(hasNameToken)
      : pool.filter((p) => !hasNameToken(p));

  const finalPool = candidates.length > 0 ? candidates : pool;

  return finalPool[
    Math.floor(seededRandom(`${dateKey}:${hour}:text`) * finalPool.length)
  ]!;
}

const emptySubscribe = () => () => {};

export function Greeting({
  name,
  compact,
}: {
  name?: string | null;
  compact?: boolean;
}) {
  const hydrated = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const rawPhrase = useMemo(() => (hydrated ? pickRaw("User") : null), [hydrated]);

  const displayName = name?.trim() || "User";
  const hidden = rawPhrase === null;

  const [prefix, suffix = ""] = (rawPhrase ?? "").split("<name>");
  const usesName = rawPhrase !== null && hasNameToken(rawPhrase);

  // Easter egg: double-click your own name to change it. Opens Settings →
  // General and focuses the name field there — one implementation of the rename,
  // no second copy of the value to drift, and nothing extra in the /c/new bundle.
  // Desktop only: a double-tap fights zoom on touch, and a stray tap on the
  // greeting should not navigate anywhere.
  const editable = !hidden && usesName && displayName !== "User";

  function handleDoubleClick() {
    if (!editable || !canDoubleClick()) return;
    goTo("/settings?tab=general");
  }

  return (
    <div className="flex flex-col select-none">
      {/* Capped at `max-w-[19ch]` so the greeting always wraps to at least two
          lines. A single line of display type reads as a label; two lines read as
          a headline, and the block above the agents needs that weight. The cap is
          in `ch` so it holds at every size the phrase is set at. */}
      <h1
        aria-hidden={hidden || undefined}
        className={cn(
          "max-w-[19ch]",
          compact
            ? "font-serif text-xl sm:text-2xl font-normal tracking-[-0.01em] text-foreground leading-[1.2]"
            : "font-serif text-[2rem] sm:text-[2.25rem] font-normal tracking-[-0.02em] text-foreground leading-[1.12] text-balance",
        )}
      >
        {hidden ? (
          <span
            aria-hidden
            className="inline-block h-[1em] w-[min(18rem,60%)] rounded-full bg-muted-foreground/15 align-middle"
          />
        ) : usesName ? (
          <>
            {prefix}
            <span
              className={cn(
                // The name is the same family as the phrase, set heavier, so it
                // reads as emphasis inside the sentence instead of a second
                // typeface bolted in. Fraunces ships 500 and 700 here; 700 is
                // the only heavier weight available without a new font request.
                "font-[weight:700]",
                editable ? "cursor-text" : undefined,
              )}
              onDoubleClick={editable ? handleDoubleClick : undefined}
              title={editable ? "Double-click to change your name" : undefined}
            >
              {displayName}
            </span>
            {suffix}
          </>
        ) : (
          rawPhrase
        )}
      </h1>
    </div>
  );
}