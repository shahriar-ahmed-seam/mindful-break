# Changelog

All notable changes to Mindful Break are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/) and the project adheres to
[Semantic Versioning](https://semver.org/).

## [2.0.1] - 2026-06-30

### Fixed
- Tab panels on the options page now hide correctly when switching tabs, and the
  break-tip bar no longer appears as an empty strip during focus/idle. Both were
  caused by component `display` rules overriding the HTML `hidden` attribute; a
  global `[hidden]` reset now takes precedence.

### Added
- Continuous integration: tests run automatically on every push via GitHub Actions.

## [2.0.0] - 2026-06-30

A complete rebuild into a production-ready, store-deployable extension.

### Added
- Full Pomodoro engine with focus, short-break and long-break phases and a long
  break after every *N* focus sessions.
- Pause, resume, skip and snooze controls.
- Live countdown badge on the toolbar icon (colour-coded per phase).
- Statistics: daily sessions, focus time, 7-day chart, lifetime totals and a
  consecutive-day streak.
- Daily focus goal with progress bar.
- Settings/options page with auto-saving controls.
- Smart break reminders with rotating wellness tips (eye rest, hydration,
  stretches, breathing).
- Gentle synthesized chime via an offscreen document (volume control + test).
- Quiet hours (including overnight windows).
- Strict mode and auto-start options.
- Light / dark / system themes.
- Keyboard shortcuts (`Alt+Shift+M`, `Alt+Shift+R`) and in-popup `Space` toggle.
- Internationalization scaffolding (`_locales/en`).
- 40 unit and integrity tests using the Node test runner.
- Icon set (16/32/48/128) generated from a reproducible script.
- Packaging script for building a Chrome Web Store zip.

### Changed
- Migrated to a module service worker with a pure, testable core library.
- Timer state now persists across browser restarts and reconciles missed alarms.

### Fixed
- Corrected the broken notification icon path that prevented reminders from
  showing.
- Normalized the manifest version to valid SemVer.

## [1.0] - Initial prototype
- Basic single-timer break reminder.
