import { v4, v5 } from 'uuid'
import type { Dose, Lang, Meal, Medicine, Profile, Schedule } from '../model'
import { addDays, asMinutes, asTime, dateAt, dateKey, dayNumber, MINUTE } from './dates.js'

export function createProfile(name: string, lang: Lang = 'en'): Profile {
  return {
    id: v4(), name: name.trim(), relation: 'Myself', lang, tz: 'Asia/Kolkata', format12: true,
    routine: { wake: '06:00', breakfast: '08:00', lunch: '13:00', snack: '17:00', dinner: '20:00', sleep: '22:30' },
    prefs: {
      reminders: true, offsets: [30, 20, 5], followUp: 0, sound: true, vibrate: true,
      voice: false, voiceLang: lang === 'en' ? 'en-IN' : 'hi-IN', voiceName: '',
      speed: 1, volume: 0.8, repeat: 1, showName: false, senior: false,
      theme: 'system', fontSize: 16, reduced: false,
    },
    createdAt: Date.now(), medicines: [], doses: [], meals: [], stockEvents: [], audit: [],
  }
}

export function doseStatus(dose: Dose, now = Date.now()) {
  if (dose.confirmedAt != null) return 'confirmed' as const
  if (dose.cancelled) return 'disabled' as const
  if (dose.missed) return 'missed' as const
  const age = now - dose.at
  if (age < 0) return 'upcoming' as const
  if (age < MINUTE) return 'due' as const
  if (age < 60 * MINUTE) return 'overdue' as const
  // A lack of interaction cannot establish that the user missed a dose.
  return 'unconfirmed' as const
}

function mealRelative(s: Schedule) {
  return s.meal && s.frequency !== 'hours' && s.frequency !== 'sos' ? s.meal : undefined
}

export function timingTime(profile: Profile, s: Schedule) {
  const meal = mealRelative(s)
  return meal ? asTime(asMinutes(profile.routine[meal]) + (s.offset ?? 0)) : s.time
}

function applies(s: Schedule, date: string) {
  if (date < s.start || (s.end && date > s.end)) return false
  const n = dayNumber(date)
  switch (s.frequency) {
    case 'daily': return true
    case 'weekdays': return s.weekdays?.includes(new Date(date + 'T00:00Z').getUTCDay()) ?? false
    case 'days': return Number.isInteger(s.every) && (s.every ?? 0) > 0 &&
      (n - dayNumber(s.start)) % Number(s.every) === 0
    case 'dates': return s.dates?.includes(date) ?? false
    default: return false
  }
}

function occurrenceId(profile: Profile, med: Medicine, schedule: Schedule, occurrence: string) {
  // The anchor date belongs to the schedule, even when an early reminder or meal
  // offset crosses midnight. Editing the time cannot duplicate a recorded intake.
  return v5(['medilens', profile.id, med.id, schedule.id, occurrence].join('/'), v5.URL)
}

function snapshot(med: Medicine, s: Schedule, at: number, id: string): Dose {
  return { id, medicineId: med.id, scheduleId: s.id, at, name: med.name, strength: med.strength,
    quantity: med.quantity, unit: med.unit, instructions: med.instructions, label: s.label }
}

function samePlan(a: Dose, b: Dose) {
  return !a.cancelled && a.at === b.at && a.name === b.name && a.strength === b.strength &&
    a.quantity === b.quantity && a.unit === b.unit && a.instructions === b.instructions && a.label === b.label
}

function* occurrences(p: Profile, s: Schedule, from: number, until: number, today: string) {
  if (s.frequency === 'sos' || !s.enabled || !Number.isFinite(dayNumber(s.start)) ||
      (s.end && !Number.isFinite(dayNumber(s.end)))) return

  if (s.frequency === 'hours') {
    // Use elapsed hours, so an interval does not reset at midnight or on DST changes.
    const origin = dateAt(s.start, s.time, p.tz)
    const interval = Number(s.every) * 60 * MINUTE
    if (!Number.isFinite(origin) || !Number.isInteger(interval) || interval < 60 * MINUTE) return
    const first = Math.max(0, Math.ceil((from - origin) / interval))
    for (let i = first; origin + i * interval <= until; i++) {
      const at = origin + i * interval
      if (s.end && dateKey(at, p.tz) > s.end) break
      yield { key: 'h' + at, at }
    }
    return
  }

  const meal = mealRelative(s)
  const offset = meal ? (s.offset ?? 0) : 0
  if (!Number.isInteger(offset) || Math.abs(offset) >= 1440) return
  // Include neighbouring anchor dates for negative and positive meal offsets.
  const last = addDays(today, 32)
  let anchor = addDays(dateKey(from, p.tz), -1)
  if (s.start > anchor) anchor = s.start
  for (; anchor <= last && (!s.end || anchor <= s.end); anchor = addDays(anchor, 1)) {
    if (!applies(s, anchor)) continue
    const base = meal ? p.meals.find(m => m.meal === meal && m.date === anchor)?.time ?? p.routine[meal] : s.time
    const at = dateAt(anchor, base, p.tz) + offset * MINUTE
    if (at >= from && at <= until) yield { key: anchor, at }
  }
}

/** Refresh a rolling window. Unchanged profiles preserve their identity for offline sync. */
export function reconcile(p: Profile, now = Date.now()): Profile {
  const minute = Math.floor(now / MINUTE) * MINUTE
  const today = dateKey(now, p.tz)
  const projectedThrough = dateAt(addDays(today, 32), '00:00', p.tz) - 1
  const old = new Map(p.doses.map(d => [d.id, d]))
  // A comparison alone is not an intake. Do not leave an obsolete future
  // occurrence active just because someone previewed it with a camera.
  const fixed = new Set(p.audit.filter(log => log.action === 'confirm' || log.action === 'undo').map(log => log.doseId))
  const sos = new Set(p.medicines.flatMap(m => m.schedules.filter(s => s.frequency === 'sos').map(s => s.id)))
  const result = new Map<string, Dose>()
  const occupied = new Set<string>()
  for (const d of p.doses) {
    if (d.at < minute || d.confirmedAt != null || d.missed || fixed.has(d.id) || (sos.has(d.scheduleId) && d.at <= now)) {
      result.set(d.id, d)
      if (!d.cancelled) occupied.add(d.medicineId + ':' + d.at)
    }
  }
  const floor = Math.floor(p.createdAt / MINUTE) * MINUTE
  // A disabled interval must not be back-filled as unconfirmed after re-enabling.
  // Only fill genuine gaps beyond the previous projection, e.g. prolonged offline use.
  const earliest = Math.max(floor, Math.min(minute, (p.projectedThrough ?? (floor - 1)) + 1))
  for (const m of p.medicines) {
    if (m.archived || !m.enabled) continue
    const from = Math.max(earliest, Math.floor(m.createdAt / MINUTE) * MINUTE)
    for (const s of m.schedules) {
      for (const { key, at } of occurrences(p, s, from, projectedThrough, today)) {
        const slot = m.id + ':' + at
        if (occupied.has(slot)) continue
        const id = occurrenceId(p, m, s, key)
        if (result.has(id)) continue
        const prev = old.get(id)
        const next = snapshot(m, s, at, id)
        result.set(id, prev && samePlan(prev, next) ? prev : next)
        occupied.add(slot)
      }
    }
  }
  const doses = [...result.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  if (p.projectedThrough === projectedThrough && doses.length === p.doses.length &&
      doses.every((d, i) => d === p.doses[i])) return p
  return { ...p, doses, projectedThrough }
}

/** Produces a proposal only. Callers must obtain consent before persisting it. */
export function mealChange(p: Profile, meal: Meal, time: string, now = Date.now()): Profile {
  const date = dateKey(now, p.tz)
  const actual = dateAt(date, time, p.tz)
  if (!Number.isFinite(actual)) throw new Error('Invalid meal time')
  const meals = [...p.meals.filter(m => m.meal !== meal || m.date !== date), { meal, date, time }]
  const adjusted = new Map<string, number>()
  for (const m of p.medicines) {
    if (!m.enabled || m.archived) continue
    for (const s of m.schedules) {
      if (!s.enabled || mealRelative(s) !== meal || !applies(s, date)) continue
      adjusted.set(occurrenceId(p, m, s, date), actual + (s.offset ?? 0) * MINUTE)
    }
  }
  const fixed = new Set(p.audit.filter(log => log.action === 'confirm' || log.action === 'undo').map(log => log.doseId))
  const doses = p.doses.map(d => {
    const at = adjusted.get(d.id)
    if (at == null || at === d.at || d.cancelled || d.missed || d.confirmedAt != null || fixed.has(d.id)) return d
    const moved = { ...d, at }
    delete moved.comparison
    return moved
  })
  return reconcile({ ...p, meals, doses }, now)
}

export function asNeeded(p: Profile, medicineId: string, now = Date.now()): Profile {
  const med = p.medicines.find(m => m.id === medicineId && m.enabled && !m.archived)
  const date = dateKey(now, p.tz)
  const plan = med?.schedules.find(s => s.enabled && s.frequency === 'sos' && s.start <= date && (!s.end || date <= s.end))
  if (!med || !plan) throw new Error('As-needed schedule inactive')
  const id = occurrenceId(p, med, plan, 'sos' + Math.floor(now / MINUTE))
  if (p.doses.some(d => d.id === id)) return p
  return { ...p, doses: [...p.doses, snapshot(med, plan, now, id)].sort((a, b) => a.at - b.at) }
}
