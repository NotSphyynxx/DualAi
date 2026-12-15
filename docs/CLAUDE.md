# Dual AI Studio: project guide

Desktop app for Moroccan e-commerce owners (non-technical; the UI must stay CapCut-simple) to make
short 9:16 product ad videos. Claude and Gemini work through their real web apps, not their APIs:

- **Claude** = director/writer: hooks, Darija script, shot list, Gemini prompts, edit plan
- **Gemini** = camera crew: generates clips and images, and reviews
- **The app** = producer: routes messages, stores projects, renders the video locally with ffmpeg

Both run in the user's real Chrome, beside the app. No API keys and no backend in v1.
See [ARCHITECTURE.md](ARCHITECTURE.md) for the diagram.

## Commands

| Command                                 | What it does                                             |
| --------------------------------------- | -------------------------------------------------------- |
| `npm run dev`                           | App with hot reload                                      |
| `npm run lint` / `npm run format`       | Check / fix style (eslint + prettier)                    |
| `npm run typecheck`                     | Strict TypeScript, main and renderer                     |
| `npm test`                              | Unit tests (Vitest, `tests/unit`)                        |
| `npm run e2e`                           | Build, then Playwright in Electron (`tests/e2e`)         |
| `node scripts/smoke-packaged.mjs <exe>` | Run a packaged app and render a video with it            |
| `npm run dist`                          | Installers in `release/`; add `-- --win` or `-- --linux` |

Electron's binary downloads on first run; `npx install-electron` fetches it ahead of time.
Run lint, typecheck, test and e2e before pushing. e2e uses local pages, so it needs no accounts.

## Security rules (non-negotiable)

- Every window and view uses `SECURE_WEB_PREFERENCES` (context isolation and sandbox on, Node off).
- **Third-party sites never run inside the app.** Its only web contents is the UI (an e2e test checks).
- The UI reaches main only through `window.api`. Never expose `ipcRenderer`. Each channel needs a
  zod schema, and `registerIpc` also rejects any sender other than the UI's main frame.
- The UI has a strict CSP and no remote code. Avoid inline styles and scripts: builds block them.
- The UI can't navigate away or open windows; links open in the system browser.
- Secrets go only through `src/main/storage/secrets.ts` (Electron `safeStorage`).

## Conventions

- TypeScript stays on 6.0 until `typescript-eslint` supports 7.
- All npm packages are `devDependencies`: Vite bundles them and the app ships no `node_modules`.
- UI text goes in `src/renderer/src/i18n/locales/fr.json`, never in components.
- CSS uses logical properties (`inline`/`block`, `start`/`end`) so RTL works.
- `src/shared/ipc.ts` is bundled into the sandboxed preload: keep it and
  `src/shared/templates.ts` free of runtime imports.
- Branch from `main`, make small commits, open a PR.

## How to

**Add an IPC call**

1. Add the channel to `IPC` and the method to `DualAiApi` in `src/shared/ipc.ts`.
2. Add its payload schema in `src/main/ipcSchemas.ts` (typecheck fails if you forget).
3. Handle it in `src/main/ipc.ts` and expose it in `src/preload/index.ts`.

**Add a skill**

1. Copy `src/main/skills/adPlan.ts`; set `id`, `promptTemplate` (`{{placeholders}}`),
   `answerFormat`, `outputSchema` and `postProcess`.
2. To let users edit it, add it to `shared/templates.ts` and `SettingsStore`.
3. Test it with `renderPrompt` and `parseSkillOutput`, as in `tests/unit/skills.test.ts`.

**Add a language**: add `locales/<code>.json` and register it in `i18n/index.ts`. Text direction
follows automatically.

## Claude and Gemini run in Chrome, not in the app

Both refuse sign-in inside an embedded view (Claude's check never ends, Google blocks it), so the
first version with `WebContentsView` panes was removed. Don't bring it back or try to disguise it.

`AssistantLauncher` starts Chrome (else Edge or Chromium, else the default browser) in app mode, beside
the app, which docks itself on top. Each assistant has its own browser profile under
`<userData>/assistants`: the user signs in once per assistant. Separate profiles also matter for
layout, because a browser that is already running ignores the requested window position.

## The ad workflow (guided handoff)

The user carries messages between the AIs; the app prepares them and does the rest. **The app never
types into, clicks in or reads the AI pages**, and starts Chrome without any remote-control option.
That was a deliberate choice, to protect users' accounts: automating claude.ai or gemini.google.com
may break their consumer terms. Don't add automation without asking the owner.

1. **Brief**: product name, wishes and photos (`BriefScreen`, also used to edit).
2. **Plan**: the user drags the photos and message into Claude, then pastes back its JSON (`skills/adPlan.ts`).
3. **Clips**: one message per shot goes to Gemini. `DownloadsWatcher` copies each new video in the
   Downloads folder to the first shot without a clip, only while this step is open.
4. **Edit**: Claude gets a still of each clip and returns cuts, motions and captions (`skills/editPlan.ts`).
5. **Render**: optional uploaded voice-over and music, then `studio/render.ts` builds one ffmpeg
   command. Captions are PNGs drawn by the UI (`renderer/src/studio/captions.ts`), because the browser
   shapes Arabic script correctly.

Users can rewrite the messages in the settings. `answerFormat` is always added and is not editable,
because the app can only read that exact format.

The step shown is derived from the project's data (`currentStep` in `StudioScreen.tsx`), not stored.
Dragging files uses `webContents.startDrag`; dragging text is plain HTML drag and drop.

The glow (`.glow`) marks what to do next, and the tutorial teaches users to follow it. Keep it on the
next action only. Tutorial slides are in `renderer/src/tutorial/`; change them when a step changes.

**ffmpeg** comes from `ffmpeg-static`. `scripts/fetch-ffmpeg.cjs` downloads the right binary for each
packaged platform. It is a GPL build. Don't use `-stream_loop`: it makes this version hang on exit.

## Installers

CI builds both installers, installs and runs them with `scripts/smoke-packaged.mjs`, and keeps them as
downloadable artifacts. The Windows one is unsigned, so SmartScreen warns. Signing needs a code-signing
certificate: set `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` when running `npm run dist`.
The icon is `build/icon.png`, exported from `build/icon.svg`.

## Status

Done: the whole guided workflow, settings, tutorial, voice-over and music upload, CI, installers.

Stubs, not connected to the UI: router, provider interfaces, secrets. They are only needed if the
handoff is automated through the official APIs, or Seedance is added.

Later sessions (`grep -rn "TODO(" src`): timeline UI, chat drawer, Seedance, auto-update, code signing.
