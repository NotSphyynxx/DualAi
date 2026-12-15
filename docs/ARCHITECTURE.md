# Architecture

```mermaid
flowchart LR
  subgraph renderer["Renderer: React UI (sandboxed)"]
    UI["Top bar + Projets"]
  end
  subgraph preload["Preload"]
    API["window.api (typed allowlist)"]
  end
  subgraph main["Main process"]
    IPC["ipc.ts: sender check + zod"]
    PM["PaneManager"]
    ST["StudioService"]
    S["Skills: prompts + answer checks"]
    DC["DownloadCapture"]
    PS["ProjectStore"]
    R["MessageRouter + Providers (stubs)"]
  end
  subgraph panes["AI panes: no preload, no IPC"]
    C["claude.ai<br/>persist:claude"]
    G["gemini.google.com<br/>persist:gemini"]
  end
  Disk[("userData/projects")]

  FF["ffmpeg"]

  UI --> API --> IPC
  IPC --> PM --> C & G
  IPC --> ST --> PS --> Disk
  ST --> S
  ST --> FF
  C & G -- downloads --> DC --> ST
  UI == "user drags files and messages" ==> C & G
  C == "user pastes the answer" ==> UI
  IPC -. later .-> R
```

Thick lines are done by the user, by hand. Dotted lines are planned, not connected yet.

- **Main** owns everything with privileges: windows, sessions, disk, and ffmpeg.
- **Panes** are native `WebContentsView`s drawn over the UI, below its top
  bar (`TOP_BAR_HEIGHT`) and beside its panel (`PANEL_WIDTH`).
  Both load once at startup. A layout change only moves or hides them, so they never reload, and
  hidden panes keep running.
- **Renderer** is served from `app://ui` in builds, with the CSP as a response header, and from
  Vite in development.
- **Projects** are stored as `<userData>/projects/<uuid>/project.json`, with their media files alongside.
