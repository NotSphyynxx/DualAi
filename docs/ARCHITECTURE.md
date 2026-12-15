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
    PS["ProjectStore"]
    R["MessageRouter (stub)"]
    S["Skills"]
    P["Providers (stub)"]
  end
  subgraph panes["AI panes: no preload, no IPC"]
    C["claude.ai<br/>persist:claude"]
    G["gemini.google.com<br/>persist:gemini"]
  end
  Disk[("userData/projects")]

  UI --> API --> IPC
  IPC --> PM --> C & G
  IPC --> PS --> Disk
  IPC -. later .-> R -.-> P -.-> PM
  S -. prompts .-> R
```

Dotted lines are planned, not connected yet.

- **Main** owns everything with privileges: windows, sessions, disk, and later ffmpeg.
- **Panes** are native `WebContentsView`s drawn over the UI, below its top bar (`TOP_BAR_HEIGHT`).
  Both load once at startup. A layout change only moves or hides them, so they never reload, and
  hidden panes keep running.
- **Renderer** is served from `app://ui` in builds, with the CSP as a response header, and from
  Vite in development.
- **Projects** are stored as `<userData>/projects/<uuid>/project.json`.
