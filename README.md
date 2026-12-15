# Dual AI Studio

Chrome extension that helps Moroccan e-commerce owners make short 9:16 product ad videos, with
Claude (director and editor) and Gemini (camera crew). The user gives an idea and photos, and the two
work together until the video is ready. Both run in the user's own Chrome tabs, with their own
accounts, next to the Dual AI panel.

## Try it

Needs Node.js 22.12 or newer.

```sh
npm ci
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose the `dist` folder.
3. Pin Dual AI Studio, then click its icon to open the panel.

See [docs/CLAUDE.md](docs/CLAUDE.md) for all commands, rules and how-tos, and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.
