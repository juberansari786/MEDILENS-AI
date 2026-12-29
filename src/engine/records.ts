import { v4 } from 'uuid'
import type { Medicine, Profile, StockEvent } from '../model'
import { dateKey, expiryAlert } from './dates.js'

function amount(n: number) {
  if (!Number.isFinite(n) || n < 0) throw new Error('Invalid stock quantity')
  return Number(n.toFixed(6))
}

function medicine(p: Profile, id: string): Medicine {
  const med = p.medicines.find(m => m.id === id)
  if (!med) throw new Error('Medicine unavailable')
  return med
}

function withStock(p: Profile, med: Medicine, stock: number | null, event: StockEvent): Profile {
  return {
    ...p,
    medicines: p.medicines.map(m => m.id === med.id ? { ...m, stock, updatedAt: event.at } : m),
    stockEvents: [...p.stockEvents, event],
  }
}

/** 'refill' adds units, 'correct' sets an absolute count in the same unit. */
export function adjustStock(
  p: Profile, medicineId: string, quantity: number, kind: 'refill' | 'correct', now = Date.now(),
): Profile {
  const med = medicine(p, medicineId)
  const previous = med.stock ?? 0
  const value = amount(quantity)
  if (kind === 'refill' && !value) throw new Error('Refill must be positive')
  const stock = kind === 'refill' ? amount(previous + value) : value
  return withStock(p, med, stock, {
    id: v4(), medicineId, at: now, kind, delta: Number((stock - previous).toFixed(6)), batch: med.batch,
  })
}

function record(
  p: Profile, doseId: string, method: 'manual' | 'visual' | null, now: number,
): Profile {
  const d = p.doses.find(d => d.id === doseId)
  if (!d) throw new Error('Dose unavailable')
  const undo = method === null
  // The same operation repeated against an up-to-date profile is a no-op.
  if ((d.confirmedAt != null) !== undo) return p
  const m = medicine(p, d.medicineId)
  if (!undo && (d.cancelled || d.missed || m.archived || !m.enabled)) throw new Error('Schedule inactive')
  if (method === 'visual' && (d.comparison !== 'consistent' || expiryAlert(m, p.tz, now) === 'expired')) {
    throw new Error('Visual details not established')
  }
  if (d.unit !== m.unit && m.stock != null) throw new Error('Check the stock unit first')
  if (!(d.quantity > 0 && Number.isFinite(d.quantity))) throw new Error('Invalid quantity')
  const previous = m.stock ?? 0
  const last = undo ? p.stockEvents.findLast(e => e.doseId === d.id && e.kind === 'confirm') : undefined
  if (undo && !last) throw new Error('Confirmation ledger unavailable')
  if (last?.delta && last.batch !== m.batch) throw new Error('Restore the previous batch before reversing')
  // Restore the actual debit, even if reported stock had been below the dose.
  const delta = undo ? -(last?.delta ?? 0) : -Math.min(previous, d.quantity)
  const nextCount = m.stock == null ? null : amount(previous + delta)
  const action = undo ? 'undo' : 'confirm'
  const updated = withStock(p, m, nextCount, {
    id: v4(), medicineId: m.id, at: now, kind: action,
    delta: Number(delta.toFixed(6)) || 0, batch: m.batch, doseId,
  })
  const dose = { ...d }
  if (undo) {
    delete dose.method
    delete dose.confirmedAt
  } else {
    dose.method = method
    dose.confirmedAt = now
  }
  return {
    ...updated, doses: p.doses.map(item => item.id === d.id ? dose : item),
    audit: [...p.audit, { id: v4(), doseId, action, at: now }],
  }
}

export function confirmDose(p: Profile, doseId: string, method: 'manual' | 'visual', now = Date.now()) {
  return record(p, doseId, method, now)
}

export function undoDose(p: Profile, doseId: string, now = Date.now()) {
  return record(p, doseId, null, now)
}

/** Estimate whole days only for ongoing, fixed daily schedules. */
export function refillDays(p: Profile, medicineId: string, now = Date.now()): number | null {
  const m = medicine(p, medicineId)
  if (!m.enabled || m.archived || m.stock == null || !(m.quantity > 0)) return null
  const active = m.schedules.filter(s => s.enabled)
  const today = dateKey(now, p.tz)
  if (!active.length || active.some(s => s.frequency !== 'daily' || s.start > today || s.end || s.meal)) return null
  const unique = new Set(active.map(s => s.time))
  if (unique.size !== active.length) return null
  return Math.floor((m.stock + 1e-9) / (active.length * m.quantity))
}
