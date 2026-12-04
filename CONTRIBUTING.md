# Contributing

Report a bug with your Home Assistant version, BreakerBoard version, browser/device,
steps to reproduce, expected result and actual result. Use a minimal generic panel
export when possible. Remove household names, locations, photos and other private
information from attachments and logs.

Before opening a pull request, run the Python model tests, frontend tests and
compile check documented in README.md. Changes to editing, storage, authorization,
import or printing should add a regression test for the behavior involved.

Keep the integration self-contained under `custom_components/breakerboard`.
No remote frontend assets, paid feature gates, analytics or separate user accounts.
Preserve user records and migration paths when changing storage schemas. Discuss
large feature additions before committing to an implementation.

Contributions are under the project's MIT license.
