# Architecture

```mermaid
flowchart LR
  subgraph app["Dual AI Studio"]
    subgraph renderer["Renderer: React UI (sandboxed)"]
      UI["Projects, brief, steps, settings, tutorial"]
    end
    subgraph preload["Preload"]
      API["window.api (typed allowlist)"]
    end
    subgraph main["Main process"]
      IPC["ipc.ts: sender check + zod"]
      AL["AssistantLauncher"]
      ST["StudioService"]
      S["Skills: prompts + answer checks"]
      DW["DownloadsWatcher"]
      PS["ProjectStore + SettingsStore"]
    end
  end
  subgraph chrome["User's Chrome, one profile each"]
    C["claude.ai"]
    G["gemini.google.com"]
  end
  Disk[("userData")]
  DL[("Downloads folder")]
  FF["ffmpeg"]

  UI --> API --> IPC
  IPC --> AL -- "opens, nothing else" --> C & G
  IPC --> ST --> PS --> Disk
  ST --> S
  ST --> FF
  G -- "user downloads a clip" --> DL --> DW --> ST
  UI == "user drags files and messages" ==> C & G
  C == "user pastes the answer" ==> UI
```

Thick lines are done by the user, by hand.

- **Main** owns everything with privileges: the window, starting the browser, disk and ffmpeg.
- **The window has two modes** (`windowMode.ts`): wide, and docked as a narrow column that stays on top
  beside the assistant.
- **Renderer** is served from `app://ui` in builds, with the CSP as a response header, and from
  Vite in development.
- **Projects** are stored as `<userData>/projects/<uuid>/project.json`, with their media files
  alongside. Edited prompt templates are in `<userData>/settings.json`.
