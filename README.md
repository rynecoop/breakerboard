# BreakerBoard

**Know what every breaker serves. Print it. Keep it local.**

A free, open-source electrical panel directory for Home Assistant. Build a visual panel, tap a breaker to document its lights and outlets, find circuits by room, and print a sheet for the panel door. No subscription, separate account, cloud service, tracking, monitoring hardware, or runtime JavaScript dependencies.

**Status: 0.1.0 alpha.** The first implementation includes automated data, browser and integration checks. It still needs installation testing through HACS on real household Home Assistant systems. See [the lab checklist](docs/LAB.md) for exact validation and release gates. This project is independent of the commercial Breaker Box app and does not use its code, artwork or branding.

![BreakerBoard visual panel](docs/images/panel.png)

## Included

- Visual US-style panels with odd spaces on the left and even spaces on the right.
- Multiple named panels, locations, main ratings and custom even space counts (2–120).
- One-, two- and three-pole circuits; multi-pole breakers occupy adjacent rows on the same side.
- Tandem A/B circuits with independent labels, ratings, fixtures and verification dates.
- Individual fixtures with a room, type, location/name and notes. One room can span multiple breakers.
- Search by circuit name/number, room, fixture, type or notes.
- Room and fixture directory across panels.
- Explicit mapping verification dates; imported and newly entered circuits start unverified.
- Phone and tablet editing with no YAML for daily use.
- Shared storage inside Home Assistant; connected viewers receive save notifications.
- Administrator editing enforced on the backend. Other authenticated household users can view.
- Full JSON backup/import, and inclusion in standard full Home Assistant backups.
- Printable two-column schedules with adjustable legend width (2–11 inches), font size and detail level. Use the browser's Print / Save as PDF function. Long directories can span pages.
- MIT license. All shipped features are free.

BreakerBoard records assignments. It does not detect connected loads, measure energy, validate electrical compatibility, calculate service capacity or operate breakers. The visual breaker handles do not indicate live state. Ratings are labels entered by the user.

## Install

### HACS custom repository

The GitHub repository must be public for HACS to fetch it. Custom repository installation does not imply approval or inclusion in the HACS default catalog.

1. In HACS, open **Custom repositories**.
2. Add `https://github.com/rynecoop/breakerboard`, category **Integration**.
3. Download **BreakerBoard**, then restart Home Assistant.
4. Go to **Settings → Devices & services → Add integration → BreakerBoard**.
5. Open **BreakerBoard** in the sidebar. Create a panel and add its circuits.

The integration supplies its own sidebar page. It does not overwrite existing dashboards or require a separate frontend download.

### Manual lab installation

1. Take a full Home Assistant backup.
2. Copy `custom_components/breakerboard` into `/config/custom_components/breakerboard`.
3. Restart Home Assistant and follow steps 4–5 above.

The install ZIP uses that same `custom_components/breakerboard/` layout; extract into `/config`, not into the integration directory itself.

### Optional dashboard card

Register this JavaScript module under dashboard resources:

```text
/breakerboard_static/breakerboard.js?v=0.1.0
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

1. Create a panel with its actual number of numbered spaces.
2. Tap an empty space. Enter the breaker name, rating and pole count.
3. Add individual fixtures: for example, **Kitchen → Outlet beside refrigerator → outlet**.
4. Enter a verification date only after checking the assignment.
5. Choose **Apply circuit**, then **Save changes** to commit the staged edits.
6. Search the directory or open **Rooms & fixtures** when you need to find a breaker.

Edits remain staged until **Save changes** succeeds. Failed saves keep your work visible. If another device saves first, export your work before reloading; BreakerBoard refuses to overwrite that newer revision. Import replaces the whole directory after confirmation and remains staged until saved. Export includes staged changes.

**Print sheet** opens a separate print view. Set the legend width and font size, then choose **Open print sheet**. Use **Print / Save as PDF** there. Match your paper size to the selected legend width and use 100% scale; check the print preview before cutting. The sheet prints the selected panel and includes every circuit even when the screen search is filtered. Enable popups for Home Assistant if the print sheet is blocked.

## Try the demo

No Home Assistant instance or npm packages are needed for the demo:

```bash
python3 -m http.server 8099 --bind 127.0.0.1
```

Open `http://127.0.0.1:8099/demo/`. The demo runs the same frontend against generic sample data and browser-local storage. It never connects to your Home Assistant instance. Add `?readonly` to preview household viewing permissions. Reset example clears demo changes only.

## Backup and removal

Use **Export backup** for a portable JSON copy. Integration storage lives in Home Assistant's `.storage/breakerboard.directory` and is included in full backups. Do not edit that file while Home Assistant is running. Removing the integration hides the sidebar and disables its API; it preserves stored directories for re-adding. Avoid committing personal exports to GitHub.

Older directories using a `source_circuits.json` array can be converted locally:

```bash
python3 scripts/convert_legacy_directory.py /path/source_circuits.json /path/new-backup.json
```

Descriptions remain circuit labels. The converter deliberately does not guess fixture assignments or mark mappings verified.

## Development

Requires Python 3.12+ and Node.js 20+ for dependency-free model/frontend tests. Home Assistant runtime tests use its required Python version in an isolated environment.

```bash
python3 -m unittest discover -s tests -p 'test_model.py'
npm test
python3 -m compileall -q custom_components
python3 scripts/package_release.py
```

Browser tests additionally require Playwright and Chromium. With the demo server running:

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/browser_smoke.py
```

See [LAB.md](docs/LAB.md), [ROADMAP.md](docs/ROADMAP.md) and [CONTRIBUTING.md](CONTRIBUTING.md). Please use generic examples in issues and screenshots.
