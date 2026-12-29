import { fromZonedTime } from 'date-fns-tz'
import type { Medicine } from '../model'

export const MINUTE = 60_000
export const DAY = 86_400_000

// Dates in plans are wall-clock dates in the profile's time zone. Calendar arithmetic
// uses UTC day numbers to prevent a spring-forward Sunday losing an entire weekday.
export function dayNumber(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN
  const value = Date.parse(date + 'T00:00:00Z')
  return Number.isFinite(value) && new Date(value).toISOString().slice(0, 10) === date ? value / DAY : NaN
}

export function addDays(date: string, days: number) {
  return new Date((dayNumber(date) + days) * DAY).toISOString().slice(0, 10)
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function format(ms: number, tz: string, kind: 'date' | '12' | '24') {
  const key = tz + kind
  let fmt = formatters.get(key)
  if (!fmt) {
    fmt = kind === 'date'
      ? new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
      : new Intl.DateTimeFormat('en-US', {
          timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: kind === '12' ? 'h12' : 'h23',
        })
    if (formatters.size >= 120) formatters.clear()
    formatters.set(key, fmt)
  }
  return fmt.format(ms)
}

export function dateKey(ms: number, tz: string) {
  return format(ms, tz, 'date')
}

export function clock(ms: number, tz: string, format12 = true) {
  return format(ms, tz, format12 ? '12' : '24').replace(/[\u00a0\u202f]/g, ' ')
}

export function asMinutes(time: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
}

export function asTime(minutes: number) {
  const x = ((minutes % 1440) + 1440) % 1440
  return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0')
}

export function dateAt(date: string, timeHHmm: string, tz: string) {
  if (!Number.isFinite(dayNumber(date)) || !Number.isFinite(asMinutes(timeHHmm))) return NaN
  const t = fromZonedTime(date + 'T' + timeHHmm + ':00', tz).getTime()
  // Do not silently change a nonexistent DST wall time to a different prescribed time.
  return Number.isFinite(t) && dateKey(t, tz) === date && clock(t, tz, false) === timeHHmm ? t : NaN
}

export function daysUntil(date: string, tz: string, now = Date.now()) {
  return dayNumber(date) - dayNumber(dateKey(now, tz))
}

export function expiryAlert(med: Medicine, tz: string, now = Date.now()) {
  if (!med.expiry) return null
  const days = daysUntil(med.expiry, tz, now)
  if (days < 0) return 'expired' as const
  return ([0, 7, 15, 30] as const).find(limit => days <= limit) ?? null
}
