/**
 * Score a fuzzy subsequence match, or return null when the query does not
 * match at all. Matching is case-insensitive and rewards contiguous runs,
 * matches at word starts, and shorter candidates.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return 0
  }
  const haystack = text.toLowerCase()
  let score = 0
  let from = 0
  let previous = -2

  for (let index = 0; index < needle.length; index += 1) {
    const char = needle[index]!
    const found = haystack.indexOf(char, from)
    if (found === -1) {
      return null
    }
    score += found === from ? 3 : 1
    if (found === previous + 1) {
      score += 2
    }
    const before = haystack[found - 1]
    if (
      found === 0 ||
      before === ' ' ||
      before === '-' ||
      before === '/' ||
      before === '_'
    ) {
      score += 2
    }
    previous = found
    from = found + 1
  }

  return score - haystack.length * 0.05
}
