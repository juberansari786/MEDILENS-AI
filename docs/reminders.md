# Reminders and stock

## Device setup

1. Run a production build and open the preview on localhost, or open your HTTPS deployment. The Vite development server does not register the production service worker.
2. Create a profile and check its time zone under **Profile → Edit profile**. The initial zone is Asia/Kolkata. Set the daily routine before entering any meal-relative times.
3. Open **Profile → Permissions and setup**. Use the individual controls for sound and notifications. Check the browser site settings if permission was denied. A supported browser with an active service worker is required to test notifications. Device sound limits, focus settings and battery controls still apply.
4. Under **Profile → Reminders**, review advance times, sound, vibration, voice and the optional follow-up. The default advance offsets are 30, 20 and 5 minutes. Medicine names are hidden by default. Voice needs an installed, on-device voice for the selected language. Test the voice on the actual phone.
5. For background notifications, sign in and follow [the cloud and Web Push setup](cloud.md). Register each device separately. Check a test push and a scheduled push with fictional records before relying on a setup.

## Behavior

Each schedule uses the time zone of its profile. Calendar rules use local dates. A fixed interval uses elapsed hours from its start. A meal offset can cross midnight while retaining the calendar rule of the meal date. The meal log previews a change and requires confirmation. Timings marked as needed have no automated alarms. Changing or pausing a schedule preserves recorded intake history.

The browser projects the current day and the following 31 days. The active app refreshes this window, and configured cloud accounts can renew it through the scheduled job. A foreground check runs every two seconds while the document is visible. It looks for the current reminder minute and does not replay stale preparation messages. A profile's simultaneous doses share a notification, but each dose has its own record. The alarm is bounded. Leaving the app stops playback. Silence does not confirm intake or cancel a separately configured follow-up.

Open tabs coordinate short-lived notification claims with Web Locks when available and opaque event tokens in local storage. Blocked storage, unsupported locking, browser restarts and separate devices can affect deduplication. The app checks whether a push subscription already exists before issuing an online foreground notification. Once registered, keep the server scheduler functioning even when using the app in the foreground.

The dashboard flags low stock, refill dates, expiry within 30, 15 or 7 days, and expired batches. With notifications allowed, an open app without online push delivery can post one combined inventory notice per affected profile per calendar day. Tapping it opens the stock list. Only the active batch is counted. When replacing a batch, enter the new total. Audit entries retain previous adjustments.

## Limits and checks

The browser may suspend pages. A closed app cannot guarantee an audible alarm, speech, camera launch or exact-second notification. Unsynced offline edits can leave an older server reminder active. Check the latest profile and schedule before recording anything. Unconfirmed records do not establish that a dose was missed.

For local checks, run `npx vitest run tests/engine`. The timer, notification and voice tests use browser substitutes. They do not contact push services. For device acceptance, check locked-screen delivery, interrupted connectivity, paused schedules, account changes, denied permissions, language availability, low-power behavior and two simultaneous medicines on supported Android devices. Verify that a single confirmation affects only its own stock, and undo restores the amount deducted.
