# Dual AI Studio: project guide

Chrome extension for Moroccan e-commerce owners (non-technical; the UI must stay CapCut-simple) to
make short 9:16 product ad videos. Claude and Gemini work through their real web apps, not their APIs:

- **Claude** = director/writer: hooks, Darija script, shot list, Gemini prompts, edit plan
- **Gemini** = camera crew: generates the clips
- **Dual AI** = producer: prepares messages, stores projects, renders the video in Chrome

No API keys, no server. See [ARCHITECTURE.md](ARCHITECTURE.md) for the diagram.

## Commands

| Command                           | What it does                                                  |
| --------------------------------- | ------------------------------------------------------------- |
| `npm run dev`                     | Rebuild `dist` on change (reload it in `chrome://extensions`) |
| `npm run lint` / `npm run format` | Check / fix style (eslint + prettier)                         |
| `npm run typecheck`               | Strict TypeScript                                             |
| `npm test`                        | Unit tests (Vitest, `tests/unit`)                             |
| `npm run e2e`                     | Build, then run the extension in Chromium (`tests/e2e`)       |
| `npm run package`                 | `dual-ai-studio.zip`, the file the Chrome Web Store wants     |

e2e needs `npx playwright install chromium` once. It uses a local server in place of the real sites,
so it needs no accounts. Run lint, typecheck, test and e2e before pushing.

## Why an extension

Two desktop versions came first (in git history) and don't work for these users:

- Sites embedded in Electron: passkeys fail there, and most Google accounts use one.
- Electron beside separate Chrome windows: the user said it must all be under one roof.

An extension runs where the user is already signed in. Don't copy cookies out of Chrome, and don't
disguise an embedded browser: both put users' accounts at risk.

## What the extension may do on the AI sites

**It fills the message box. The user presses send, copies Claude's answer and downloads Gemini's
clips.** Anthropic's consumer terms forbid automated use of claude.ai, and a user's account is at
stake, so never add automatic sending or reading of answers without asking the owner.

- `src/browser/composer.ts` is the only code that runs in the pages. Each function is sent as source
  code, so it must be self-contained.
- It only uses tabs it opened itself (`ownTab`), never the user's other ones.
- When a site changes its page, this file is what breaks. Selectors checked on the real Gemini page
  (signed out) in December 2026. The Claude ones still need a check with a signed-in account.

## Security rules

- Permissions stay minimal. A new one shows users a warning, so justify it in the PR.
- The panel has a strict CSP and no remote code. Avoid inline styles and scripts: they are blocked.
- Page content is untrusted: Claude's answers go through a zod schema, and downloads are taken only
  when they are videos from Gemini's hosts (`isGeminiVideo`).

## Conventions

- TypeScript stays on 6.0 until `typescript-eslint` supports 7.
- UI text goes in `src/panel/i18n/locales/fr.json`, never in components.
- CSS uses logical properties (`inline`/`block`, `start`/`end`) so RTL works.
- Branch from `main`, make small commits, open a PR.

## The ad workflow

1. **Brief**: product name, wishes and photos (`BriefScreen`, also used to edit).
2. **Plan**: the message and photos are put in Claude. The user sends, copies the answer, and clicks
   "Récupérer la réponse" (`skills/adPlan.ts`).
3. **Clips**: one message per shot is put in Gemini. `watchClips` takes each video downloaded from
   Gemini for the first shot without a clip, only while this step is open.
4. **Edit**: Claude gets a still of each clip and returns cuts, motions and captions
   (`skills/editPlan.ts`).
5. **Render**: optional uploaded voice-over and music, then `core/video/render.ts` draws each frame on
   a canvas and encodes it with WebCodecs, through the `mediabunny` library.

The step shown is derived from the project's data (`currentStep` in `StudioScreen.tsx`), not stored.
`PreparedMessage` prepares each message once by itself, and waits while the user signs in.

Users can rewrite the messages in the settings. `answerFormat` is always added and is not editable,
because the app can only read that exact format.

The glow (`.glow`) marks what to do next, and the tutorial teaches users to follow it. Keep it on the
next action only. Tutorial slides are in `src/panel/tutorial/`; change them when a step changes.

## How to

**Add a skill**: copy `src/core/skills/adPlan.ts`; set `id`, `promptTemplate` (`{{placeholders}}`),
`answerFormat`, `outputSchema` and `postProcess`. To let users edit it, add it to `templates.ts` and
`SettingsStore`. Test it as in `tests/unit/skills.test.ts`.

**Add a language**: add `locales/<code>.json` and register it in `i18n/index.ts`. Text direction
follows automatically.

**Publish**: raise `version` in `public/manifest.json`, run `npm run package`, and upload the zip in
the Chrome Web Store dashboard. The first time needs a developer account, screenshots and a privacy
policy.

## Status

Done: the whole workflow, sign-in screen, settings, tutorial, voice-over and music upload, CI.

Next: a check with real signed-in accounts, the Chrome Web Store listing, timeline UI, Darija UI.
