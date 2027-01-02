# BreakerBoard

![BreakerBoard logo](docs/images/brand.svg)

**Know what every circuit powers.**

A free, open-source electrical panel directory for Home Assistant. Build a visual panel, tap a circuit to document its lights and outlets, find circuits by room, and print a sheet for the panel door. No subscription, separate account, cloud service, tracking, monitoring hardware, or runtime JavaScript dependencies.

**Status: early release, available in the Home Assistant Marketplace (HACS catalog).** Automated data, browser, Home Assistant runtime, hassfest and HACS checks run on every change. Real-world reports from household installations are welcome; please [open an issue](https://github.com/rynecoop/breakerboard/issues) if something does not work. See [the lab checklist](docs/LAB.md) for the validation record. This project is independent of the commercial Breaker Box app and does not use its code, artwork or branding.

![BreakerBoard visual panel](docs/images/panel.png)

## Included

- Quick labeling of empty standard breaker spaces, guided first-panel setup, and saves checked against changes from other devices.
- Optional energy directory, and undo after each save.
- Visual US-style panels with odd spaces on the left and even spaces on the right.
- Multiple named panels, locations, main ratings and custom even space counts (2–120).
- One-, two- and three-pole circuits; multi-pole breakers occupy adjacent rows on the same side.
- Standard, tandem and quad breakers with optional part numbers and notes. Each handle, or tied set of handles, has its own circuit.
- Breakers drawn to scale with tied handles joined, in your theme's colors or an optional realistic steel-panel look. Tap a label for its circuit or the handles for their breaker.
- Stable Home Assistant area links that keep fixtures connected when an area is renamed.
- Individual fixtures with a room, type, location/name and notes. One room can span multiple circuits.
- Optional Home Assistant device and entity links for each fixture, with native entity details.
- Private fixture photos, uploaded locally, resized and normalized to JPEG without EXIF metadata.
- Optional whole-circuit power and energy sensor links, with live readings and native sensor history/details.
- Batch-add numbered fixtures, continue room numbering across circuits, duplicate fixtures and reuse room names.
- Guided mapping queue with progress, explicit verification and a "Save and check next" workflow.
- Search by circuit name/number, room, fixture, type or notes.
- Room and fixture directory across panels.
- Explicit mapping verification dates; imported and newly entered circuits start unverified.
- Phone and tablet editing with no YAML for daily use.
- Shared storage inside Home Assistant; connected viewers receive save notifications.
- Administrator editing enforced on the backend. Other authenticated household users can view.
- Full JSON backup/import, and inclusion in standard full Home Assistant backups.
- Panel-door, full-reference and large-print templates. Customize width in inches or millimeters, font size, paper size, orientation, detail and cut guides. Print / Save as PDF through the browser; long directories can span pages. Print preferences are remembered on the current browser.
- MIT license. All shipped features are free.

BreakerBoard records assignments and can display readings supplied by existing Home Assistant sensors. It does not detect wiring, validate electrical compatibility, calculate service capacity or operate breakers. The visual breaker handles do not indicate live state. Ratings are labels entered by the user. Never rely on BreakerBoard to establish that a circuit is de-energized.

## Install

### Marketplace (recommended)

BreakerBoard is in the community catalog used by the Home Assistant Marketplace
(Home Assistant 2026.11 and later) and by HACS on older versions.

1. In Home Assistant, go to **Settings → Marketplace** and search for **BreakerBoard**.
   If you have not used the Marketplace before, accept its community-content notice first.
2. Open it and choose **Install**. Integrations open their setup straight away; if
   Home Assistant asks for a restart, restart first.
3. If setup did not start, go to **Settings → Devices & services → Add integration → BreakerBoard**.
4. Open **BreakerBoard** in the sidebar. Create a panel and add its circuits.

On Home Assistant before 2026.11, open **HACS** instead, search for **BreakerBoard**,
choose **Download** and restart, then continue at step 3.
[Open in HACS / Marketplace](https://my.home-assistant.io/redirect/hacs_repository/?owner=rynecoop&repository=breakerboard&category=integration).

New versions arrive as updates in the Marketplace (or HACS).

The integration supplies its own sidebar page. It does not overwrite existing dashboards or require a separate frontend download.

### Optional automatic software updates

Use the free automation blueprint if you install BreakerBoard through HACS or
Home Assistant Marketplace. Installing the integration does **not** enable auto-updates.

[![Import the BreakerBoard automatic update blueprint](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Frynecoop%2Fbreakerboard%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fbreakerboard_auto_update.yaml)

1. Configure automatic backups in **Settings → System → Backups** (include the Home Assistant configuration, and keep a recoverable copy). Make a portable BreakerBoard backup before opting in.
2. Import the blueprint above, then create an automation from it.
3. Select the **BreakerBoard** update entity (not Home Assistant Core or another integration).
4. Choose the daily maintenance time (default 03:30 local time). Backup before install defaults to on.
5. Leave automatic restart off for manual restart, or explicitly enable it for unattended updates. Save the automation.

The automation installs only an available, numbered stable release from this
repository (not beta/RC builds or branch commits), using the update entity and
the exact offered tag. Keep pre-release updates disabled in HACS/Marketplace;
a beta offered as the latest candidate is skipped, not replaced with another
version. Updates may take time to appear in HACS/Marketplace. It never
updates Home Assistant Core or other repositories. If the backup or install
action fails, the sequence stops; check the automation trace and retry after
resolving the problem. No restart is performed unless the selected entity
reports the expected installed version. The installed integration may still
need a Home Assistant restart before the new code is active.

Automatic restarts briefly interrupt the entire Home Assistant instance;
if you use both project blueprints or other update/backup automations, keep
their maintenance times far enough apart to avoid overlapping work. Leave
auto-updates disabled if you prefer to review every release note or have
critical automations that must not be interrupted. Disable the automation at
any time under **Settings → Automations & scenes**. Manual installs are not
supported by this blueprint. Imported blueprints are local copies; re-import
from the same link to receive changes to the blueprint itself.

### Manual installation

1. Take a full Home Assistant backup.
2. Copy `custom_components/breakerboard` into `/config/custom_components/breakerboard`.
3. Restart Home Assistant and follow steps 3–4 above.

The install ZIP uses that same `custom_components/breakerboard/` layout; extract into `/config`, not into the integration directory itself.

### Optional dashboard card

Register this JavaScript module under dashboard resources:

```text
/breakerboard_static/breakerboard.js?v=0.6.2
```

Then add a manual card:

```yaml
type: custom:breakerboard-card
# Optional: select a panel initially. Get its ID from an exported backup.
# panel_id: your-panel-id
# Optional: hide editing on this card.
# read_only: true
```

`read_only` is a display preference. Home Assistant administrator permissions remain the actual edit boundary. All signed-in users who can access this integration can read the directory.

## Everyday workflow

1. Create a panel with its actual number of numbered spaces. A new panel opens **Quick label** so you can name several empty spaces at once.
2. Tap an empty space and choose the breaker's type. Enter what each handle powers and its amps on the drawing, then choose **Add breaker**.
3. Tap a circuit's label to add individual fixtures: for example, **Kitchen → Outlet beside refrigerator → outlet**.
4. Enter a verification date only after checking the assignment.
5. Choose **Save circuit**. Nothing changes until you save; **Cancel** asks before it discards your edits. **Undo** appears after each save.
6. Use **Find a circuit** or **Rooms** when you need to locate a circuit.

For faster setup, open **Check labels → Review next circuit**. In the circuit editor, expand **Add numbered fixtures in a batch** to create a set such as Outlet #1–#6. Numbering continues across circuits in the same room; explicit duplicate numbers are rejected. Room fields suggest previously used room names and Home Assistant areas. A fixture can match a unique Home Assistant area by room name, select an area explicitly, or remain free text. Linked fixtures use the persistent area ID, display the current area name, and retain the last known room name if the area is unavailable. **Duplicate fixture** preserves its type, notes and area ID while assigning a fresh name and ID.

Changing a circuit assignment or adding, removing or editing mapped fixtures clears its previous verification date. After checking the mapping, choose **I checked this today**. **Save and check next** saves the change and moves to another pending circuit.

Every save is checked against the directory's current revision. If saving fails, your edits stay visible with a **Save changes** button to retry. If another device saved first, BreakerBoard refuses to overwrite that newer revision; back up your work before reloading. **More options → Undo last saved change** reverts the most recent save made in the current session. **Restore directory** replaces the whole directory after confirmation. **Back up directory** exports the current directory.

## Breakers and circuits

BreakerBoard uses these words the same way everywhere:

| Word | What it means |
| --- | --- |
| **Space** | A numbered position in the panel. |
| **Breaker** | The device you can pull out of the panel. It fills one, two or three spaces. |
| **Handle** | A switch on a breaker. |
| **Circuit** | What one handle controls, or a set of handles that are tied together. |

So one breaker can hold several circuits:

![A double-pole breaker with one circuit, a tandem with two and a quad with three](docs/images/breakers-and-circuits.png)

Version 0.5.0 called the breaker a "physical breaker" or "hardware", and
sometimes called a circuit a "breaker". Only the words and the drawing changed;
saved directories and backups are the same. The app explains this once in each
browser. To read it again, choose **More options → Breakers and circuits**.

In the panel view:

- Tap a **label** to edit its circuit: name, amps, rooms, fixtures, monitors and
  verification.
- Tap the **handles** to edit their breaker: type, spaces, tied handles, part
  number and notes, and the name and amps of each circuit.

The panel is drawn to scale. Every space has the same height, a tandem or quad
handle is half of one, and a bar joins tied handles. A row grows only when its
text needs more room. The drawing does not show whether a breaker is on or off.

There are three breaker types:

- **Standard:** single-, double- or triple-pole, with one circuit.
- **Tandem** (also called a duplex or twin): one space, two independent handles (A and B).
- **Quad:** two spaces on the same side, four handles. A circuit can use one
  handle or a tied pair: the two inner handles or the two outer ones.

Tap an empty space or **+ Add breaker** to record one. The form shows the breaker
as it looks in the panel: type each circuit's name on its label and its amps on
its handle, and leave unused handles blank.

![Editing a quad breaker: its type, the name and amps of each circuit, and which handles are tied](docs/images/breaker-editor.png)

You can change a breaker's type at any time. **When you save** lists what else
will change:

- A bigger type takes over the breakers it covers. Two tandems become a quad, and
  two single-pole breakers become one double-pole.
- A smaller type leaves the other space as its own tandem, or empty.
- Tying two handles joins their circuits. The joined circuit keeps both sets of
  fixtures and notes, and the other circuit's name and amps go in its notes.
  Circuits with different power or energy sensors can't be joined until you
  remove one. Different recorded amperage ratings require explicit confirmation; both original ratings are kept in notes.
- If a draft circuit would fall outside the new shape, clear its label and amps or select a shape that includes it. The existing draft is not silently discarded.
- Editing the selected breaker’s part number and notes before a conversion does not overwrite the other covered breakers’ hardware details.

Only spaces that can work are offered. Trying another type and going back loses
nothing, because nothing changes until you save.

A tied circuit appears once with both positions (for example 6B/8A). Search also
finds the part number and notes of the breaker a circuit is on. Circuits that
move or join another one need checking again, so their verification dates are
cleared. The **Realistic look** toggle is a preference of the current browser;
the default follows Home Assistant colors.
This is a directory, not an electrical compatibility or safety validator.

## Devices, photos and optional energy monitoring

| Record | Optional connection | What it means |
| --- | --- | --- |
| Fixture | Home Assistant device | This physical light, outlet or equipment belongs on the recorded circuit. |
| Fixture | Home Assistant entity | Open the native details for its light, switch, plug or sensor. |
| Fixture | Photo | A visual reference for the specific fixture or location. |
| Circuit | Power sensor | The existing sensor measuring the whole circuit, displayed in its own units. |
| Circuit | Energy sensor | The existing whole-circuit energy counter, displayed as reported. |

Open a circuit, expand a fixture's **Home Assistant link**, and select a device,
an entity, or both. Choosing a device immediately lists its entities. Browse or
search by friendly name or entity ID, then tap a result to link it. The list works
inside the Home Assistant mobile app without relying on keyboard suggestions. A
known entity can fill in its owning device. Device-only
assignments are supported. Entity and device IDs are retained if the underlying
item is later unavailable; no reading is fabricated. Search also matches linked
entity IDs and available device/entity names. **Duplicate fixture** intentionally
clears its device, entity and photo links so a new outlet does not inherit the
original's physical mapping.

Device, entity and area IDs belong to their Home Assistant installation. After importing
into a different setup, review links and reselect any that do not represent the intended item or room there. An unavailable area ID keeps the last known room name.

Use **Add photo** or **Replace photo** in the fixture editor. Photos are reduced
locally before upload and re-encoded by Home Assistant as still JPEGs. Embedded
EXIF metadata, including location metadata, is removed. The normalized asset is
at most 1280 pixels on its longest edge and 512 KiB. Photos are served through
authenticated WebSocket commands, not `/local` or a public static URL.
Administrators can upload; household viewers can retrieve photos linked to the
saved directory. Applying and saving the circuit attaches the uploaded photo.
Removing a photo detaches it; normalized asset files are retained locally so
other references and editing sessions are not broken.

Expand **Energy monitoring** to optionally attach power and energy sensors from
an existing Home Assistant integration. Each selected sensor must cover the
entire circuit. Link a smart plug's appliance reading to its fixture instead.
BreakerBoard never adds those readings together or rewrites Energy dashboard
preferences. The energy reading is the sensor's counter, not an inferred daily
total. Native sensor details provide history according to the instance's recorder
configuration. Browse or search for compatible power and energy sensors by name
or entity ID. Sensor suggestions use device class/units; missing or unavailable
sensors display **Not available**, and mismatched readings display **Check sensor
units**. No monitoring hardware is needed to use the directory, device mapping
or photos.

**Print sheet** opens a separate print view. Choose a template or customize the width, units, font, paper and orientation, then choose **Open print sheet**. Use **Print / Save as PDF** there. Use 100% scale; check the print preview before cutting. Oversized widths are rejected rather than silently scaled down. The cut guide is optional. Printing preferences are kept on this browser only; the circuit directory remains shared in Home Assistant. The sheet prints the selected panel and includes every circuit even when the screen search is filtered. Enable popups for Home Assistant if the print sheet is blocked.

## Try the demo

No Home Assistant instance or npm packages are needed for the demo:

```bash
python3 -m http.server 8099 --bind 127.0.0.1
```

Open `http://127.0.0.1:8099/demo/`. The demo runs the same frontend against generic sample data and browser-local storage. It never connects to your Home Assistant instance. Add `?readonly` to preview household viewing permissions. Reset example clears demo changes only.

## Backup and removal

Use **More options → Back up directory** for a portable JSON copy. Integration storage lives in Home Assistant's `.storage/breakerboard.directory`; photo assets live in `.storage/breakerboard_photos/`. Both are inside the Home Assistant configuration directory and included in full configuration backups. Do not edit stored data while Home Assistant is running. Removing the integration hides the sidebar and disables its API; it preserves stored directories and photos for re-adding. Avoid committing personal exports to GitHub.

When photos are referenced, the portable export is a `breakerboard-backup`
bundle containing the directory plus exactly its referenced JPEG assets.
Restoring the bundle verifies each image's content hash before saving the
directory. Text-only exports retain the original directory format. Portable
bundles are limited to 64 MiB; use a full Home Assistant backup for larger photo
collections. Legacy 0.1/0.2 directories still load and import. New link fields and
photo bundles need version 0.3 or later; restore a pre-upgrade backup before
downgrading to an older version.

Schema version 3 stores breaker records with circuits assigned to handles.
Version 1 and 2 directories and photo bundles load/import directly: existing
standard circuits become standard bodies, existing tandem pairs become one
tandem body, and circuit IDs, fixture IDs, photos, notes, monitors, verification
dates and existing area IDs are preserved. No quad ties are inferred. During
version 1 migration a room links only to one uniquely matching area name; text
and ambiguous rooms are preserved. Version 2 area IDs are never re-matched.
The schema 3 directory limit is 4 MB (compact UTF-8 JSON, matching browser and
server), so older near-limit directories have room for the added hardware records.

**Before upgrading:** create a full Home Assistant backup and a portable
BreakerBoard export. On the first storage upgrade, the integration saves a
rollback copy to `.storage/breakerboard.directory.pre_v3` before persisting the
new schema, so links survive a restart even before the first edit. The original
rollback copy is not overwritten. Older BreakerBoard versions cannot read schema
3; to downgrade, restore the pre-upgrade Home Assistant backup and matching
integration version. The rollback copy contains the original directory data,
not the older integration code or separate photo assets.

To upgrade an exported file outside Home Assistant, pass a copy of
`.storage/core.area_registry` or a JSON object such as `{"lanai":"Lanai"}`:

```bash
python3 scripts/migrate_room_areas.py /path/backup.json /path/areas.json /path/new-backup.json
```

Older directories using a `source_circuits.json` array can be converted locally:

```bash
python3 scripts/convert_legacy_directory.py /path/source_circuits.json /path/new-backup.json
```

Descriptions remain circuit labels. The converter deliberately does not guess fixture assignments or mark mappings verified.

## Development

Requires Python 3.12+, Pillow for photo tests, and Node.js 20+ for frontend tests. Home Assistant runtime tests use its required Python version in an isolated environment.

```bash
python3 -m pip install Pillow
python3 -m unittest discover -s tests -p 'test_*.py'
npm test
python3 -m compileall -q custom_components
python3 scripts/package_release.py
```

Browser tests additionally require Playwright and Chromium. With the demo server running:

```bash
python3 -m pip install playwright Pillow
python3 -m playwright install chromium
python3 tests/browser_smoke.py
```

### Releasing

Stable patch releases are automatic outside an active beta series. When a change to `custom_components/` or `blueprints/automation/` reaches `main` and
the Checks workflow passes, **Auto release** bumps the patch version in every
file, adds a CHANGELOG entry from the commit messages, tags `vX.Y.Z` and
publishes a GitHub release with the install ZIP. The Marketplace (or HACS) then offers the update.
Changes only to docs, tests or CI do not release. Put `[skip release]` in a
commit message to hold that change back; it ships with the next release. For a minor or major version, open
**Actions → Auto release → Run workflow** and choose the bump.

For an opt-in beta, prepare an explicit prerelease version (e.g.
`python scripts/bump_version.py 0.5.0-beta.1`) on a feature branch and merge
with `[publish beta] [skip release]` in the merge commit. After Checks pass on
that exact version, the workflow publishes a GitHub prerelease with its ZIP
without replacing the latest stable release. During a beta series automatic
and manual ordinary bumps are held. Stable promotion requires a separate
tested version-preparation commit and explicit maintainer approval; see
[the v0.5.0 release checklist](docs/RELEASE_0_5_0.md).

See [LAB.md](docs/LAB.md), [ROADMAP.md](docs/ROADMAP.md), [CONTRIBUTING.md](CONTRIBUTING.md), [privacy and storage](docs/PRIVACY.md) and [security reporting](SECURITY.md). Please use generic examples in issues and screenshots.


## Contributors

Special thanks to [Lyle Troxell (@lyle)](https://github.com/lyle) for the
[persistent room/area ID implementation (PR #10)](https://github.com/rynecoop/breakerboard/pull/10),
the accompanying migration and cache work, and the
[physical breaker architecture proposal (issue #11)](https://github.com/rynecoop/breakerboard/issues/11).
His original PR commits are retained in project history.
