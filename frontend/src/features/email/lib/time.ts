export function formatTime(value?: string) {
  if (!value) return '-'
  return new Date(value).toLocaleString()
}

export function getTimestamp(value?: string) {
  if (!value) return 0
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timestamp : 0
}
