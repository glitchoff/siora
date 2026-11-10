import type { ModeConfig } from '../types'
import { ChessKnight } from 'lucide-react'

export const modeConfig: ModeConfig = {
  id: 'chess-teacher',
  name: 'Chess Teacher',
  tagline: 'Your personal chess coach',
  description:
    'A patient coach who explains openings, middlegame plans, endgame technique, and tactics at your level. Analyze positions, learn patterns, and level up your game.',
  gradient: 'from-chart-3/25 to-chart-3/5',
  icon: ChessKnight,
  category: 'general',
  model: 'siora-cf-glm-4.7-flash',
  capabilities: {
    inputs: [
      {
        key: 'username',
        label: 'Chess.com or Lichess username',
        description: 'Used to fetch your games for review.',
      },
    ],
    schedule: {
      schedulable: false,
      actions: [],
    },
  },
  tools: [
    'analyze_chess_position',
    'explore_chess_opening',
    'get_chess_puzzle',
    'get_chess_tablebase',
    'get_chess_games',
    'get_chess_player',
    'web_search',
    'retrieve',
  ],
  allowMcp: false,
  starterPrompt: 'Review my last 3 chess games and tell me my biggest recurring mistake.',
  suggestions: [
    'How do I stop hanging pieces in the middlegame?',
    'Explain the idea behind the Sicilian Defence',
    'Review my last game and tell me my biggest weakness',
    'Teach me the Italian Game for White',
    'What\'s the best way to study endgames?',
    'Explain why my last move was a blunder',
    'Give me a middlegame puzzle to solve',
  ],
}