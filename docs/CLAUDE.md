# Dual AI Studio: project guide

Chrome extension for Moroccan e-commerce owners (non-technical; the UI must stay CapCut-simple) to
make short 9:16 product ad videos. Claude and Gemini work through their real web apps, not their APIs:

- **Claude** = director, editor and motion designer: script, shots, clip review, the whole edit
- **Gemini** = camera crew: films the clips
- **Dual AI** = producer: carries the work between them and renders exactly what Claude designed

The user gives an idea and photos, clicks once, and gets a video. They can then ask for changes in
their own words.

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

## What the extension does on the AI sites

It sends messages, reads answers and fetches clips by itself. **The owner chose this in December 2026**
after being told that Anthropic's consumer terms restrict automated use of claude.ai, and that
accounts could be limited. So:

- `ConnectScreen` tells users about that risk, and nothing is sent before they agree. Keep it.
- Never hide the automation, and never get around a check, a limit or a refusal. When a site wants
  something, the autopilot stops and tells the user.
- `src/browser/composer.ts` is the only code that runs in the pages. Each function is sent as source
  code, so it must be self-contained. When a site changes, this is the file to fix.
- Only tabs the panel opened are used (`ownTab`), never the user's other ones.
- Checked on the real Gemini page, signed out: writing, attaching, sending, reading. Not checked yet:
  a signed-in Claude, and where Gemini puts its videos.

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

`nextJob` (`src/core/jobs.ts`) picks the next job from the project's data alone, so work can stop
anywhere and go on later. `Autopilot` runs the jobs in order:

1. **plan**: Claude turns the brief and photos into a script and shots.
2. **film**: Gemini films each shot. If it refuses, Claude rewords the message once (`reprompt`).
3. **review**: Claude compares the clips with the photos. Gemini films the refused ones again, once.
4. **edit**: Claude designs the video from pictures of every clip.
5. **render**: `core/video/render.ts` plays that design with WebCodecs, through `mediabunny`.
6. **check**: Claude looks at the rendered video and corrects its edit, once.
7. **revise**: only when the user asks for a change or adds a sound.

An unusable answer is sent back to Claude once, with the reason. Every loop is limited, because
Gemini videos use up the user's daily quota.

**The app never makes creative choices.** `src/core/edit.ts` is the language Claude designs in (scenes,
camera keyframes, transitions, text, shapes, photos, sound levels). To give Claude a new effect, add
it to the schema, to `EDIT_GUIDE` and to the renderer.

Users can rewrite the messages in the settings. `answerFormat` is always added and is not editable,
because the app can only read that exact format.

The glow (`.glow`) means the user has something to do, and the tutorial teaches that. Keep it on the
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

Done: the autopilot, Claude's editing language, changes on request, sound, settings, tutorial, CI.

Next: a full run with real signed-in accounts, the Chrome Web Store listing, Darija UI.
