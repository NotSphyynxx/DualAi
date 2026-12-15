# Dual AI Studio: project guide

Desktop app for Moroccan e-commerce owners (non-technical; the UI must stay CapCut-simple) to make
short 9:16 product ad videos. Claude and Gemini work through their real web apps, not their APIs:

- **Claude** = director/writer: hooks, Darija script, shot list, Gemini prompts, edit plan
- **Gemini** = camera crew: generates clips and images, and reviews
- **The app** = producer: routes messages, stores projects, renders the video locally with ffmpeg

Users sign in to both sites themselves inside the app. No API keys and no backend in v1.
See [ARCHITECTURE.md](ARCHITECTURE.md) for the diagram.

## Commands

| Command                           | What it does                                             |
| --------------------------------- | -------------------------------------------------------- |
| `npm run dev`                     | App with hot reload                                      |
| `npm run lint` / `npm run format` | Check / fix style (eslint + prettier)                    |
| `npm run typecheck`               | Strict TypeScript, main and renderer                     |
| `npm test`                        | Unit tests (Vitest, `tests/unit`)                        |
| `npm run e2e`                     | Build, then Playwright in Electron (`tests/e2e`)         |
| `npm run dist`                    | Installers in `release/`; add `-- --win` or `-- --linux` |

Electron's binary downloads on first run; `npx install-electron` fetches it ahead of time.
Run lint, typecheck, test and e2e before pushing. e2e uses local pages, so it needs no accounts.

## Security rules (non-negotiable)

- Every window and view uses `SECURE_WEB_PREFERENCES` (context isolation and sandbox on, Node off).
- **The AI panes never get a preload or any IPC access.** An e2e test enforces it. Later sessions
  must drive the pages from the main process (`webContents`), not from a preload.
- The UI reaches main only through `window.api`. Never expose `ipcRenderer`. Each channel needs a
  zod schema, and `registerIpc` also rejects any sender other than the UI's main frame.
- The UI has a strict CSP and no remote code. Avoid inline styles and scripts: builds block them.
- New windows: only `POPUP_HOSTS` open in the app; other links open in the system browser.
  `NAVIGATION_HOSTS` is a separate, slightly wider list for sign-in steps inside a pane.
- Secrets go only through `src/main/storage/secrets.ts` (Electron `safeStorage`).

## Conventions

- TypeScript stays on 6.0 until `typescript-eslint` supports 7.
- All npm packages are `devDependencies`: Vite bundles them and the app ships no `node_modules`.
- UI text goes in `src/renderer/src/i18n/locales/fr.json`, never in components.
- CSS uses logical properties (`inline`/`block`, `start`/`end`) so RTL works.
- `src/shared/ipc.ts` is bundled into the sandboxed preload: keep it free of imports.
- Branch from `main`, make small commits, open a PR.

## How to

**Add an IPC call**

1. Add the channel to `IPC` and the method to `DualAiApi` in `src/shared/ipc.ts`.
2. Add its payload schema in `src/main/ipcSchemas.ts` (typecheck fails if you forget).
3. Handle it in `src/main/ipc.ts` and expose it in `src/preload/index.ts`.

**Add a skill**

1. Copy `src/main/skills/adPlan.ts`; set `id`, `promptTemplate` (`{{placeholders}}`),
   `outputSchema` and `postProcess`.
2. Test it with `renderPrompt` and `parseSkillOutput`, as in `tests/unit/skills.test.ts`.

**Add a provider**

1. Implement `AIProvider` and/or `VideoProvider` from `src/main/providers/types.ts`.
2. For a new web pane, add the id to `PROVIDER_IDS`, its URL and `persist:` partition to
   `panes/config.ts`, its place in `panes/layout.ts`, and its selectors to `selectors.json`.
3. Add it to `MESSAGE_TARGETS` in `src/main/router/MessageRouter.ts` if messages can go to it.

**Add a language**: add `locales/<code>.json` and register it in `i18n/index.ts`. Text direction
follows automatically; swapping the split panes for RTL is a TODO in `panes/layout.ts`.

## The ad workflow (guided handoff)

The user carries messages between the AIs; the app prepares them and does the rest. **The app never
types into, clicks in or reads the AI pages.** That was a deliberate choice, to protect users'
accounts: automating claude.ai or gemini.google.com may break their consumer terms. Don't add
automation without asking the owner.

1. **Brief**: product name, wishes and photo (`BriefScreen`).
2. **Plan**: the user drags the photo and prompt into Claude, then pastes back its JSON (`skills/adPlan.ts`).
3. **Clips**: one prompt per shot goes to Gemini. A video downloaded in a pane is caught by
   `DownloadCapture` and fills the first shot without a clip.
4. **Edit**: Claude gets a still of each clip and returns cuts, motions and captions (`skills/editPlan.ts`).
5. **Render**: `studio/render.ts` builds one ffmpeg command. Captions are PNGs drawn by the UI
   (`renderer/src/studio/captions.ts`), because the browser shapes Arabic script correctly.

The step shown is derived from the project's data (`currentStep` in `StudioScreen.tsx`), not stored.
Dragging files uses `webContents.startDrag`; dragging text is plain HTML drag and drop.

The glow (`.glow`) marks what to do next, and the tutorial teaches users to follow it. Keep it on the
next action only. Tutorial slides are in `renderer/src/tutorial/`; change them when a step changes.

**ffmpeg** comes from `ffmpeg-static`. `scripts/fetch-ffmpeg.cjs` downloads the right binary for each
packaged platform. It is a GPL build: review its obligations before distributing the app.

## Status

Done: window, panes, persistent sessions, CI, packaging, guided workflow, drag and drop, tutorial,
ffmpeg render.

Stubs, not connected to the UI: router, web providers, secrets. They are only needed if the handoff is
automated (through the official APIs, for example) or Seedance is added.

Later sessions (`grep -rn "TODO(" src`): timeline UI, music, voice notes and voice-over, chat drawer,
Seedance, auto-update, app icons, code signing.
