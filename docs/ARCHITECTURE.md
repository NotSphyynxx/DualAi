# Architecture

```mermaid
flowchart LR
  subgraph Chrome["One Chrome window"]
    subgraph Tabs["Tabs, with the user's own accounts"]
      claude["claude.ai"]
      gemini["gemini.google.com"]
    end
    subgraph Panel["Dual AI side panel"]
      ui["React UI<br/>src/panel"]
      browser["src/browser<br/>tabs, message box, downloads"]
      studio["StudioService<br/>src/core"]
      video["Video renderer<br/>WebCodecs"]
      db[("IndexedDB<br/>projects and files")]
    end
  end
  ui --> studio
  ui --> browser
  studio --> video
  studio <--> db
  browser -- "prepares a message" --> claude
  browser -- "prepares a message" --> gemini
  claude -- "user copies the answer" --> ui
  gemini -- "user downloads the clip" --> browser
```

- There is no server. Projects, photos and videos stay on the user's computer.
- The background worker only makes the toolbar button open the panel.
- `src/core` has no Chrome extension calls, so most of it runs in unit tests.
