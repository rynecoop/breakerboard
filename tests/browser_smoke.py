"""End-to-end demo checks. Start the HTTP server before running this script."""

import asyncio
from pathlib import Path
import os
import shutil
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.async_api import async_playwright

OUT = Path(__file__).resolve().parents[1] / ".verification"


async def main():
    OUT.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(OUT.parent)))
    Thread(target=server.serve_forever, daemon=True).start()
    base = os.environ.get("BREAKERBOARD_URL", f"http://127.0.0.1:{server.server_port}/demo/")
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH") or shutil.which("chromium"))
        context = await browser.new_context(viewport={"width": 1440, "height": 1100})
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        await page.goto(base)
        await page.get_by_role("heading", name="Main panel", exact=True).wait_for()
        await page.screenshot(path=str(OUT / "desktop.png"), full_page=True)
        await page.screenshot(path=str(OUT / "panel-preview.png"))
        await page.get_by_role("button", name="Find a circuit", exact=True).click()
        search = page.get_by_role("searchbox")
        await search.fill("Workbench")
        assert await page.locator(".result").count() == 1
        await page.locator(".result").click()
        await page.get_by_label("Circuit name", exact=True).fill("Garage & workshop")
        await page.get_by_role("button", name="+ Add fixture", exact=True).click()
        await page.get_by_label("Room", exact=True).last.fill("Garage")
        await page.get_by_label("Fixture / location", exact=True).last.fill("Outlet beside entry door")
        await page.get_by_role("button", name="Apply circuit", exact=True).click()
        await page.get_by_role("button", name="Save changes", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.reload()
        await page.get_by_role("button", name="Rooms & fixtures", exact=True).click()
        await page.get_by_text("Outlet beside entry door", exact=True).wait_for()
        await page.get_by_role("button", name="Panel", exact=True).click()
        await page.get_by_role("button", name="Breaker 29A: Storage lights", exact=True).click()
        await page.get_by_label("Starting space", exact=True).fill("2")
        await page.get_by_role("button", name="Apply circuit", exact=True).click()
        await page.locator(".form-error").filter(has_text="Overlapping").wait_for()
        await page.get_by_role("button", name="Close", exact=True).click()
        # A phone sees both sides and all actions without horizontal overflow.
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.screenshot(path=str(OUT / "phone.png"), full_page=True)
        dimensions = await page.locator("breakerboard-panel").evaluate("e => ({w:e.shadowRoot.querySelector('.app').scrollWidth, client:e.clientWidth})")
        assert dimensions["w"] <= dimensions["client"], dimensions
        await page.get_by_role("button", name="Print sheet", exact=True).click()
        await page.get_by_label("Legend width (inches)", exact=True).fill("5")
        async with page.expect_popup() as popup_info:
            await page.get_by_role("button", name="Open print sheet", exact=True).click()
        popup = await popup_info.value
        await popup.get_by_role("heading", name="Main panel").wait_for()
        assert "Outlet beside entry door" in await popup.locator("body").inner_text()
        await popup.pdf(path=str(OUT / "sample-panel-sheet.pdf"), format="Letter", print_background=True)
        await popup.close()
        # Read-only UI exposes circuit details without edit controls.
        viewer = await context.new_page()
        await viewer.goto(base + "?readonly")
        await viewer.get_by_role("heading", name="Main panel", exact=True).wait_for()
        assert await viewer.get_by_role("button", name="+ New panel", exact=True).count() == 0
        await viewer.get_by_role("button", name="Breaker 1: Kitchen counter", exact=True).click()
        await viewer.get_by_role("heading", name="Kitchen counter", exact=True).wait_for()
        assert await viewer.get_by_label("Circuit name", exact=True).count() == 0
        # A second editing device cannot overwrite a newer saved revision.
        other = await context.new_page()
        await other.goto(base)
        await other.get_by_role("heading", name="Main panel", exact=True).wait_for()
        await page.get_by_role("button", name="Breaker 1: Kitchen counter", exact=True).click()
        await page.get_by_label("Circuit name", exact=True).fill("Local unsaved edit")
        await page.get_by_role("button", name="Apply circuit", exact=True).click()
        await other.get_by_role("button", name="Breaker 1: Kitchen counter", exact=True).click()
        await other.get_by_label("Circuit name", exact=True).fill("Other device saved edit")
        await other.get_by_role("button", name="Apply circuit", exact=True).click()
        await other.get_by_role("button", name="Save changes", exact=True).click()
        await other.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.get_by_role("button", name="Save changes", exact=True).click()
        await page.get_by_role("status").filter(has_text="Someone else saved changes").wait_for()
        assert await page.get_by_role("button", name="Breaker 1: Local unsaved edit", exact=True).count() == 1
        # Export keeps the staged edit, and valid imports require an explicit save.
        async with page.expect_download() as export_info:
            await page.get_by_role("button", name="Export backup", exact=True).click()
        exported = await export_info.value
        backup_path = OUT / "generic-test-backup.json"
        await exported.save_as(backup_path)
        import json
        exported_doc = json.loads(backup_path.read_text())
        assert exported_doc["panels"][0]["circuits"][0]["name"] == "Local unsaved edit"
        page.once("dialog", lambda dialog: dialog.accept())
        await page.get_by_role("button", name="Reload", exact=True).click()
        await page.get_by_role("button", name="Breaker 1: Other device saved edit", exact=True).wait_for()
        page.once("dialog", lambda dialog: dialog.accept())
        await page.locator('input[name="import"]').set_input_files(backup_path)
        await page.get_by_role("status").filter(has_text="Backup imported").wait_for()
        await page.get_by_role("button", name="Save changes", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        # New panel creation also works entirely through the UI.
        await page.get_by_role("button", name="+ New panel", exact=True).click()
        await page.get_by_label("Panel name", exact=True).fill("Workshop subpanel")
        await page.get_by_role("button", name="Apply panel", exact=True).click()
        await page.get_by_role("heading", name="Workshop subpanel", exact=True).wait_for()
        await page.get_by_role("button", name="Save changes", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        assert not errors, errors
        print("PASS: search, fixture editing, save/reload, overlap rejection, phone layout, custom print/PDF, read-only display, cross-device conflict, export/import and panel creation")
        await browser.close()


asyncio.run(main())
