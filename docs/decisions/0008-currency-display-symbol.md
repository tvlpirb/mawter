# 0008. Currency as a display symbol

- Status: Accepted
- Date: 2026-12-06
- Supersedes: —
- Superseded by: —

## Context

Fill-ups now capture the price of fuel. The app is single-user and does not
trade or convert between currencies; money appears only as fill-up prices and
total cost. A full currency model (codes, rates, per-entry currency) would add
no value here, but a bare number is ambiguous.

## Decision

Prices are stored as plain numbers canonically (price per liter, ADR 0006).
Currency is a display-only preference: a symbol selected in Settings (default
`$`, with `€` and `£` options), persisted in browser storage and shown before
every price. The API never stores or returns a currency code.

## Consequences

- No currency field, conversion, or exchange-rate logic anywhere.
- Prices display consistently; the canonical number is unit- and
  currency-independent.
- Adding a real currency model later would mean storing codes alongside
  amounts; that is out of scope and would supersede this ADR.

## Alternatives considered

- **Fixed symbol only** — rejected: a Settings preference is barely more work
  and matches the existing unit-system preference.
- **Currency code per entry** — rejected: meaningless for a single user.
- **No symbol** — rejected: prices are ambiguous without a unit of money.
