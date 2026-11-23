"use client";
/**
 * tool-part.tsx — public barrel.
 *
 * Imports all renderer registrations (side-effects) and re-exports the public
 * API consumed by message-item and other call sites. Ported from siora-chat.
 */
// ── Renderer registrations (side-effects) ──────────────────────────────────────
import "./tool-renderers-web"
import "./tool-renderers-academic"
import "./tool-renderers-code"
import "./tool-renderers-entertainment"
import "./tool-renderers-sports"
import "./tool-renderers-misc"
import "./tool-renderers-sandbox"
import "./tool-renderers-crypto"
import "./tool-renderers-memory"
import "./tool-renderers-mcp"
import "./tool-renderers-code-mode"
import "./tool-renderers-schedules"
import "./tool-renderers-notes"
// ── Public re-exports ─────────────────────────────────────────────────────────
export { GroupedToolParts } from "./tool-part-grouped"
export { groupMessageParts, isToolPart } from "./tool-part-grouping"
export { ToolPartContent, ToolPartAppWrapper } from "./tool-part-content"