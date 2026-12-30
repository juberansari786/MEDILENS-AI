import { describe, expect, it } from 'vitest'
import { v4 } from 'uuid'
import type { Medicine, Profile, Schedule } from '../src/model'
import {
  addDays, adjustStock, asNeeded, clock, confirmDose, createProfile, dateAt, dateKey, daysUntil,
  doseStatus, expiryAlert, mealChange, reconcile, refillDays, remindersAt, timingTime, undoDose,
} from '../src/engine'

const tz = 'Asia/Kolkata'
const date = '2026-12-27'
const at = (time: string, day = 0) => dateAt(addDays(date, day), time, tz)
const start = at('00:00')
const schedule = (changes: Partial<Schedule> = {}): Schedule => ({
  id: v4(), enabled: true, label: 'Test plan', time: '08:00', frequency: 'daily', start: date, ...changes,
})
function sample(...schedules: Schedule[]): Profile {
  const p = createProfile('Fictional test', 'en')
  const med: Medicine = {
    id: v4(), name: 'Test item', strength: 'sample', form: 'other', quantity: 1, unit: 'example',
    instructions: '', photos: [], details: {}, enabled: true, schedules: schedules.length ? schedules : [schedule()],
    createdAt: start, updatedAt: start, stock: 10, low: 1,
  }
  return { ...p, createdAt: start, medicines: [med] }
}
function change(p: Profile, fields: Partial<Medicine>): Profile {
  return { ...p, medicines: [{ ...p.medicines[0], ...fields }, ...p.medicines.slice(1)] }
}

describe('wall-clock and elapsed-time scheduling', () => {
  it('uses the profile timezone for dates and times', () => {
    const t = Date.UTC(2026, 11, 26, 18, 35)
    expect(dateKey(t, tz)).toBe(date)
    expect(clock(t, tz, false)).toBe('00:05')
    expect(clock(t, tz)).toBe('12:05 AM')
    expect(dateKey(t, 'America/New_York')).toBe('2026-12-26')
    expect(dateAt(date, '00:05', tz)).toBe(t)
    expect(dateAt(date, '24:00', tz)).toBeNaN()
    expect(dateAt('2026-02-30', '10:00', tz)).toBeNaN()
    expect(dateAt('2026-03-08', '02:10', 'America/New_York')).toBeNaN()
  })
  it('keeps anchor days for relative offsets that cross midnight, respects end date', () => {
    const s = schedule({ start: addDays(date, 1), end: addDays(date, 1), meal: 'breakfast', offset: -30 })
    const p = sample(s)
    p.routine.breakfast = '00:10'
    expect(timingTime(p, s)).toBe('23:40')
    expect(reconcile(p, start).doses.map(d => d.at)).toEqual([at('23:40')])
    p.routine.breakfast = '23:55'
    s.offset = 30
    expect(reconcile(p, start).doses.map(d => d.at)).toEqual([at('00:25', 2)])
  })
  it('calculates weekdays, alternate days and selected dates independently', () => {
    const end = addDays(date, 5)
    const p = sample(schedule({ frequency: 'weekdays', weekdays: [0, 3], end }),
      schedule({ frequency: 'days', every: 2, time: '14:00', end }),
      schedule({ frequency: 'dates', dates: [addDays(date, 2)], time: '22:00' }))
    expect(reconcile(p, start).doses.map(d => d.at)).toEqual([
      at('08:00'), at('14:00'), at('14:00', 2), at('22:00', 2), at('08:00', 3), at('14:00', 4),
    ])
  })
  it('keeps fixed intervals across midnight and DST', () => {
    const p = sample(schedule({ frequency: 'hours', every: 8, time: '23:00', start: '2026-03-07', end: '2026-03-08' }))
    p.tz = 'America/New_York'
    p.createdAt = p.medicines[0].createdAt = Date.parse('2026-03-07T12:00:00Z')
    const doses = reconcile(p, p.createdAt).doses
    expect(doses.map(d => clock(d.at, p.tz, false))).toEqual(['23:00', '08:00', '16:00'])
    expect(doses[1].at - doses[0].at).toBe(8 * 3600000)
  })
  it('uses current minute on creation, does not generate retrospective reminders before creation', () => {
    const p = sample(schedule({ time: '07:59' }), schedule({ time: '08:00' }))
    p.medicines[0].createdAt = at('08:00') + 35432
    expect(reconcile(p, p.medicines[0].createdAt).doses[0].at).toBe(at('08:00'))
  })
  it('removes future reminders while disabled and does not regenerate paused dates', () => {
    const initial = reconcile(sample(), start)
    const p = reconcile(change(initial, { enabled: false }), at('08:30'))
    expect(p.doses).toEqual([initial.doses[0]])
    expect(remindersAt(p, at('07:55'))).toHaveLength(0)
    const back = reconcile(change(p, { enabled: true }), at('07:30', 4))
    expect(back.doses[1].at).toBe(at('08:00', 4))
    expect(reconcile(back, at('07:30', 4))).toBe(back)
  })
  it('renews the projection after long offline gaps and retains confirmed snapshots after edits', () => {
    const p = reconcile(sample(), start)
    const confirmed = confirmDose(p, p.doses[0].id, 'manual', at('08:01'))
    const changed = change(confirmed, { name: 'Changed', schedules: [{ ...p.medicines[0].schedules[0], time: '10:00' }] })
    const edited = reconcile(changed, at('08:02'))
    expect(edited.doses[0]).toEqual(confirmed.doses[0])
    expect(edited.doses[1]).toMatchObject({ name: 'Changed', at: at('10:00', 1) })
    const later = reconcile(edited, at('09:00', 55))
    expect(later.doses[45].at).toBe(at('10:00', 45))
  })
  it('updates future schedules when changing timezone and keeps recorded history', () => {
    const p = reconcile(sample(), start)
    const confirmed = confirmDose(p, p.doses[0].id, 'manual', at('08:01'))
    const moved = reconcile({ ...confirmed, tz: 'Europe/London' }, at('08:30'))
    expect(moved.doses[0]).toEqual(confirmed.doses[0])
    expect(moved.doses[1].at).toBe(dateAt(addDays(date, 1), '08:00', 'Europe/London'))
    expect(moved.doses[1].id).toBe(confirmed.doses[1].id)
  })
  it('changes only explicitly meal-relative unconfirmed doses for a single date', () => {
    const p = reconcile(sample(schedule({ meal: 'breakfast', offset: -10 }),
      schedule({ meal: 'breakfast', offset: 5 }), schedule({ time: '08:00' })), start)
    const taken = confirmDose(p, p.doses[0].id, 'manual', at('07:51'))
    const proposed = mealChange(taken, 'breakfast', '09:30', at('08:01'))
    expect(proposed.doses.slice(0, 4).map(d => d.at)).toEqual([at('07:50'), at('08:00'), at('09:35'), at('07:50', 1)])
    expect(taken.meals).toHaveLength(0)
    expect(taken.doses[2].at).toBe(at('08:05'))
    expect(proposed.meals).toEqual([{ date, meal: 'breakfast', time: '09:30' }])
  })
  it('removes stale comparisons and future reminders after editing an unconfirmed occurrence', () => {
    const p = reconcile(sample(schedule({meal:'breakfast',offset:5})), start)
    const first = p.doses[0]
    first.comparison = 'consistent'
    p.audit.push({id:v4(),doseId:first.id,action:'compare:consistent',at:at('06:30')})
    const updated = mealChange(p, 'breakfast', '09:00', at('07:20'))
    expect(updated.doses[0]).toMatchObject({id:first.id, at:at('09:05')})
    expect(updated.doses[0].comparison).toBeUndefined()
    const paused = reconcile(change(p, {enabled:false}), at('07:20'))
    expect(paused.doses).toHaveLength(0)
    expect(paused.audit).toEqual(p.audit)
    const sosOnly = reconcile(change(p, {schedules:[{...p.medicines[0].schedules[0],frequency:'sos'}]}), at('07:20'))
    expect(sosOnly.doses).toEqual([])
  })
  it('keeps one occurrence per medicine at coinciding times and groups different medicines', () => {
    const p = sample(schedule(), schedule())
    p.medicines.push(sample().medicines[0])
    const output = reconcile(p, start)
    expect(output.doses.filter(d => d.at === at('08:00'))).toHaveLength(2)
    const groups = remindersAt(output, at('07:30'))
    expect(groups).toHaveLength(1)
    expect(groups[0].doses).toHaveLength(2)
  })
})

describe('confirmation and stock ledger', () => {
  it('protects against duplicate manual and visual actions, restores exact quantity, emits audit events', () => {
    const p = reconcile(change(sample(), { stock: 0.25 }), start)
    const id = p.doses[0].id
    p.doses[0].comparison = 'consistent'
    const saved = confirmDose(p, id, 'visual', at('08:01'))
    expect(saved.medicines[0].stock).toBe(0)
    expect(saved.stockEvents[0].delta).toBe(-0.25)
    const again = confirmDose(JSON.parse(JSON.stringify(saved)), id, 'manual', at('08:02'))
    expect(again).toEqual(saved)
    const restored = undoDose(again, id, at('08:05'))
    expect(undoDose(restored, id)).toBe(restored)
    expect(restored.medicines[0].stock).toBe(0.25)
    expect(restored.audit.map(e => e.action)).toEqual(['confirm', 'undo'])
    expect(restored.stockEvents.map(e => e.delta)).toEqual([-0.25, 0.25])
    expect(restored.doses[0].confirmedAt).toBeUndefined()
    expect(saved.doses[0].confirmedAt).toBe(at('08:01'))
  })
  it('rejects insufficient visual evidence, mismatches, expired packages and another profile’s dose', () => {
    const p = reconcile(sample(), start)
    const id = p.doses[0].id
    for (const state of ['poor', 'mismatch', 'unavailable', 'uncertain', 'strength'] as const) {
      p.doses[0].comparison = state
      expect(() => confirmDose(p, id, 'visual', at('08:00'))).toThrow()
    }
    p.doses[0].comparison = 'consistent'
    expect(() => confirmDose(change(p, { expiry: addDays(date, -1) }), id, 'visual', at('08:00'))).toThrow()
    expect(() => confirmDose(reconcile(sample(), start), id, 'manual', at('08:00'))).toThrow()
  })
  it('supports no stock tracking, additive refills and absolute corrections', () => {
    const p = reconcile(change(sample(), { stock: null }), start)
    const id = p.medicines[0].id
    const saved = confirmDose(p, p.doses[0].id, 'manual', at('08:00'))
    expect(saved.medicines[0].stock).toBeNull()
    expect(saved.stockEvents[0].delta).toBe(0)
    const stocked = adjustStock(saved, id, 30, 'refill')
    const corrected = adjustStock(stocked, id, 19.5, 'correct')
    expect(corrected.stockEvents.map(e => e.delta)).toEqual([0, 30, -10.5])
    expect(refillDays(corrected, id, start)).toBe(19)
    expect(() => adjustStock(corrected, id, -1, 'correct')).toThrow()
  })
  it('creates SOS entries only on request, never triggers scheduled reminders or estimates', () => {
    const p = reconcile(sample(schedule({ frequency: 'sos' })), start)
    const id = p.medicines[0].id
    expect(p.doses).toEqual([])
    expect(refillDays(p, id, start)).toBeNull()
    const entry = asNeeded(p, id, at('12:01'))
    expect(asNeeded(entry, id, at('12:01') + 2000)).toBe(entry)
    expect(entry.doses).toHaveLength(1)
    expect(remindersAt(entry, at('12:01'))).toHaveLength(0)
  })
  it('calculates expiry thresholds by calendar day only', () => {
    const med = sample().medicines[0]
    expect(daysUntil(addDays(date, 1), tz, at('23:59'))).toBe(1)
    expect([-2, 0, 7, 8, 16, 30, 31].map(n =>
      expiryAlert({ ...med, expiry: addDays(date, n) }, tz, start)
    )).toEqual(['expired', 0, 7, 15, 30, 30, null])
  })
})

describe('reminder windows', () => {
  it('sends advances and one configured follow-up only in the relevant minute', () => {
    const p = reconcile(sample(), start)
    p.prefs.followUp = 10
    const minutes = ['07:30', '07:31', '07:40', '07:55', '07:56', '08:00', '08:01', '08:10', '08:11']
    expect(minutes.flatMap(t => remindersAt(p, at(t) + 59000)).map(e => e.offset)).toEqual([30, 20, 5, 0, -10])
    const saved = confirmDose(p, p.doses[0].id, 'manual', at('08:02'))
    expect(remindersAt(saved, at('08:10'))).toEqual([])
    p.prefs.reminders = false
    expect(remindersAt(p, at('08:00'))).toEqual([])
  })
  it('does not infer missed from lack of confirmation', () => {
    const d = reconcile(sample(), start).doses[0]
    expect(['07:59', '08:00', '08:15', '09:01'].map(t => doseStatus(d, at(t))))
      .toEqual(['upcoming', 'due', 'overdue', 'unconfirmed'])
    expect(doseStatus({ ...d, missed: true }, at('12:00'))).toBe('missed')
  })
})
