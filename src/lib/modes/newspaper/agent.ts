import type { ModeConfig } from '../types'
import { Newspaper } from 'lucide-react'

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
    // schedule editor, so a scheduled edition is configured, not guessed.
    inputs: [
      {
        key: 'paper',
        label: 'Paper name',
        description: 'The masthead. Leave blank for “The Daily”.',
      },
      {
        key: 'place',
        label: 'Edition place',
        description: 'City or region for the dateline and weather.',
        required: true,
      },
      {
        key: 'beats',
        label: 'Beats',
        description: 'Topics to cover, most important first. Comma-separated.',
        options: [
          'World',
          'Business',
          'Technology',
          'Science',
          'Politics',
          'Culture',
          'Sport',
          'Local',
        ],
        required: true,
      },
      {
        key: 'sections',
        label: 'Sections',
        description: 'Pages to lay out, in order. Defaults to the beats above.',
        options: ['Front Page', 'World', 'Business', 'Technology', 'Culture', 'Sport', 'Weather'],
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
