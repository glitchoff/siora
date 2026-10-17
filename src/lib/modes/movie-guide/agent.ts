import type { ModeConfig } from '../types'

export const modeConfig: ModeConfig = {
  id: 'movie-guide',
  name: 'Movie & Show Guide',
  tagline: 'What to watch next',
  description:
    'Finds movies and shows by mood, genre, or actor with ratings, cast, and plot — plus anime and manga discovery.',
  gradient: 'from-chart-2/25 to-chart-2/5',
  category: 'entertainment',
  model: 'siora-cf-glm-4.7-flash',
  tools: [
    'movie_tv_search',
    'trending_movies',
    'trending_tv',
    'search_anime',
    'get_anime_details',
    'get_seasonal_anime',
    'get_top_anime',
    'search_manga',
    'get_manga_details',
    'get_top_manga',
    'web_search',
    'retrieve',
  ],
  allowMcp: false,
  suggestions: [
    'Recommend a movie like Inception',
    'What\'s trending on TV right now?',
    'Best anime this season',
    'Find a feel-good comedy to watch tonight',
  ],
}