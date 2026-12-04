# Changelog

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
