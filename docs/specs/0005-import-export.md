# 0005. Import and export

- Status: In progress
- Date: 2026-12-07
- Related ADRs: [0005 — UUID identifiers](../decisions/0005-uuid-identifiers.md),
  [0011 — Local-first offline sync](../decisions/0011-local-first-offline-sync.md)

## Problem

There is no way to back up data or move it in or out. Users need a Fuelio-
compatible CSV export (full and per-vehicle) and the ability to import that
same format back, so data can be exchanged with Fuelio. This CSV path is a
compatibility format only; full OdoJournal transfer uses the archive described in
[spec 0034](0034-odojournal-archive-import-export.md).

## Goals

- Export **everything** as one CSV containing every vehicle and its fill-ups.
- Export **one vehicle** as a CSV, from that vehicle's screen.
- Export in the Fuelio backup format shown below, readable by Fuelio.
- Import that format with a **preview**, then apply; matching records are
  overwritten by the file and new records are added.

## Non-goals

- Other formats (JSON, Excel), zips, or multi-file export.
- Real-time sync or incremental backup.
- Importing imperial Fuelio files (miles/gallons) — v1 is metric only.

## Format

UTF-8 CSV, every field double-quoted, one vehicle per `## Vehicle` + `## Log`
block. A full export repeats the pair of blocks per vehicle.

### `## Vehicle` block

Header: `Name,Description,DistUnit,FuelUnit,ConsumptionUnit,ImportCSVDateFormat,VIN,Insurance,Plate,Make,Model,Year,TankCount,Tank1Type,Tank2Type,Active,Tank1Capacity,Tank2Capacity,FuelUnitTank2,FuelConsumptionTank2,guid,lastupdated`

| Column | Export | Import |
| --- | --- | --- |
| Name / Make / Model / Year / Plate | our fields | our fields |
| Description | `notes` | → `notes` |
| Active | `1`, or `0` if archived | `1` → active, `0` → archived |
| guid | vehicle id | vehicle id (must be UUID) |
| lastupdated | `updated_at` in ms | ignored |
| DistUnit / FuelUnit / ConsumptionUnit | `0` (km / litres / l/100km) | must be `0`; otherwise reject |
| VIN, Insurance, Tank* | `""` / fixed defaults | ignored |

### `## Log` block

Header: `Data,Odo (km),Fuel (litres),Full,Price (optional),l/100km (optional),latitude (optional),longitude (optional),City (optional),Notes (optional),Missed,TankNumber,FuelType,VolumePrice,StationID (optional),ExcludeDistance,UniqueId,TankCalc,Weather,guid,lastupdated`

| Column | Export | Import |
| --- | --- | --- |
| Data | `filled_at` as `yyyy-MM-dd HH:mm` | → `filled_at` |
| Odo (km) | `odometer_km` | → `odometer_km` |
| Fuel (litres) | `volume_l` | → `volume_l` |
| Full | `1` full, `0` partial | `0` → `is_partial` |
| Price (optional) | `volume_l × price_per_liter` | used only when VolumePrice is empty |
| VolumePrice | `price_per_liter` | → `price_per_liter` |
| City / Notes | `station` / `notes` | → `station` / `notes` |
| guid | fill-up id | fill-up id (must be UUID) |
| l/100km, latitude, longitude, Missed, Tank*, StationID, ExcludeDistance, UniqueId, TankCalc, Weather | blanks / defaults | ignored |

## Acceptance criteria

- [x] Full export writes one CSV with every vehicle and its fill-ups.
- [x] Per-vehicle export writes that vehicle's CSV from its detail screen.
- [x] Exported CSV re-imports and reproduces the same data (round trip).
- [x] Import parses the file and shows a preview of adds and overwrites.
- [x] Confirming import overwrites matching records (by guid) and adds new ones.
- [x] Import is metric-only and rejects imperial files with a clear message.
- [x] Export is accurate even when the cache is stale (fresh fetch at export).

## API contract delta

None — import reuses the existing create/update endpoints, whose create
already accepts a client-supplied UUID (guid).

## Data and migration notes

None.

## Verification

- Unit tests for CSV serialization and parsing, including a round-trip test.
- Component tests for the preview flow.
- Manual: import a real Fuelio CSV into an empty app and into a populated app.

## Decisions

- Full export is a single CSV with repeated per-vehicle blocks.
- Import overwrites matching records (by guid) and adds new ones; it never
  deletes records that are absent from the file.
- Import shows a preview and applies only after confirmation.
- Entry points: import + full export in Settings; per-vehicle export on the
  vehicle detail screen.
