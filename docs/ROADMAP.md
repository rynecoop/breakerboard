# Product direction

BreakerBoard should make documenting a home easier than keeping a spreadsheet,
and make finding the right circuit easier than reading a fading handwritten label.
All project features remain free. No account wall or hosted service is needed.

## First public alpha — implemented

Visual panels, full-space and tandem breakers, individual fixtures and room views,
verification dates, text search, adjustable printable schedules, JSON backups,
backend permissions and save-conflict protection. US odd/even numbering is the
initial layout. See LAB.md for tests and remaining release checks.

## Next priorities — proposed, not implemented

Version 0.2.0 now includes a guided verification queue, numbered fixture batches,
fixture duplication, room suggestions and print templates with inch/mm widths,
paper selection and browser-local print preferences. The items below describe
the remaining work rather than a promise that they already exist.

Version 0.3.0 additionally implements fixture/device/entity links, private local
photos with portable exports, and optional power/energy sensors per circuit.

1. **Mapping refinements.** Retain verification history, provide a dedicated
   room-by-room walkthrough, and make fixture moves between circuits easy.
   Do not infer that a smart device
   going offline proves a breaker assignment.
2. **Better print design.** Share named custom print presets across devices,
   add exact legend height, empty writing lines, per-label font controls,
   and an offline PDF download without popup
   dependence. Test cut-to-size templates on real printers.
3. **Home Assistant connections.** Add area suggestions and a dedicated device
   index showing which breakers serve a device. Add optional circuit history
   charts and energy-dashboard setup guidance with clear measurement scope.
   Never confuse a measurement with a verified wiring assignment.
4. **Panel customization.** Switchable themes, room colors with text equivalents,
   alternate numbering and DIN layouts, quad footprints, subpanel feeder links,
   notes on breaker model/protection and wire labels. Display recorded facts
   without implying electrical certification or doing undocumented load math.
5. **Photos and labels.** Add panel-level photos, image captions, a label preview,
   and optional QR links back to a panel. QR access must retain Home Assistant
   authentication; never expose a household directory publicly.
6. **Migration and accessibility.** CSV import with a preview, export to CSV,
   room renaming/merging, translated UI, keyboard and screen-reader testing,
   large touch targets, and improved narrow-screen and light-theme layouts.

## Adoption plan

- Start with a working HACS custom repository and a clearly marked alpha.
- Use an easy-to-try generic demo and screenshots; make first-panel setup short.
- Ask a small group to test installation, backup/restore and paper print sizes
  on different Home Assistant versions, phones and printers.
- Publish reproducible release notes, a changelog, issue templates and a tested
  compatibility matrix. Prioritize failures and workflow friction over feature count.
- Add a Home Assistant brands entry and pass hassfest/HACS validation before
  requesting inclusion in the HACS default catalog.
- Share in Home Assistant's community project area when the install path is
  tested. Offer a useful free panel directory immediately; avoid prelaunch claims.
- Track opt-in issue feedback, install reports and repository interest rather
  than adding application telemetry.

## Important distinctions

MIT makes this project's source available and permits third-party forks, including
commercial forks. The project itself can remain free; the license cannot promise
that nobody will ever sell a fork. A visual layout is an inventory, not a wiring
schematic, live power indicator or electrical safety validation.
