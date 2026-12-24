# The iPhone and Android app

remeed as an app of its own, made from the same code as the website with [Expo](https://docs.expo.dev) and built in Expo's cloud: no Mac, no Android Studio. It isn't in any store yet. The Android app people install today is still the one of [`ANDROID.md`](ANDROID.md), which opens remeed.fr.

## Try it on an iPhone, with Expo Go

There is no Apple developer account yet, and without one nothing else can be installed on an iPhone.

1. Install **Expo Go** from the App Store.
2. Open this link on the iPhone, or scan its QR code with the Camera app:
   `exp://u.expo.dev/0c6f674a-71ab-4818-853e-017606ef21c1?channel-name=expo-go&runtime-version=exposdk:58.0.0`
3. remeed opens. It is the real remeed: sign in and your data is there.

The link stays the same from one update to the next. To send a new version there:

```bash
npm run native -- expo-go "What changed"
```

To know:

- Expo Go opens one version of Expo's SDK, the one of the app: 58. Expo announces that the App Store moves to 59 early in January 2027. From then on, the link stops opening until remeed moves to SDK 59 too (then change `58.0.0` in the link).
- On Android, take the APK below: in Expo Go for Android, Google sign-in doesn't come back to remeed.
- While writing code: `npm run go`. The computer and Expo Go must be signed in to the same Expo account.

## The three forms

`APP_VARIANT` chooses one (`app.config.js`), and each build profile sets it (`eas.json`). Each has its own ID, so they sit side by side on a phone.

| Profile | Name | ID | Opens with | What it makes | Updates from |
|---|---|---|---|---|---|
| `development` | remeed dev | `fr.remeed.app.dev` | `remeed-dev://` | debug build, Android or iPhone simulator, for a dev server | |
| `preview` | remeed test | `fr.remeed.app.preview` | `remeed-preview://` | an APK to install | channel `preview` |
| `preview-simulator` | remeed test | `fr.remeed.app.preview` | `remeed-preview://` | for the iPhone simulator of a Mac | channel `preview` |
| `production` | remeed | `fr.remeed.app` | `remeed://` | for the stores | channel `production` |

All of them talk to the real remeed server. `expo-dev-client` is left out on purpose: `npm run go` opens Expo Go.

## Build and update

Sign in once with `npx eas-cli@latest login`.

```bash
npm run native -- build preview android          # an APK, with its link and QR code
npm run native -- build preview-simulator ios
npm run native -- update preview "What changed"  # to the test apps already installed
```

Always through `npm run native`, never `eas build` alone. The free plan counts the builds of the month; an update costs none.

**The version** is the one of the website, worked out from git history (`scripts/version.js`, [`DEPLOY.md`](DEPLOY.md#versions)), without `-dev`: Apple takes numbers only. The build machine gets a copy without the history, so `scripts/native.js` sends the version in `.app-version.json`, which exists only while a build is being sent. `.easignore` replaces `.gitignore` there and lets that file through: something added to `.gitignore` because it is private must be added to both.

**An update** changes the JavaScript and the pictures, not the native code. The app looks for one when it opens and shows it the next time. It reaches the installed apps whose native code is the same: a fingerprint decides, not the version (`fingerprint.config.js`). After adding a package with native code, changing a plugin or `app.json`, make a new build.

`ios/` and `android/` are made by each build from `app.json` and `plugins/`: never by hand.

## What only the website does

| | In the app |
|---|---|
| News of the circle, messages, shared timers: what only the server knows | Not received: the settings say so. One's own reminders ring, see below |
| Passkeys | Hidden. E-mail, Google and codes work |
| Exporting and importing a backup, the CSV of readings, the PDF of the glucose report, the pictures of the emergency card and of the look back | Hidden, or "on remeed.fr" |
| Adding a photo to a message or a prescription | Hidden or "on remeed.fr"; photos received show |
| Linking a sensor or a pump | "On remeed.fr". Once linked, its readings show |
| The iPhone widget, shortcuts and the choice of icon | Hidden |
| Buying remeed design | Hidden: Apple and Google ask that it goes through them |
| Moving a reminder in the calendar with a finger | Open it to change its day |
| 3D scenes | A drawing in their place |
| Links to remeed.fr | Open the website |

Dates and times are typed (2026-12-24, 08:30). When a screen gets a feature the app can't have, add it here.

How it is done: `Platform.OS === 'web'` around a button, or a file with a twin ending in `.native.ts` (`lib/device.ts`, `lib/lifecycle.ts`, `components/useKeyboardInset.ts`). React Native has a `window` but no `document`, `location` or `localStorage`: guard with `Platform.OS`, not with `typeof window`.

On the phone, data is kept by AsyncStorage, in the app's private folder. On Android it is left out of the phone's backup to Google (`allowBackup`), and its limit goes from 6 MB to 100 (`plugins/storageSize.js`): a full year of notes takes more than 1.

## Reminders

The phone rings them itself: no server, no account, no connection, app closed. `lib/phonePlan.ts` asks the planners of the push function what they would send at each coming moment, so the words, the times and the quiet hours are the same. `lib/push.native.ts` gives the result to the phone, again after each change, each opening and each return to the app.

- **At most 60 at a time, two weeks ahead.** An iPhone keeps 64 and drops the rest without a word. When there are too many, the repeats of the far days go first. The last ring of a repeating reminder asks to open remeed.
- **A change made on another device** counts here once remeed has been opened here.
- **Android rings up to an hour late** until it is allowed to be exact (Android 14 and later). The app asks, on Today too. A reminder that rings until it is done is set as an alarm clock, which saving battery doesn't delay; Android then shows a small clock at the top.
- **"Force stop"** in Android's settings erases every ring until remeed is opened.
- **Signing out** turns them off on this phone, as on the web.
- With remeed.fr installed on the same phone and its notifications on, each reminder rings twice.
- In Expo Go they ring under the name Expo Go.

## Sign-in addresses

Google's page opens in a browser over the app and comes back to `<scheme>://auth`. Supabase accepts these four and nothing wider (Authentication → URL Configuration):

`remeed://auth` · `remeed-preview://auth` · `remeed-dev://auth` · `exp://u.expo.dev/0c6f674a-71ab-4818-853e-017606ef21c1/--/auth` (Expo Go, this project only)

## Before a store

Nothing here is started. `eas.json` only says that a first Google Play version would be a draft on the internal track.

- [ ] **Accounts.** Apple Developer (99 $ a year), Google Play (25 $ once).
- [ ] **Health data hosting and the data-protection review.** Opening widely waits for them: [`RGPD.md`](RGPD.md#ce-qui-reste-à-faire).
- [ ] **Privacy policy at a public address**, asked by both stores. The text is in the app (`/legal`); its missing parts must be filled in first.
- [ ] **Apple's privacy labels and Google's Data safety**, from the register in [`RGPD.md`](RGPD.md#registre-des-traitements). Linked to the person: health, e-mail, name, photos and messages, what they enter. No tracking, no ads. Encrypted on the way; can be deleted.
- [ ] **Google's health apps declaration.**
- [ ] **Not a medical device.** The page in the store says the same as the app: a reminder, not medical advice; no dose is ever worked out.
- [ ] **Deleting the account** from the app (Settings → Account) and, for Google, from a web page that explains it.
- [ ] **Sign in with Apple.** Asked by Apple when an app offers Google sign-in, unless another choice protects as much.
- [ ] **remeed design.** Sold in an iPhone app, it goes through Apple's purchases. Until then the app doesn't mention a price.
- [ ] **Signing `fr.remeed.app` on Android.** The app of [`ANDROID.md`](ANDROID.md) already has this ID and its own key. Android replaces an app only with one signed by the same key. Decide before the first production build: give that key to EAS and to Play, or start with a new key and ask everyone to uninstall first.
- [ ] **Moving the people of the Android app.** Without an account, what they noted is in their browser and won't follow: they must sign in, or export and import, before. Their reminders ring in the new app only once turned on there.
- [ ] **Links to remeed.fr that open the app**, invitations above all.
- [ ] **Store pictures and texts**, in French and English.
