"use client";

import { Terminal } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { CodeSearchResults, SearchPanelSkeleton } from "./search-results";
import { out, arr, isLoading } from "./tool-part-utils";

registerToolRenderer("grep_search", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  const query = (part.input as any)?.query as string | undefined;
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Code Search" icon={<Terminal className="h-3.5 w-3.5" />} />;
  return (
    <CodeSearchResults results={results} total={o?.total as number | undefined} query={query} />
  );
});
