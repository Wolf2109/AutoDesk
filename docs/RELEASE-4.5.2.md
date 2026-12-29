# MotorCoreOS 4.5.2 — provera izdanja

- Node smoke: 30/30.
- JavaScript syntax: prošla.
- Chromium: unified-glass test, 1440 i 390 px, prošao.
- Windows/Android instalacioni paketi i produkcijski podaci nisu testirani.

## Smoke output

```text

> autodesk-android@4.5.2 test
> node scripts/smoke-tests.cjs


## appointment-conversion-smoke.cjs
Appointment conversion: immediate local removal, retry, persistent deletion, unrelated appointment preserved OK

## catalog-smoke.cjs
Manual catalog sync OK: local first, cached reads, explicit remote sync, offline retention

## client-mode-smoke.cjs
Client mode: navigation, table, chart, normal mode restoration OK

## contextual-workshop-smoke.cjs
Contextual intake: optional, separated from original API payload

## credit-purchases-smoke.cjs
Credit purchases: CRUD, validation, offline restart and merge OK

## desktop-smoke.cjs
TAP version 13
# Subtest: desktop server serves app and all three databases
ok 1 - desktop server serves app and all three databases
  ---
  duration_ms: 144.764305
  type: 'test'
  ...
1..1
# tests 1
# suites 0
# pass 1
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 307.161267

## desktop-updater-config-smoke.cjs
Desktop GitHub update provider and release metadata configuration OK

## dtc-smoke.cjs
DTC smoke OK

## ecu-brand-logos-smoke.cjs
ECU logos OK: 30 of 31 makers, fallback MELCO

## ecu-label-smoke.cjs
ECU label smoke OK

## hex-formats-smoke.cjs
HEX codec tests passed

## license-dashboard-smoke.cjs
License dashboard visibility OK
Permanent license card OK

## map-finder-smoke.cjs
Map Finder structural fixtures OK

## offline-smoke.cjs
Offline smoke OK: restart, merge, conflict retention

## offline-tabs-smoke.cjs
Cross-tab offline smoke OK: concurrent local writes preserved, one synchronized state

## payment-auto-smoke.cjs
Automatic payments OK

## pdf-content-options-smoke.cjs
PDF content options OK

## pdf-currency-smoke.cjs
PDF currency conversion OK

## performance-pdf-smoke.cjs
Performance PDF preview OK

## photo-token-smoke.cjs
TAP version 13
# Subtest: photo token persists across reload and logout, scoped to repository, replaceable and removable
ok 1 - photo token persists across reload and logout, scoped to repository, replaceable and removable
  ---
  duration_ms: 7.854882
  type: 'test'
  ...
1..1
# tests 1
# suites 0
# pass 1
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 24.056452

## polish-smoke.cjs
Polish: notification date/status filters, offline flag, assets and fullscreen removal OK

## power-units-smoke.cjs
Power units (HP/kW) OK

## print-photos-smoke.cjs
PDF photos: default, explicit inclusion, exclusion OK

## records-smoke.cjs
Records smoke OK: migration, delta after restart, 2 writes, deletion, conflict
500 records: unchanged restart 1 read; edit 1 read/2 writes; remote delta 3 reads

## release-consistency-smoke.cjs
Release consistency OK: v4.5.2, 103 predkeširanih fajlova, 57 referenci

## vehicle-catalog-smoke.cjs
Vehicle catalog OK: all rows retained, brand images, years, module grouping

## vehicle-insertion-order-smoke.cjs
Workshop and personal vehicle insertion ordering OK

## vehicle-picker-smoke.cjs
Vehicle identity, normalized lookup, desktop input focus and mobile list behavior OK

## workshop-smoke.cjs
Workshop: private repository, token reuse, UTF-8, optimistic conflict, client mode, amounts, calendar, deduplication OK

## yearly-orders-smoke.cjs
Yearly orders and draft/read-only smoke OK
30/30 passed

```
