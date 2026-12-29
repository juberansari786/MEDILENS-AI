import type { Dose, Profile } from '../model'

let audio: AudioContext | undefined
let playing: GainNode | undefined
let generation = 0

export function haptic(enabled: boolean) {
  if (enabled) navigator.vibrate?.(35)
}

export function getVoices(): SpeechSynthesisVoice[] {
  return typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices()
}

export function stopAlarm() {
  generation++
  playing?.disconnect()
  playing = undefined
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  navigator.vibrate?.(0)
}

async function beep(count: number, volume: number) {
  if (typeof AudioContext === 'undefined') throw new Error('Audio unavailable')
  if (!audio || audio.state === 'closed') audio = new AudioContext()
  const ctx = audio
  const run = generation
  if (ctx.state !== 'running') {
    let timer: number | undefined
    try {
      await Promise.race([
        ctx.resume(),
        new Promise<never>((_, reject) => {
          timer = window.setTimeout(() => reject(new Error('Tap to enable sound')), 1300)
        }),
      ])
    } finally {
      window.clearTimeout(timer)
    }
  }
  if (run !== generation || document.hidden) throw new Error('Alarm interrupted')
  if (ctx.state !== 'running' || !volume) throw new Error('Sound unavailable')
  playing?.disconnect()
  const output = ctx.createGain()
  output.gain.value = Math.min(1, Math.max(0, volume)) * 0.12
  output.connect(ctx.destination)
  playing = output
  // A short, bounded alert. No looping track or system volume changes.
  for (let i = 0; i < count; i++) {
    const at = ctx.currentTime + i * 1.6
    const oscillator = ctx.createOscillator()
    const envelope = ctx.createGain()
    oscillator.frequency.value = 740
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(1, at + 0.035)
    envelope.gain.exponentialRampToValueAtTime(0.001, at + 0.5)
    oscillator.connect(envelope).connect(output)
    oscillator.start(at)
    oscillator.stop(at + 0.55)
    if (i === count - 1) oscillator.onended = () => {
      output.disconnect()
      if (playing === output) playing = undefined
    }
  }
}

export function testAlarm() {
  return beep(2, 0.8)
}

async function voicesReady() {
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined')
    throw new Error('Speech unavailable')
  if (getVoices().length) return
  await new Promise<void>(resolve => {
    const ready = () => {
      window.clearTimeout(timer)
      speechSynthesis.removeEventListener('voiceschanged', ready)
      resolve()
    }
    const timer = window.setTimeout(ready, 1500)
    speechSynthesis.addEventListener('voiceschanged', ready)
  })
}

async function speak(p: Profile, dose?: Dose) {
  const run = generation
  await voicesReady()
  if (run !== generation || document.hidden) throw new Error('Voice interrupted')
  const { voiceName, voiceLang, speed, volume, repeat, showName } = p.prefs
  // Medical details must not be silently routed to cloud speech services.
  const choices = getVoices().filter(v => v.localService && v.lang.toLowerCase().startsWith(voiceLang.slice(0, 2)))
  const voice = voiceName ? choices.find(v => v.name === voiceName)
    : choices.find(v => v.lang === voiceLang) ?? choices[0]
  if (!voice || !volume) throw new Error('Choose an installed on-device voice or raise voice volume')
  const name = showName && dose ? dose.name.slice(0, 80) : ''
  const text = voiceLang === 'hi-IN'
    ? 'दवा का समय हो गया है। कृपया ' + (name || 'अपनी दवा') + ' की जाँच करें।'
    : 'It is time for your scheduled medicine. Please check ' + (name || 'your medicine') + '.'
  const count = dose ? Math.max(1, Math.min(3, repeat)) : 1
  for (let i = 0; i < count && run === generation; i++) {
    const message = new SpeechSynthesisUtterance(text)
    message.lang = voiceLang
    message.voice = voice
    message.rate = Math.min(2, Math.max(0.5, speed))
    message.volume = Math.min(1, Math.max(0, volume))
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        if (run === generation) speechSynthesis.cancel()
        reject(new Error('Voice did not finish'))
      }, 20000)
      message.onend = () => { window.clearTimeout(timeout); resolve() }
      message.onerror = () => { window.clearTimeout(timeout); reject(new Error('Voice unavailable')) }
      speechSynthesis.speak(message)
    })
  }
}

export function testVoice(p: Profile) {
  return speak(p)
}

export function playReminder(p: Profile, d: Dose) {
  stopAlarm()
  if (p.prefs.vibrate) navigator.vibrate?.([150, 140, 150])
  // Silent environments retain the visible reminder. Test controls propagate
  // playback errors so the user can change settings or device permissions.
  if (p.prefs.sound) void beep(5, 0.8).catch(() => {})
  if (p.prefs.voice) void speak(p, d).catch(() => {})
}
