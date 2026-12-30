import type { Dose, Profile } from '../model'
import { dateKey, daysUntil, MINUTE, DAY } from './dates.js'
import { v5 } from 'uuid'
import { closeNotices, localNotice } from './notifications.js'
import { playReminder, stopAlarm } from './alarm.js'

export type Reminder = {
  profile: Profile
  doses: Dose[]
  at: number
  offset: number
}

/** Only the current minute is eligible. Never replay stale advance notifications. */
export function remindersAt(profile: Profile, now: number): Reminder[] {
  const { prefs } = profile
  if (!prefs.reminders) return []
  const active = new Set(profile.medicines
    .filter(m => m.enabled && !m.archived)
    .flatMap(m => m.schedules.filter(s => s.enabled && s.frequency !== 'sos').map(s => m.id + '/' + s.id)))
  const offsets = new Set(prefs.offsets.filter(n => Number.isInteger(n) && n > 0))
  offsets.add(0)
  if (prefs.followUp > 0) offsets.add(-prefs.followUp)
  const groups = new Map<string, Reminder>()
  for (const d of profile.doses) {
    if (d.cancelled || d.confirmedAt != null || d.missed || !active.has(d.medicineId + '/' + d.scheduleId)) continue
    const offset = Math.ceil((d.at - now) / MINUTE) || 0
    if (!offsets.has(offset)) continue
    const key = d.at + '/' + offset
    const event = groups.get(key) ?? { profile, doses: [], at: d.at - offset * MINUTE, offset }
    event.doses.push(d)
    groups.set(key, event)
  }
  return [...groups.values()].sort((a, b) => Number(a.offset !== 0) - Number(b.offset !== 0) || a.at - b.at)
}

function noticeText(event: Reminder) {
  const { profile: p, doses, offset } = event
  const lang = p.lang
  const name = p.prefs.showName ? doses.map(d => d.name).join(', ') + ' · ' : ''
  if (offset < 0) return name + ({
    en: 'Your scheduled reminder is unconfirmed.', hi: 'अभी तक पुष्टि नहीं हुई है।', hinglish: 'Abhi tak confirmation nahi hui hai.',
  })[lang]
  if (!offset) return name + ({
    en: 'It’s time for your scheduled reminder.', hi: 'रिमाइंडर का समय हो गया है।', hinglish: 'Reminder ka samay ho gaya hai.',
  })[lang]
  return name + ({
    en: 'Reminder in ' + offset + ' minutes.', hi: offset + ' मिनट में रिमाइंडर है।', hinglish: offset + ' minute mein reminder hai.',
  })[lang]
}

let active: { id: string; until: number; settings: string } | undefined

export function silenceDose(doseId: string) {
  // Silence only the active event. Visiting a dose early must not swallow
  // the primary alarm, and a later follow-up has its own event key.
  if (active?.id === doseId) {
    active = undefined
    stopAlarm()
  }
  void closeNotices(new Set([doseId])).catch(() => {})
}

function playbackSettings(p: Profile) {
  const { sound, voice, vibrate, showName, voiceLang, voiceName, volume, repeat, speed } = p.prefs
  return [sound, voice, vibrate, showName, voiceLang, voiceName, volume, repeat, speed].join('/')
}

// Only short-lived opaque event keys are shared between open windows.
// No names, dose IDs, labels, or profile details enter notification storage.
function claim(key: string, now: number, expires: number) {
  const storageKey = 'medilens-event-window'
  try {
    const tokens: Record<string, number> = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    const digest = v5(key, v5.URL)
    if (tokens[digest] > now) return false
    for (const [token, until] of Object.entries(tokens)) {
      if (!Number.isFinite(until) || until <= now || until > now + 2 * DAY) delete tokens[token]
    }
    tokens[digest] = expires
    localStorage.setItem(storageKey, JSON.stringify(tokens))
  } catch {
    // Storage can be blocked. The per-window seen map still deduplicates.
  }
  return true
}

function inventory(p: Profile, now: number, seen: Map<string, number>) {
  if (!p.prefs.reminders || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const today = dateKey(now, p.tz)
  const key = 'inventory/' + p.id + '/' + today
  if (seen.has(key)) return
  const stock = p.medicines.filter(m => !m.archived && m.enabled && (
    (m.stock != null && m.stock <= m.low) ||
    (m.refill && m.refill <= today) ||
    (m.expiry && daysUntil(m.expiry, p.tz, now) <= 30)
  ))
  if (!stock.length) return
  const expires = now + DAY
  seen.set(key, expires)
  if (!claim(key, now, expires)) return
  const names = p.prefs.showName ? stock.map(m => m.name).join(', ').slice(0, 150) + ' · ' : ''
  const message = {
    en: 'Review stock, refills and expiry dates.',
    hi: 'स्टॉक, रीफिल और एक्सपायरी की तारीख जाँचें।',
    hinglish: 'Stock, refill aur expiry date check karein.',
  }[p.lang]
  void localNotice(names + message, 'inventory/' + p.id, '/medicines?stock=1&profile=' + p.id, now + MINUTE).catch(() => {})
}

// A foreground companion to the server queue. The browser can suspend this loop
// and it never starts cameras, captures input or bypasses sound permissions.
export function startReminders(
  getProfiles: () => Profile[],
  onDue: (p: Profile, d: Dose) => void,
  onAdvance?: (p: Profile, d: Dose, minutes: number) => void,
): () => void {
  const seen = new Map<string, number>()
  let live = new Map<string, number>()
  const halt = () => {
    active = undefined
    stopAlarm()
  }
  function tick() {
    if (stopped || document.hidden) return
    const now = Date.now()
    const profiles = getProfiles()
    const events = profiles.flatMap(p => remindersAt(p, now))
    const next = new Map<string, number>()
    for (const p of profiles) {
      if (!p.prefs.reminders) continue
      inventory(p, now, seen)
      const schedules = new Set(p.medicines.filter(m => m.enabled && !m.archived)
        .flatMap(m => m.schedules.filter(s => s.enabled).map(s => s.id)))
      for (const d of p.doses) {
        if (d.confirmedAt == null && !d.cancelled && !d.missed && schedules.has(d.scheduleId) &&
            d.at > now - Math.max(1440, p.prefs.followUp + 1) * MINUTE) next.set(d.id, d.at)
      }
    }
    const obsolete = new Set<string>()
    for (const [id, at] of live) if (next.get(id) !== at) obsolete.add(id)
    live = next
    if (obsolete.size) void closeNotices(obsolete).catch(() => {})
    if (active && (active.until <= now || obsolete.has(active.id) || !events.some(e =>
      e.doses.some(d => d.id === active?.id) && playbackSettings(e.profile) === active?.settings))) halt()
    for (const [k, expires] of seen) if (expires <= now) seen.delete(k)
    for (const event of events) {
      const { profile, offset, at, doses } = event
      const key = [profile.id, at, offset].join('/')
      const expires = at + MINUTE
      if (!seen.has(key)) {
        seen.set(key, expires)
        const first = doses[0]
        const url = '/dose/' + first.id + '?profile=' + profile.id
        if (claim(key, now, expires)) {
          void localNotice(noticeText(event), key, url, expires).catch(() => {})
          if (offset > 0) onAdvance?.(profile, first, offset)
        }
      }
      if (active || offset > 0) continue
      const dose = doses.find(d => !seen.has(key + d.id))
      if (!dose) continue
      seen.set(key + dose.id, expires)
      if (!claim(key + dose.id, now, expires)) continue
      active = { id: dose.id, until: expires, settings: playbackSettings(profile) }
      playReminder(profile, dose)
      onDue(profile, dose)
    }
  }
  let stopped = false
  const check = () => {
    if (document.hidden || stopped) return
    if (!navigator.locks) return tick()
    // Serialize event claims when multiple tabs show the same account.
    void navigator.locks.request('medilens-reminders', () => tick()).catch(() => {})
  }
  const onVisibility = () => { if (document.hidden) halt(); else check() }
  const timer = window.setInterval(check, 2000)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', halt)
  queueMicrotask(check)
  return () => {
    stopped = true
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', halt)
    halt()
  }
}
