# Changelog

## 0.6.2

- Added an optional automatic-update blueprint for scheduled stable BreakerBoard releases through HACS or Marketplace. Backup before installation defaults to on, and restarting all of Home Assistant is explicitly opt-in. Import from the README; existing directory data and manual update behavior are unchanged.

- Prepare validated automatic update release: README.md
- Include automation blueprint changes in validated patch releases
- Prepare validated automatic update release: .github/workflows/checks.yml
- Exercise automatic updates in real Home Assistant runtime
- Add opt-in automatic updates: .github/workflows/checks.yml
- Add opt-in automatic updates: README.md
- Add opt-in automatic updates: tests/auto_update_blueprint.py
- Add opt-in automatic updates: blueprints/automation/breakerboard_auto_update.yaml

## 0.6.1

- Clear a circuit's verification date when its name or amperage changes in the visual breaker editor, including edits retained across shape changes. The circuit returns to the mapping review queue; unchanged circuits, fixture links and hardware details are preserved.
- Thanks to **Lyle Troxell (@lyle)** for the visual breaker editor ([#17](https://github.com/rynecoop/breakerboard/pull/17)), and to the PR #19 code review for identifying this regression ([finding](https://github.com/rynecoop/breakerboard/pull/19#discussion_r5092224473)).

**Upgrade notice:** Schema 3 is unchanged. This fix does not automatically clear dates already made stale by earlier edits; recheck any circuits edited in the v0.6.0 breaker editor.

- Clear breaker-editor verification on name or amperage changes

## 0.6.0

- Preserve differing recorded amperage ratings, even when circuit names match, and require explicit confirmation before joining those records.
- Prevent a shape change from silently discarding an entered draft circuit.
- Preserve all covered breakers’ hardware notes and part-number history while changing types, even after editing the selected breaker’s metadata.
- Thanks to **Lyle Troxell (@lyle)** for the visual breaker editor, consistent Save/Cancel and Undo workflow, and accessible controls ([#17](https://github.com/rynecoop/breakerboard/pull/17)).

- Edit a breaker on its drawing: pick its type from pictures, type each circuit's name and amps where they are in the panel, and tie handles. Any type can become any other, and the form lists what else will change. This replaces "Convert to quad", "Split into two tandems" and "Combine".
- One way to save: every form has Cancel and Save, and leaving one with changes asks first. Deleting a circuit or panel now saves at once instead of waiting for "Save changes". Undo appears after each save.
- The circuit form no longer moves a circuit or changes its breaker's type. Choose **Edit breaker** there instead.

### Also included since v0.5.0

- One meaning for each word: a **breaker** is the device you can pull out, and a **circuit** is what one handle, or a tied set of handles, controls. "Physical breaker" and "hardware" are now "breaker", and "Save breaker" on the circuit form is now "Save circuit". Saved data and backups did not change.
- A short guide with pictures explains breakers and circuits the first time you open BreakerBoard in a browser. To read it again, choose **More options → Breakers and circuits**.
- Breakers are drawn to scale: every space has the same height, tandem and quad handles are half of one, and a bar joins tied handles.
- The visual editor supports converting from either tandem of a pair and lists affected spaces before saving.
- Split an untied quad back into two tandems without deleting its circuits.
- The button that turns off the realistic look is readable on dark themes.
- Preserve both physical tandem positions when splitting a quad, even if neither half has labeled circuits.
- Thanks to **Lyle Troxell (@lyle)** for contributing the quad conversion and dark-theme fixes ([#15](https://github.com/rynecoop/breakerboard/pull/15)), and the breaker/circuit terminology, illustrated guide, scaled panel, and accessibility improvements ([#16](https://github.com/rynecoop/breakerboard/pull/16)).

**Upgrade notice:** Schema 3 is unchanged. Back up your directory, including photos, and take a Home Assistant backup before updating. BreakerBoard records the directory only; it does not validate electrical compatibility.

## 0.6.0-beta.1

- One meaning for each word: a **breaker** is the device you can pull out, and a **circuit** is what one handle, or a tied set of handles, controls. "Physical breaker" and "hardware" are now "breaker", and "Save breaker" on the circuit form is now "Save circuit". Saved data and backups did not change.
- A short guide with pictures explains breakers and circuits the first time you open BreakerBoard in a browser. To read it again, choose **More options → Breakers and circuits**.
- Breakers are drawn to scale: every space has the same height, tandem and quad handles are half of one, and a bar joins tied handles.
- Convert to quad now names the two spaces it will use, so the lower tandem of a pair can join the one above it. Before, it always joined the space below.
- Split an untied quad back into two tandems without deleting its circuits.
- The button that turns off the realistic look is readable on dark themes.
- Preserve both physical tandem positions when splitting a quad, even if neither half has labeled circuits.
- Thanks to **Lyle Troxell (@lyle)** for contributing the quad conversion and dark-theme fixes ([#15](https://github.com/rynecoop/breakerboard/pull/15)), and the breaker/circuit terminology, illustrated guide, scaled panel, and accessibility improvements ([#16](https://github.com/rynecoop/breakerboard/pull/16)).

**Beta — opt-in testing.** Schema 3 is unchanged. Back up your directory and photos before upgrading. Please report feedback before stable promotion.

## 0.5.0

- Physical breaker records: standard, tandem and quad bodies with optional part numbers, hardware notes, tied handle assignments and a realistic appearance option.
- Persistent Home Assistant area IDs, explicit area selection and automatic rename refresh.
- Lossless schema 1/2 → 3 migration with a durable pre-upgrade rollback copy, consistent backup size validation and preserved circuit/fixture IDs.
- Convert legacy tandem workarounds to quads; explicitly combine tied halves while safeguarding mappings.
- Thanks to **Lyle Troxell (@lyle)** for the original area ID implementation and migration/cache work ([#10](https://github.com/rynecoop/breakerboard/pull/10)) and the physical breaker architecture proposal ([#11](https://github.com/rynecoop/breakerboard/issues/11)).

**Upgrade notice:** This release migrates BreakerBoard directories from schema 1/2 to schema 3. Export the directory including photos and take a Home Assistant backup before upgrading. Downgrading to v0.4.x requires restoring the pre-upgrade backup; older versions cannot read schema 3.

The release gate includes an isolated upgrade rehearsal using the published v0.4.3 and v0.5.0-beta.1 installation ZIPs, testing data preservation, restart, and rollback on supported Home Assistant runtimes.

## 0.5.0-beta.1

- Physical breaker records: standard, tandem and quad bodies with optional part numbers, hardware notes, tied handle assignments and a realistic appearance option.
- Persistent Home Assistant area IDs, explicit area selection and automatic rename refresh.
- Lossless schema 1/2 → 3 migration with a durable pre-upgrade rollback copy, consistent backup size validation and preserved circuit/fixture IDs.
- Convert legacy tandem workarounds to quads; explicitly combine tied halves while safeguarding mappings.
- Thanks to **Lyle Troxell (@lyle)** for the original area ID implementation and migration/cache work ([#10](https://github.com/rynecoop/breakerboard/pull/10)) and the physical breaker architecture proposal ([#11](https://github.com/rynecoop/breakerboard/issues/11)).

**Beta — opt-in testing only.** The latest stable release remains v0.4.3. Before upgrading, export your BreakerBoard directory and photos and take a Home Assistant backup. Schema 3 migration creates a pre-upgrade rollback copy; older v0.4.x releases cannot read schema 3 data. Downgrade by restoring the pre-upgrade backup. Please report upgrade, room-linking, breaker layout, verification, print or backup issues at https://github.com/rynecoop/breakerboard/issues. Stable promotion requires real-installation validation and maintainer approval.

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
