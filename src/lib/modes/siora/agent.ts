import type { ModeConfig } from '../types'
import { Sparkles } from 'lucide-react'

export const modeConfig: ModeConfig = {
  id: 'siora',
  name: 'Siora',
  tagline: 'Your all-purpose assistant',
  description:
    'The main Siora assistant. Answers from any source you turn on — web, code, academic, sports, crypto, sandbox — with full tool use and your model of choice.',
  gradient: 'from-primary/20 to-primary/5',
  icon: Sparkles,
  category: 'general',
  tools: [],
  sourcesFromUser: true,
  allowMcp: true,
  main: true,
  starterPrompt: 'Summarise the most important AI news from the last 24 hours, with sources.',
  suggestions: [
    'Summarize today\'s top news',
    'What\'s happening in crypto right now?',
    'Compare two technical approaches',
    'Help me write a function',
  ],
}