# remeed ✱

Stock, care, plans and family, in one daily app. Built with widgets and alerts in mind.

*re* + *remed(y)* + *meed* (old word for an earned reward).

## Status: v0.1, local only (M1 slice)
- Today / Stock / Agenda / Discu tabs. Bottom bar on mobile, sidebar on desktop (≥ 900 px)
- Items from templates (CGM sensor, pump site, insulin pen, needles, strips, pills, other)
- −1 / +1, "Changed" for items swapped on a cycle, history
- Run-out, change-cycle and expiry prediction (`lib/predict.ts`, unit-tested)
- FR / EN, light / dark
- Data stays on the device (AsyncStorage). Supabase sync arrives in M2

## Develop
```bash
npm install
npm run web        # or: npx expo start
npm test           # prediction unit tests
npm run typecheck
npm run e2e        # Playwright on phone screens (npx playwright install chromium webkit once)
npm run build:web  # static SPA in dist/, for tools.evanhz.fr
```

The design follows monid.ai: white canvas, ink `#1e1e1e`, accent `#0016d7`, Outfit / Inter / JetBrains Mono. Tokens are in `constants/theme.ts`.

See `docs/PLAN.md` for the full roadmap.
