import type { ModeConfig } from '../types'
import { Newspaper } from 'lucide-react'
import { COUNTRIES } from '../countries'

export const modeConfig: ModeConfig = {
  id: 'newspaper',
  name: 'The Daily',
  tagline: 'Your own broadsheet, every morning',
  description:
    'Writes and lays out a real newspaper — masthead, front page, sections, weather — from today’s news, and hands you the page.',
  gradient: 'from-chart-4/25 to-chart-4/5',
  icon: Newspaper,
  category: 'creative',
  model: 'siora-cf-glm-4.7-flash',
  // Sealed: the newspaper is a fixed pipeline (acquire → edit → lay out), so
  // an open tool budget would only let the model wander.
  tools: [
    'web_search',
    'retrieve',
    'weather',
    'datetime',
    'sandbox_bash',
    'sandbox_create_file',
    'sandbox_str_replace',
    'sandbox_view',
    'sandbox_present_files',
    'sandbox_search_skill',
    'sandbox_load_skill',
  ],
  allowMcp: false,
  capabilities: {
    // The layout skill is the agent. Without it this is just a summariser, so
    // it is bundled rather than left to the user's settings.
    skills: ['newspaper-broadsheet', 'news-acquisition'],
    // Explicit setup form — rendered on the agent page and again in the
    // schedule editor. These are the choices a newspaper actually needs, in
    // the order an editor would make them: what it is called, where it is
    // published, what it covers, how it is laid out, and standing instructions.
    inputs: [
      {
        key: 'paper',
        label: 'Masthead',
        description: 'The paper’s name, as it appears at the top. Defaults to “The Daily”.',
        kind: 'text',
      },
      {
        key: 'country',
        label: 'Country',
        description: 'Detected from your connection. Used to weight search results.',
        kind: 'select',
        autoDetect: true,
        options: COUNTRIES.map((c) => c.name),
      },
      {
        key: 'place',
        label: 'Edition place',
        description: 'City or region for the dateline and the weather strip.',
        required: true,
        kind: 'text',
      },
      {
        key: 'beats',
        label: 'Beats',
        description: 'Topics to cover. Pick as many as you like — six is a full paper.',
        required: true,
        kind: 'multi',
        options: [
          'World',
          'Politics',
          'Business',
          'Technology',
          'Science',
          'Health',
          'Climate',
          'Culture',
          'Sport',
          'Local',
        ],
      },
      {
        key: 'sections',
        label: 'Pages',
        description: 'Order of the paper. Defaults to your beats, in the order picked.',
        kind: 'multi',
        options: ['Front Page', 'World', 'Politics', 'Business', 'Technology', 'Science', 'Health', 'Climate', 'Culture', 'Sport', 'Weather'],
      },
      {
        key: 'instructions',
        label: 'Standing instructions',
        description:
          'Anything the editor should always do — tone, what to skip, sources to prefer. Applied to every edition.',
        kind: 'textarea',
      },
    ],
    schedule: {
      schedulable: true,
      // Deterministic pre-fetch: the handler searches every configured beat
      // before any model call, so a scheduled edition gets a fixed candidate
      // set and skips cleanly when there is no news.
      actions: ['newspaper_edition'],
      persona: {
        summary: 'a morning edition of the user’s newspaper',
        sections: ['Masthead', 'Front Page', 'Sections', 'Weather'],
      },
    },
  },
  suggestions: [
    'Give me today’s paper',
    'Front page on AI and chips this week',
    'A Saturday edition — culture and sport',
    'My local paper: what happened in my city today?',
  ],
}
