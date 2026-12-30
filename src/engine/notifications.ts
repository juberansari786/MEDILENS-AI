/** Browser implementations. Invoke requests from explicit user gestures only. */
export function notificationPermission() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

export function requestNotifications() {
  if (typeof Notification === 'undefined') return Promise.reject(new Error('Notifications unsupported'))
  return Notification.requestPermission()
}

export async function cameraPermission() {
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported'
  try {
    return (await navigator.permissions.query({ name: 'camera' as PermissionName })).state
  } catch {
    // Camera may still work on browsers without a matching Permissions API query.
    return 'unknown'
  }
}

async function registration() {
  if (!navigator.serviceWorker) throw new Error('Service worker unavailable')
  const existing = await navigator.serviceWorker.getRegistration()
  if (!existing?.active) throw new Error('Reload once the app has finished installing')
  return existing
}

export async function getPush(): Promise<PushSubscription | null> {
  if (typeof PushManager === 'undefined' || !navigator.serviceWorker) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager?.getSubscription()) ?? null
}

export async function subscribePush(publicKey: string) {
  if (!publicKey) throw new Error('Push is not configured')
  if (typeof PushManager === 'undefined') throw new Error('Push messaging unavailable')
  if (notificationPermission() !== 'granted') throw new Error('Enable notifications first')
  const binary = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/'))
  const applicationServerKey = Uint8Array.from(binary, x => x.charCodeAt(0))
  if (applicationServerKey.length !== 65) throw new Error('Push key unavailable')
  const reg = await registration()
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
}

async function show(title: string, body: string, tag: string, url: string, expiresAt = Infinity) {
  if (notificationPermission() !== 'granted') throw new Error('Notifications are not enabled')
  const reg = await registration()
  if (Date.now() >= expiresAt || (Number.isFinite(expiresAt) && document.hidden)) return
  await reg.showNotification(title, { body, data: { url }, tag, silent: true })
}

export async function testNotification() {
  return show('MediLens AI', 'Test notification · सूचना परीक्षण', 'medilens-test', '/')
}

export async function localNotice(body: string, tag: string, url: string, expiresAt: number) {
  // A server subscription already delivers the same reminders while online.
  if (notificationPermission() !== 'granted' || (navigator.onLine && await getPush())) return
  if (Date.now() < expiresAt) await show('MediLens AI', body, tag, url, expiresAt)
}

export async function closeNotices(doseIds: Set<string>) {
  if (!doseIds.size || !navigator.serviceWorker || notificationPermission() !== 'granted') return
  const reg = await navigator.serviceWorker.getRegistration()
  const notices = await reg?.getNotifications?.()
  for (const n of notices ?? []) {
    if (typeof n.data?.url !== 'string') continue
    try {
      const url = new URL(n.data.url, location.origin)
      const id = url.pathname.match(/^\/dose\/([^/]+)$/)?.[1]
      if (url.origin === location.origin && id && doseIds.has(id)) n.close()
    } catch {
      // Ignore malformed notification metadata without skipping other alerts.
    }
  }
}
