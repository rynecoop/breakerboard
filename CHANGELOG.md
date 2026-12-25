# Changelog

## 0.4.3

- Find Home Assistant entities by name and tap to link them

## 0.4.2

- Add an integration category and document the Marketplace (#8)
- Update docs now that BreakerBoard is in the HACS default catalog (#7)
- Remove opt-in release workflow in favour of automatic releases (#6)
- Add explicit validated release automation with install ZIP
- Fix auto-release skip marker and first-release detection (#5)
- Release automatically when integration changes pass CI on main (#4)
- Run the release workflow once per release (#3)

## 0.4.1 — HACS packaging

- First release that includes the integration's brand icons, so Home Assistant
  and HACS show the BreakerBoard logo.
- Publishing a GitHub release now builds and attaches the install ZIP
  automatically.

## 0.4.0 — quicker setup, automatic saving and undo

- Save panel and breaker edits automatically, still refusing to overwrite a
  newer revision saved from another device. Failed saves keep edits for retry.
- Undo the most recent saved change during the current session.
- Add Quick label for naming several empty standard spaces at once, and guide
  new panels straight into it.
- Suggest Home Assistant areas as room names.
- Add an optional Energy view listing breakers with linked power/energy sensors.
- Simplify the main directory: maintenance actions live under More options,
  breaker cards are more compact and optional notes are collapsed.
- Fix a collision with Home Assistant's custom panel properties.
- Ship brand icons inside the integration for Home Assistant and HACS.
- Refresh frontend cache keys so browsers load the new version after upgrading.

## 0.3.0 — device mapping, photos and optional circuit monitoring

- Link fixtures to Home Assistant devices and entities; open native details and
  search by available device/entity names.
- Attach, replace and detach private fixture photos. Normalize images to JPEG,
  remove EXIF metadata and keep image files out of public web directories.
- Export/restore portable photo bundles with content-hash verification.
- Add optional whole-circuit power and energy sensors with live readings and
  native history/details. Fixture readings are not added to circuit readings.
- Keep legacy directories valid and retain unavailable entity/device links.
- Prevent duplicated fixtures from inheriting the original's device/photo links.
- Cover photo permissions, corruption, restore, legacy loading and device/sensor
  workflows in unit, browser and Home Assistant runtime tests.

## 0.2.0 — faster mapping and better printed labels

- Add Map the house with a verification progress bar, an unchecked-circuit queue
  and Apply & next unchecked navigation.
- Batch-add numbered fixtures, continue numbering across circuits in the same
  room, suggest existing room names and duplicate individual fixtures.
- Clear previous verification dates when mapped assignments change; add an
  explicit I checked this today action using the local calendar date.
- Add panel-door, full-reference and large-print templates, inches/mm sizing,
  Letter/A4/Legal paper, orientation and optional cut guides.
- Remember print preferences per panel on the current browser and reject widths
  that exceed the selected paper's printable area.
- Support record creation on local HTTP URLs where randomUUID is unavailable.
- Improve select labels for accessibility and test automation.
- Put fresh-install Home Assistant CI tests in dedicated virtual environments.

The directory storage format is unchanged; existing 0.1.0 exports remain valid.

## 0.1.0 — initial alpha

- Add visual panel, circuit and fixture directories.
- Support full-space, multi-pole and tandem breakers with placement validation.
- Add cross-panel rooms and search, verification dates and notes.
- Add shared local Home Assistant storage, admin editing and save-conflict checks.
- Add JSON import/export and adjustable browser print/PDF sheets.
- Include sidebar registration, optional dashboard card, generic demo and tests.
- Prepare HACS custom repository metadata and release packaging.

This is an alpha. Real household installation and physical printing validation
remain release gates; see docs/LAB.md.
