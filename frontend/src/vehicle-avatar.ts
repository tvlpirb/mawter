const PALETTE = [
  '#9a3412',
  '#1d4ed8',
  '#0f766e',
  '#7c2d12',
  '#b91c1c',
  '#374151',
]

/** Derive up to two initials from a vehicle name. */
export function initialsFromName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    return '?'
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase()
  }
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

/** Pick a stable color for a vehicle from its identifier. */
export function colorFromId(id: string): string {
  let hash = 0
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0
  }
  return PALETTE[hash % PALETTE.length]
}
