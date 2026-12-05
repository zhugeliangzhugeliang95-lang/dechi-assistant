import type { DateNote } from '../shared/domain'

// RFC 5545 limits folded lines to 75 octets including the continuation space.
function fold(line: string) {
  const encoder = new TextEncoder()
  let result = '',
    size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 75) {
      result += '\r\n '
      size = 1
    }
    result += char
    size += bytes
  }
  return result
}
function escapeText(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/[,;]/g, (char) => '\\' + char)
}
const utc = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
export function calendarEvent(row: DateNote) {
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Dechi Studio//Personal Planner//ZH',
      'BEGIN:VEVENT',
      'UID:' + row.id + '@dechi.local',
      'DTSTAMP:' + utc(new Date(row.updated)),
      'DTSTART:' + utc(new Date(row.moment)),
      'SUMMARY:' + escapeText(row.title),
      'LOCATION:' + escapeText(row.place),
      'CLASS:PRIVATE',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  )
}
