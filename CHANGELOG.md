# Changelog

All notable changes to driveIQ are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). The repository-root
`VERSION` file is the source of truth; `scripts/version.py` synchronises it.

## [Unreleased]

### Changed

- Replaced the hand-built exterior with the licensed CC-BY-4.0 LC200 200 Series glTF model, optimised for offline delivery; skeleton mode now reveals the app's mechanical components through the model's shell.

## [0.1.0] - 2026-12-09

### Added

- Installable React PWA shell with responsive tabs and desktop rail.
- Clerk authentication, per-user data isolation, and owner/editor/viewer vehicle sharing.
- Vehicles, fill-up logging with economy, statistics, Activity, and CSV import/export.
- Offline-first query caching, queued writes, and manual sync.
- Maintenance records, itemised services, derived reminders, templates, search, and per-service history.
- Interactive 3D LC200 service map with a flat fallback.
- Native back/swipe compatibility and swipe actions on log rows.
- Semantic versioning with a shared version across the PWA, API, contract, and Settings.
