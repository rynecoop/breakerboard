# BreakerBoard

![BreakerBoard logo](docs/images/brand.svg)

**Know what every breaker powers.**

A free, open-source electrical panel directory for Home Assistant. Build a visual panel, tap a breaker to document its lights and outlets, find circuits by room, and print a sheet for the panel door. No subscription, separate account, cloud service, tracking, monitoring hardware, or runtime JavaScript dependencies.

**Status: early release, available in the Home Assistant Marketplace (HACS catalog).** Automated data, browser, Home Assistant runtime, hassfest and HACS checks run on every change. Real-world reports from household installations are welcome; please [open an issue](https://github.com/rynecoop/breakerboard/issues) if something does not work. See [the lab checklist](docs/LAB.md) for the validation record. This project is independent of the commercial Breaker Box app and does not use its code, artwork or branding.

![BreakerBoard visual panel](docs/images/panel.png)

## Included

- Quick labeling of empty standard breaker spaces, guided first-panel setup and automatic saving with revision checks.
- Optional energy directory and undo of the previous saved change during the current session.
- Visual US-style panels with odd spaces on the left and even spaces on the right.
- Multiple named panels, locations, main ratings and custom even space counts (2–120).
- One-, two- and three-pole circuits; multi-pole breakers occupy adjacent rows on the same side.
- Tandem A/B circuits with independent labels, ratings, fixtures and verification dates.
- Individual fixtures with a room, type, location/name and notes. One room can span multiple breakers.
- Optional Home Assistant device and entity links for each fixture, with native entity details.
- Private fixture photos, uploaded locally, resized and normalized to JPEG without EXIF metadata.
- Optional whole-circuit power and energy sensor links, with live readings and native sensor history/details.
- Batch-add numbered fixtures, continue room numbering across circuits, duplicate fixtures and reuse room names.
- Guided mapping queue with progress, explicit verification and an Apply & next workflow.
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

### Manual installation

1. Take a full Home Assistant backup.
2. Copy `custom_components/breakerboard` into `/config/custom_components/breakerboard`.
3. Restart Home Assistant and follow steps 3–4 above.

The install ZIP uses that same `custom_components/breakerboard/` layout; extract into `/config`, not into the integration directory itself.

### Optional dashboard card

Register this JavaScript module under dashboard resources:

```text
/breakerboard_static/breakerboard.js?v=0.4.2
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
2. Tap a space to open the breaker. Enter its name, rating and pole count.
3. Add individual fixtures: for example, **Kitchen → Outlet beside refrigerator → outlet**.
4. Enter a verification date only after checking the assignment.
5. Choose **Save breaker**. Changes are saved to Home Assistant automatically.
6. Use **Find a breaker** or **Rooms** when you need to locate a circuit.

For faster setup, open **Check labels → Review next circuit**. In the breaker editor, expand **Add numbered fixtures in a batch** to create a set such as Outlet #1–#6. Numbering continues across circuits in the same room; explicit duplicate numbers are rejected. Room fields suggest previously used room names and Home Assistant areas. **Duplicate fixture** preserves its type and notes while assigning a fresh name and ID.

Changing a circuit assignment or adding, removing or editing mapped fixtures clears its previous verification date. After checking the mapping, choose **I checked this today**. **Apply & next unchecked** saves the change and moves to another pending circuit.

Every save is checked against the directory's current revision. If saving fails, your edits stay visible with a **Save changes** button to retry. If another device saved first, BreakerBoard refuses to overwrite that newer revision; back up your work before reloading. **More options → Undo last saved change** reverts the most recent save made in the current session. **Restore directory** replaces the whole directory after confirmation. **Back up directory** exports the current directory.

## Devices, photos and optional energy monitoring

| Record | Optional connection | What it means |
| --- | --- | --- |
| Fixture | Home Assistant device | This physical light, outlet or equipment belongs on the recorded breaker. |
| Fixture | Home Assistant entity | Open the native details for its light, switch, plug or sensor. |
| Fixture | Photo | A visual reference for the specific fixture or location. |
| Breaker | Power sensor | The existing sensor measuring the whole circuit, displayed in its own units. |
| Breaker | Energy sensor | The existing whole-circuit energy counter, displayed as reported. |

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

Device and entity IDs belong to their Home Assistant installation. After importing
into a different setup, reselect links that are no longer available there.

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

Releases are automatic. When a change to `custom_components/` reaches `main` and
the Checks workflow passes, **Auto release** bumps the patch version in every
file, adds a CHANGELOG entry from the commit messages, tags `vX.Y.Z` and
publishes a GitHub release with the install ZIP. The Marketplace (or HACS) then offers the update.
Changes only to docs, tests or CI do not release. Put `[skip release]` in a
commit message to hold that change back; it ships with the next release. For a minor or major version, open
**Actions → Auto release → Run workflow** and choose the bump.

See [LAB.md](docs/LAB.md), [ROADMAP.md](docs/ROADMAP.md), [CONTRIBUTING.md](CONTRIBUTING.md), [privacy and storage](docs/PRIVACY.md) and [security reporting](SECURITY.md). Please use generic examples in issues and screenshots.
