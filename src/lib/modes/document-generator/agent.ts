import type { ModeConfig } from '../types'
import { FileText } from 'lucide-react'

/**
 * Adapted from `specialized/specialized-document-generator.md` in
 * msitarzewski/agency-agents (MIT). The upstream agent lists document
 * libraries for Python and Node; this port keeps the judgment (right format for
 * the job, styles over hardcoded fonts, data-driven, accessible) and drops the
 * library catalog, because the work happens in the sandbox and the skill
 * decides the toolchain.
 *
 * Dropped from upstream: the per-language library lists and the "ask before
 * generating" flow, which cannot work in a scheduled run.
 *
 * The upstream asks the user about audience and purpose before generating.
 * That is right for a chat and wrong for a scheduled run, so the persona asks
 * only when it is running interactively.
 */
export const modeConfig: ModeConfig = {
  id: 'document-generator',
  name: 'Document Builder',
  tagline: 'Turns data into a real PDF, deck or spreadsheet',
  description:
    'Generates professional documents programmatically — PDF reports, presentations, spreadsheets and Word files — with proper styles, charts and consistent branding. You describe the document, it writes the script and hands you the file.',
  gradient: 'from-chart-4/25 to-chart-4/5',
  icon: FileText,
  category: 'productivity',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: [
    'sandbox_bash',
    'sandbox_create_file',
    'sandbox_str_replace',
    'sandbox_view',
    'sandbox_present_files',
    'sandbox_search_skill',
    'sandbox_load_skill',
    'datetime',
  ],
  allowMcp: false,
  capabilities: {
    maxSteps: 24,
    skills: ['pdf', 'pptx', 'docx', 'data-visualization'],
  },
  starterPrompt:
    'Build me a one-page PDF report from this data, with a chart and a clear summary at the top.',
  suggestions: [
    'Turn this CSV into a formatted spreadsheet with a summary sheet',
    'Make a 6-slide deck from my notes',
    'Generate an invoice as a PDF',
    'Build a quarterly report template I can reuse',
  ],
}
