type Props = {
  text: string
  query: string
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Wrap query-term matches in a marker so results show why they matched. */
export function Highlight({ text, query }: Props) {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
  if (tokens.length === 0) {
    return <>{text}</>
  }
  const pattern = new RegExp(
    `(${tokens.map(escapeRegExp).join('|')})`,
    'gi',
  )
  const lowered = tokens.map((token) => token.toLowerCase())
  return (
    <>
      {text.split(pattern).map((part, index) =>
        lowered.includes(part.toLowerCase()) ? (
          <mark key={index}>{part}</mark>
        ) : (
          part
        ),
      )}
    </>
  )
}
