/**
 * Directory buckets for published chats. Publications carry no category at
 * publish time, so the directory classifies by keyword over title + snippet.
 * Order matters: first match wins, `General` is the fallback. Deliberately
 * small — a directory with 30 buckets is a filing cabinet nobody opens.
 */
export const PUBLISH_CATEGORIES = [
  'Study & Placements',
  'Code & Engineering',
  'Research',
  'Writing & Content',
  'Business & Marketing',
  'General',
] as const

export type PublishCategory = (typeof PUBLISH_CATEGORIES)[number]

const RULES: { category: PublishCategory; pattern: RegExp }[] = [
  {
    category: 'Study & Placements',
    pattern:
      /\b(dsa|placement|interview|exam|study|leetcode|algorithm|data structure|graph|dynamic programming|binary tree)\b/i,
  },
  {
    category: 'Code & Engineering',
    pattern:
      /\b(code|bug|react|typescript|api|deploy|database|sql|sandbox|script|python|javascript|build|debug|docker|cloudflare)\b/i,
  },
  {
    category: 'Research',
    pattern:
      /\b(research|compare|analysis|analyse|analyze|market report|literature|paper|survey|trend)\b/i,
  },
  {
    category: 'Writing & Content',
    pattern:
      /\b(write|blog|story|poem|essay|draft|novel|script|headline|copywrit|rewrite|summarise|summarize)\b/i,
  },
  {
    category: 'Business & Marketing',
    pattern:
      /\b(business|marketing|sales|pricing|startup|seo|ads|campaign|audience|growth|brand|customers?)\b/i,
  },
]

export function categorizePublication(title: string, snippet: string): PublishCategory {
  const haystack = `${title} ${snippet}`
  for (const rule of RULES) {
    if (rule.pattern.test(haystack)) return rule.category
  }
  return 'General'
}
