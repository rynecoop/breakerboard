# Lab and HACS release checklist

## Reproducible checks

- [x] Python data validation and repository tests: placement conflicts, paired
  breakers, tandem halves, invalid imports, competing saves, failed disk writes
  and persistence across repository reloads.
- [x] Frontend unit tests: search, numbering, import validation and escaped print output.
- [x] Browser smoke: fixture edit, save/reload, discarding a draft, undoing a delete, phone viewport,
  print view/PDF, read-only display.
- [x] Version 0.2.0 browser checks: fixture batches, duplication, room suggestions,
  verification queue, date invalidation, print templates, mm sizing and preferences.
- [x] Version 0.3.0 unit/browser checks: optional device/entity links, independent
  circuit sensor readings, photo uploads, portable photo restore and read-only viewing.
- [x] Version 0.3.0 current Home Assistant runtime: legacy Store loading, device
  inventory, photo authorization and photo restore.
- [x] Home Assistant 2025.4.4 and 2026.12.0 runtimes: integration setup/config flow, API permissions,
  real Store persistence, resource serving and unload/reload.
- [x] HACS validation against the public repository (0.4.1 commit `af68c8a`,
  [run](https://github.com/rynecoop/breakerboard/actions/runs/47730121022), all 10 checks).
- [x] hassfest validation in GitHub Actions (every push; first recorded on 0.3.0 commit `33f9bb5`, run #5).

Checkboxes describe checks actually completed; update them with recorded evidence.

The isolated runtime check uses real Home Assistant HTTP, authentication,
WebSocket, configuration entries and disk storage. In the restricted test
environment, OS adapter enumeration and DNS resolution are replaced with local
test equivalents. This does not substitute for HACS installation on real hardware.

History: HACS validation first failed while the repository was private, then
for missing repository topics, description and brand assets. With those fixed,
the HACS action passed on 0.4.1, and BreakerBoard was accepted into the HACS
default catalog on 14 December 2026 ([hacs/default#15838](https://github.com/hacs/default/pull/15838)).
Household HACS installation and upgrade are tracked in the checklist below.

The first expanded runtime CI run exposed missing dynamically installed Home
Assistant dependencies in the shared Python installation. The workflow now
creates a separate virtual environment for each Home Assistant version so those
requirements are installed in the same interpreter used by the test.

To reproduce the runtime check in an environment with Home Assistant installed:

```bash
python tests/runtime_smoke.py
```

Set `BREAKERBOARD_SANDBOX_NETWORK=1` only when the environment restricts adapter
enumeration and multicast DNS. It changes test plumbing, not the integration.

## Household lab installation

1. Take a full backup of Home Assistant.
2. Install from HACS (search for BreakerBoard) or from the manual integration ZIP.
3. Add the integration from Settings. Confirm the sidebar appears once.
4. Create a temporary generic panel. Add a full-space, paired and tandem breaker.
5. Add fixtures, including two rooms on one circuit and one room on two circuits.
6. Save. Open from a second device and confirm the same data appears.
7. Open editors on two devices. Save one; confirm the second cannot overwrite it.
8. Confirm a nonadministrator can view but cannot write, including direct API calls.
9. Restart Home Assistant. Confirm saved labels and fixtures remain.
10. Export a backup; import it and review before saving. Confirm invalid files fail
    without destroying the saved directory.
11. Print compact and detailed sheets. Check small label widths, long labels,
    paired breakers, tandem halves and multi-page output on an actual printer.
12. Unload/reload and remove/re-add the integration; confirm sidebar cleanup and
    stored data preservation. Confirm existing dashboards are unaffected.
13. Link a physical fixture to a real device and entity. Check native details and
    unavailable-entity behavior from both administrator and household accounts.
14. Add a real whole-circuit power/energy monitor, if available. Confirm the displayed
    values match its own entities and are independent of any appliance smart plug.
15. Attach a photo, restart, export it, and restore the export on a separate test
    configuration. Confirm removing the fixture detaches its photo from the directory.

The old YAML directory can stay installed while this lab runs. Importing the
converted directory does not edit old helper entities or dashboards.

## Publication

- [x] Public repository with description and topics.
- [x] Brand assets in `custom_components/breakerboard/brand/`.
- [x] Tagged GitHub release with the integration ZIP (automatic; see README → Releasing).
- [x] Accepted into the HACS default catalog ([hacs/default#15838](https://github.com/hacs/default/pull/15838)).
- [ ] Confirm a HACS install on an actual Home Assistant system.
- [ ] Test the release update path through HACS.

## Reference documentation

- https://www.hacs.dev/docs/publish/integration/
- https://www.hacs.dev/docs/publish/start/
- https://developers.home-assistant.io/docs/config_entries_config_flow_handler/
- https://developers.home-assistant.io/docs/frontend/custom-ui/custom-card/
- https://developers.home-assistant.io/docs/api/websocket/
