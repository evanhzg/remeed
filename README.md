# remeed ✱

Stock, care, plans and family, in one daily app: **[remeed.fr](https://remeed.fr)**

*re* + *remed(y)* + *meed* (old word for an earned reward).

It is a web app you install from the browser (iPhone: Safari → Share → Add to Home Screen). It works offline, in French and English, light or dark. Accounts are by invitation; without one, everything stays on the device.

> remeed is a personal project and a reminder tool. It is not a medical device and gives no medical advice. Glucose readings can be late or missing: always rely on your own devices for treatment decisions and alarms.

## What it does
- **Stock:** medicines, sensors, sets and strips, with run-out, change and expiry dates. Taking a reminder's medicine takes it out of the stock.
- **Your conditions:** say what you live with (diabetes, depression, migraine, high blood pressure…) and the app shows what is useful for it. A ten-second check-in (mood, sleep, pain, blood pressure, your own measures), trends, the PHQ-9 and GAD-7 questionnaires, a support plan with helplines, and a summary for your doctor. Never shared with the circle.
- **Diabetes:** glucose, insulin, carbs and meals; pens or pump. Readings from CareLink, Dexcom or FreeStyle Libre (unofficial connections).
- **Plan:** reminders and appointments, shopping and pharmacy lists, goals with steps and timers, workout routines.
- **Circle:** share what you choose with people you trust, with a conversation on each item.
- **Notifications** on the phone, and a home screen widget through Scriptable: choose what it shows, in which order, and a discreet mode.

## Develop
```bash
npm install
npm run web        # or: npx expo start
npm run typecheck
npm test           # unit tests
npm run build:web  # static site in dist/
npm run e2e        # Playwright on phone screens (npx playwright install chromium webkit once)
```

Expo (React Native for web) and Supabase. Design tokens are in `constants/theme.ts`.

- `docs/PLAN.md`: what is built and what comes next
- `docs/DEPLOY.md`: server, database and functions
- `docs/SECURITY.md`: how data is protected, and the known limits
- `docs/SHARING.md`: how the circle works
