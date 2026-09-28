"use client";

import { GraduationCap, BookOpen } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import {
  AcademicResults,
  SearchPanel,
  SearchPanelSkeleton,
  type UnifiedResult,
} from "./search-results";
import { ACCENTS } from "./tool-part-themes";
import { out, arr, isLoading } from "./tool-part-utils";

registerToolRenderer("academic_search", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  const query = (part.input as any)?.query as string | undefined;
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Academic Search" icon={<GraduationCap className="h-3.5 w-3.5" />} />;
  return (
    <AcademicResults
      results={results}
      total={o?.total as number | undefined}
      source={o?.source as string | undefined}
      query={query}
    />
  );
});

registerToolRenderer("read_paper_abstract", ({ part }) => {
  const o = out(part);
  if (isLoading(part))
    return <SearchPanelSkeleton label="Reading Papers…" icon={<BookOpen className="h-3.5 w-3.5" />} />;
  if (!o) return null;
  const results = arr<any>(o.results);
  const unified: UnifiedResult[] = results
    .filter((r: any) => r.found)
    .map((r: any) => ({
      title: (r.title as string) || r.paperId || "Paper",
      url: (r.url as string) || "#",
      sub: (r.abstract as string)?.substring(0, 120),
      meta: [r.source, r.year].filter(Boolean).join(" · ") || undefined,
    }));
  if (!unified.length) return null;
  return (
    <SearchPanel
      label={unified.length === 1 ? "Paper" : `Papers (${unified.length})`}
      icon={<BookOpen className="h-3.5 w-3.5" />}
      results={unified}
      {...ACCENTS.lagoon}
    />
  );
});

registerToolRenderer("read_arxiv_paper", ({ part }) => {
  const o = out(part);
  const arxivId = (part.input as any)?.arxivId as string | undefined;
  const section = (part.input as any)?.section as string | undefined;
  if (isLoading(part))
    return (
      <SearchPanelSkeleton
        label={section ? `Reading "${section}"…` : "Loading arXiv Paper…"}
        icon={<BookOpen className="h-3.5 w-3.5" />}
      />
    );
  if (!o) return null;

  const paperUrl = `https://arxiv.org/abs/${arxivId}`;

  // Index response (no section requested)
  if (!section && o.sections) {
    const unified: UnifiedResult[] = (o.sections as string[]).map((s) => ({
      title: s,
      url: paperUrl,
    }));
    return (
      <SearchPanel
        label={`arXiv:${arxivId} — Sections`}
        icon={<BookOpen className="h-3.5 w-3.5" />}
        results={unified}
        {...ACCENTS.lagoon}
      />
    );
  }

  // Section content response
  const unified: UnifiedResult[] = [{
    title: (o.section as string) || section || "Section",
    url: paperUrl,
    sub: (o.content as string)?.substring(0, 120),
    meta: `arXiv:${arxivId}`,
  }];
  return (
    <SearchPanel
      label="arXiv Section"
      icon={<BookOpen className="h-3.5 w-3.5" />}
      results={unified}
      {...ACCENTS.lagoon}
    />
  );
});
