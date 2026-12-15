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
      browser["src/browser<br/>tabs, sending, reading"]
      pilot["Autopilot"]
      studio["StudioService"]
      video["Video renderer<br/>WebCodecs"]
      db[("IndexedDB<br/>projects and files")]
    end
  end
  ui -- "start, pause" --> pilot
  pilot --> studio
  pilot --> browser
  studio -- "Claude's design" --> video
  studio <--> db
  browser <-- "messages and answers" --> claude
  browser <-- "messages and clips" --> gemini
```

- There is no server. Projects, photos and videos stay on the user's computer.
- The background worker only makes the toolbar button open the panel.
- `src/core` has no Chrome extension calls, so most of it runs in unit tests.
