"use client";

import { Globe, Link2 } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import {
  SearchResults,
  RetrieveResults,
  SearchPanelSkeleton,
} from "./search-results";
import { out, arr, isLoading } from "./tool-part-utils";

registerToolRenderer("web_search", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  const input = part.input as any;
  const query = (input?.queries ?? input?.query) as string | string[] | undefined;
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Web Search" icon={<Globe className="h-3.5 w-3.5" />} />;
  return <SearchResults results={results} source="Web Search" query={query} />;
});

registerToolRenderer("duckduckgo_search", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  const query = (part.input as any)?.query as string | undefined;
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Web Search" icon={<Globe className="h-3.5 w-3.5" />} />;
  return <SearchResults results={results} source="Web Search" query={query} />;
});

registerToolRenderer("retrieve", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Retrieve" icon={<Link2 className="h-3.5 w-3.5" />} />;
  return <RetrieveResults results={results} />;
});

registerToolRenderer("basic_retrieve", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Retrieve" icon={<Link2 className="h-3.5 w-3.5" />} />;
  return <RetrieveResults results={results} />;
});
