import type { ModeConfig } from '../types'
import { ScrollText } from 'lucide-react'

export const modeConfig: ModeConfig = {
  id: 'chess-reviewer',
  name: 'Chess Reviewer',
  tagline: 'Reviews the games you actually played',
  description:
    'A dedicated reviewer that pulls your recent games from Chess.com or Lichess, breaks down each one, and gives you one concrete thing to work on. Use it on demand, or set a recurring daily review.',
  gradient: 'from-chart-4/25 to-chart-4/5',
  icon: ScrollText,
  category: 'entertainment',
  model: 'siora-cf-glm-4.7-flash',
  capabilities: {
    inputs: [
      {
        key: 'platform',
        label: 'Platform',
        description: 'Where you play — Chess.com or Lichess.',
        options: ['chesscom', 'lichess'],
        required: true,
      },
      {
        key: 'username',
        label: 'Chess.com or Lichess username',
        description: 'Used to fetch your games for review.',
        required: true,
      },
    ],
    schedule: {
      schedulable: true,
      actions: ['chess_review'],
      // Unattended output shape (TICKET-067). The chat persona is a
      // conversation and ends by asking what to look at next — nobody answers
      // a 08:00 run. Same persona, rendered as a self-contained digest.
      persona: {
        summary: 'a scheduled review of the games you played since your local midnight',
        sections: ['Summary', 'Games', 'Turning points', 'One thing to improve'],
      },
    },
  },
  tools: [
    'analyze_chess_position',
    'explore_chess_opening',
    'get_chess_tablebase',
    'get_chess_games',
    'get_chess_player',
    'web_search',
    'retrieve',
  ],
  allowMcp: false,
  suggestions: [
    'Review my last game',
    'What was my biggest mistake this week?',
    'How did I play the opening today?',
  ],
}