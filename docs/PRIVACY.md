# Privacy and local storage

BreakerBoard stores directory data and fixture photos inside your Home Assistant configuration. It does not require a separate account or cloud service. Authenticated household users can read saved directory records and referenced photos; administrators can edit, upload and retrieve stored photos. Do not treat this directory as private from other Home Assistant users.

Photos are normalized to JPEG and EXIF metadata is removed, but visible identifying information may remain. Detached photo assets are retained locally. Removing the integration preserves stored data. Full Home Assistant backups include these files; portable exports can include referenced photos and device/entity identifiers. Protect exports and backups accordingly.

Use generic sample data in public issues, screenshots and contributions. Never upload real household exports, access tokens or unredacted logs.
