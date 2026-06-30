<div align="center">

<img src="icons/icon128.png" width="96" height="96" alt="Mindful Break logo" />

# Mindful Break — Focus & Pomodoro Timer

**A calm Pomodoro-style focus timer that nudges you to rest your eyes, stretch and breathe.**

[![Tests](https://github.com/shahriar-ahmed-seam/mindful-break/actions/workflows/test.yml/badge.svg)](https://github.com/shahriar-ahmed-seam/mindful-break/actions/workflows/test.yml)
[![Manifest](https://img.shields.io/badge/manifest-v3-blue)](manifest.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-purple)](LICENSE)
[![No tracking](https://img.shields.io/badge/privacy-100%25%20local-success)](PRIVACY.md)

</div>

---

Mindful Break helps you work in healthy, focused intervals. It alternates focus
sessions with short and long breaks, reminds you to look away from the screen,
and keeps gentle track of your progress — all without sending a single byte off
your device.

## ✨ Features

- **Pomodoro engine** — configurable focus, short-break and long-break lengths, with a long break after every *N* focus sessions.
- **Smart break reminders** — desktop notifications with bite-sized wellness tips (20-20-20 eye rule, hydration, stretches, breathing).
- **Pause, resume, skip & snooze** — full control over every session, with a one-tap snooze on break reminders.
- **Live countdown badge** — minutes remaining shown right on the toolbar icon, colour-coded for focus vs. break.
- **Gentle chime** — a soft, synthesized two-note tone (no audio files, no bloat). Volume adjustable, with a test button.
- **Statistics & streaks** — daily sessions, focus time, a 7-day chart, lifetime totals and a consecutive-day streak.
- **Daily goal** — set a target number of focus sessions and watch the progress bar fill.
- **Quiet hours** — mute alerts during a time window (overnight windows supported).
- **Strict mode** — optionally block skipping a focus session once it's running.
- **Auto-start** — automatically begin breaks and/or the next focus session.
- **Light / dark / system themes**, full keyboard support and ARIA labels.
- **Keyboard shortcuts** — start/pause, reset and skip without opening the popup.
- **100% local & private** — no accounts, no servers, no analytics, no tracking.

## 🚀 Install

### From the Chrome Web Store
*(Link will be added once published.)*

### Load unpacked (developer mode)

1. Clone or download this folder.
2. Open `chrome://extensions` in Chrome (or any Chromium browser — Edge, Brave, Opera).
3. Toggle **Developer mode** on (top-right).
4. Click **Load unpacked** and select the `Mindful Break` folder.
5. Pin the icon and click it to start your first focus session.

> Requires Chrome 116+ (uses the MV3 `offscreen` API for audio).

## 🎹 Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt`+`Shift`+`M` | Start / pause / resume |
| `Alt`+`Shift`+`R` | Reset the timer |
| `Space` (in popup) | Toggle the timer |

Customize these at `chrome://extensions/shortcuts`.

## 🧠 How it works

The service worker (`background.js`) owns the single source of truth for the
timer and persists it to `chrome.storage.local`. Phase endings are driven by
`chrome.alarms`, so the timer keeps running accurately even when the popup is
closed or the browser restarts. Audio is played from a tiny offscreen document
because MV3 service workers can't play sound directly.

```
┌─────────────┐   messages    ┌──────────────────┐   alarms    ┌──────────┐
│  popup.js   │ ◀───────────▶ │   background.js  │ ◀────────▶ │  alarms  │
│  options.js │               │  (timer engine)  │            └──────────┘
└─────────────┘               └────────┬─────────┘
       ▲                               │ chrome.storage.local
       │ storage.onChanged             ▼
       └───────────────────────  state / settings / stats
                                       │ message
                                       ▼
                               ┌──────────────────┐
                               │  offscreen.js    │  (Web Audio chime)
                               └──────────────────┘
```

All timer math, validation and statistics live in **`lib/core.js`** as pure,
side-effect-free functions with no Chrome dependencies, which makes them fully
unit-testable in plain Node.

## 📁 Project structure

```
Mindful Break/
├── manifest.json          # MV3 manifest (module service worker, commands, i18n)
├── background.js          # Timer engine: alarms, notifications, badge, audio
├── offscreen.html/.js     # Synthesized chime via the Web Audio API
├── popup.html/.css/.js    # Toolbar popup UI
├── options.html/.css/.js  # Settings + statistics page
├── lib/
│   ├── defaults.js        # Constants & default settings
│   ├── core.js            # Pure, testable logic
│   └── storage.js         # Promise-based chrome.storage wrappers
├── _locales/en/           # i18n messages
├── icons/                 # 16/32/48/128 px icons
├── tools/                 # Icon generator & packaging script
└── tests/                 # Node test-runner unit & integrity tests
```

## 🧪 Testing

The project ships with 40 tests covering timer math, settings validation,
statistics, streaks, quiet-hours logic and manifest integrity.

```bash
npm test          # run once
npm run test:watch
```

No dependencies required — tests use Node's built-in `node:test` runner
(Node 18+).

## 🛠️ Development

```bash
npm run icons     # regenerate icons from tools/make-icons.ps1
npm run zip       # build dist/mindful-break-v<version>.zip for the store
```

## 🔐 Privacy

Mindful Break stores everything locally and talks to no network services. See
[PRIVACY.md](PRIVACY.md).

## 📝 License

[MIT](LICENSE)
