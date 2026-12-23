<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.png">
  <img src="docs/readme/banner-light.png" alt="remeed: stock, care, reminders and the people close to you, every day">
</picture>

<p align="center">
  <a href="https://remeed.fr"><img src="https://img.shields.io/badge/open-remeed.fr-0016d7?style=for-the-badge" alt="Open remeed.fr"></a>
  <a href="docs/ANDROID.md"><img src="https://img.shields.io/badge/Android-install-557a5a?style=for-the-badge&logo=android&logoColor=white" alt="Install on Android"></a>
  <a href="#install"><img src="https://img.shields.io/badge/iPhone-add%20to%20home%20screen-a85a3c?style=for-the-badge&logo=apple&logoColor=white" alt="Install on iPhone"></a>
  <a href="https://github.com/evanhzg/remeed/releases/latest"><img src="https://img.shields.io/github/v/release/evanhzg/remeed?style=for-the-badge&color=171a2c&label=version" alt="Latest version"></a>
</p>

<p align="center">
  <b>Your medicines, supplies, reminders and health notes in one calm daily app,<br>shared with the people you choose.</b><br>
  <sub><i>re</i> + <i>remed(y)</i> + <i>meed</i>, an old word for an earned reward.</sub>
</p>

<br>

<table>
  <tr>
    <td align="center" width="20%"><img src="docs/readme/today.png" alt="Today"><br><b>Today</b><br><sub>glucose, last dose, the day at a glance</sub></td>
    <td align="center" width="20%"><img src="docs/readme/stock.png" alt="Stock"><br><b>Stock</b><br><sub>what runs out, and when</sub></td>
    <td align="center" width="20%"><img src="docs/readme/plan.png" alt="Plan"><br><b>Plan</b><br><sub>reminders that take from the stock</sub></td>
    <td align="center" width="20%"><img src="docs/readme/goals.png" alt="Goals"><br><b>Goals</b><br><sub>steps, counters and timers</sub></td>
    <td align="center" width="20%"><img src="docs/readme/today-dark.png" alt="Dark mode"><br><b>Dark mode</b><br><sub>deep ink blue, never pure black</sub></td>
  </tr>
</table>

## ✱ What it does

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>📦 Stock</h3>
      Medicines, sensors, infusion sets and strips, with run-out, change and expiry dates. Scan a box to find it. Taking a reminder's medicine takes it out of the stock, and one tap puts a box on the pharmacy list.
    </td>
    <td width="50%" valign="top">
      <h3>🩸 Diabetes</h3>
      Glucose, insulin, carbs and meals, with pens or a pump. Readings from CareLink, Dexcom or FreeStyle Libre (unofficial connections), time in range, and a home screen widget.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>⏰ Plan</h3>
      Reminders and appointments, a calendar, shopping and pharmacy lists, goals with steps and timers, and workout routines. Notifications on the phone, even with the app closed.
    </td>
    <td valign="top">
      <h3>🌿 Your conditions</h3>
      Say what you live with (diabetes, depression, migraine, high blood pressure…) and the app shows what helps: a ten-second check-in, trends, the PHQ-9 and GAD-7 questionnaires, a support plan with helplines, and a summary for your doctor.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>👥 Circle</h3>
      Share what you choose with people you trust, item by item, with a conversation on each one. Your health notes are never shared.
    </td>
    <td valign="top">
      <h3>🔐 Yours</h3>
      Works offline, in French and English, light or dark. Without an account everything stays on the device; with one, a private copy syncs across your phones. Sign in with Google, a passkey (Face ID, fingerprint, security key) or an e-mail.
    </td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/readme/welcome.png" alt="Welcome tour"><br><sub>A short welcome tour sets it up</sub></td>
    <td align="center" width="33%"><img src="docs/readme/sign-in.png" alt="Sign in"><br><sub>Sign in with Google or a passkey</sub></td>
    <td align="center" width="33%"><img src="docs/readme/plan-dark.png" alt="Plan in dark mode"><br><sub>Every screen in light and dark</sub></td>
  </tr>
</table>

## 📲 Install

remeed is a web app: it installs from the browser, and every update arrives by itself.

| | How |
|---|---|
| **iPhone, iPad** | Open [remeed.fr](https://remeed.fr) in Safari → **Share** → **Add to Home Screen**. |
| **Android** | Download **[remeed.apk](https://github.com/evanhzg/remeed/releases/download/android/remeed.apk)** and install it ([step by step](docs/ANDROID.md)), or open [remeed.fr](https://remeed.fr) in Chrome → **⋮** → **Install app**. |
| **Computer** | Open [remeed.fr](https://remeed.fr) in Chrome or Edge → the install icon in the address bar. Or just use it in a tab. |

> [!IMPORTANT]
> remeed is a personal project and a reminder tool. It is not a medical device and gives no medical advice. Glucose readings can be late or missing: always rely on your own devices for treatment decisions and alarms.

## 🛠 Develop

<p>
  <img src="https://img.shields.io/badge/Expo-SDK%2058-171a2c?style=flat-square&logo=expo&logoColor=white" alt="Expo SDK 58">
  <img src="https://img.shields.io/badge/React%20Native-web-0016d7?style=flat-square&logo=react&logoColor=white" alt="React Native for web">
  <img src="https://img.shields.io/badge/Supabase-EU-3a767c?style=flat-square&logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/tests-Vitest%20%2B%20Playwright-86577f?style=flat-square" alt="Vitest and Playwright">
</p>

```bash
npm install
npm run web        # or: npx expo start
npm run typecheck
npm test           # unit tests
npm run build:web  # static site in dist/
npm run go         # on a phone, in Expo Go
npm run e2e        # Playwright on iPhone and Android screens (npx playwright install chromium webkit once)
```

Expo Router screens live in `app/`, logic and stores in `lib/`, design tokens in `constants/theme.ts`. The data syncs through Supabase (`supabase/`: migrations, row-level security and edge functions).

The screenshots above come from `node scripts/readme-shots.mjs` (after `npm run build:web`), with made-up data.

| Read more | |
|---|---|
| [`docs/PLAN.md`](docs/PLAN.md) | what is built and what comes next |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | server, database and functions |
| [`docs/SECURITY.md`](docs/SECURITY.md) | how data is protected, and the known limits |
| [`docs/SHARING.md`](docs/SHARING.md) | how the circle works |
| [`docs/ANDROID.md`](docs/ANDROID.md) | the Android app: installing and building it |
| [`docs/NATIVE.md`](docs/NATIVE.md) | the iPhone and Android app being made with Expo |

<p align="center"><sub>Made in France, with care ✱ <a href="https://remeed.fr">remeed.fr</a></sub></p>
