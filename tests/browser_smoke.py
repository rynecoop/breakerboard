"""End-to-end demo checks. Start the HTTP server before running this script."""

import asyncio
from pathlib import Path
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.async_api import async_playwright
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / ".verification"


async def main():
    OUT.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(OUT.parent)))
    Thread(target=server.serve_forever, daemon=True).start()
    base = os.environ.get("BREAKERBOARD_URL", f"http://127.0.0.1:{server.server_port}/demo/")
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True, executable_path=os.environ.get("CHROMIUM_PATH"))
        context = await browser.new_context(viewport={"width": 1440, "height": 1100}, has_touch=True)
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        await page.goto(base)
        await page.get_by_role("heading", name="Main panel", exact=True).wait_for()
        # Home Assistant assigns its own panel metadata to custom elements.
        await page.locator("breakerboard-panel").evaluate("""e => {
            const metadata = {config: {}, url_path: "breakerboard"};
            e.panel = metadata;
            if (e.panel !== metadata || e.selectedPanel?.name !== "Main panel")
                throw new Error("Home Assistant panel metadata collision");
        }""")
        await page.screenshot(path=str(OUT / "desktop.png"), full_page=True)
        await page.screenshot(path=str(OUT / "panel-preview.png"))
        await page.get_by_role("button", name="Find a breaker", exact=True).click()
        search = page.get_by_role("searchbox")
        await search.fill("Workbench")
        assert await page.locator(".result").count() == 1
        await page.locator(".result").click()
        await page.get_by_label("Circuit name", exact=True).fill("Garage & workshop")
        await page.get_by_role("button", name="+ Add fixture", exact=True).click()
        await page.get_by_label("Room", exact=True).last.fill("Garage")
        await page.get_by_label("Fixture / location", exact=True).last.fill("Outlet beside entry door")
        await page.get_by_role("button", name="Save breaker", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.reload()
        await page.get_by_role("button", name="Rooms", exact=True).click()
        await page.get_by_text("Outlet beside entry door", exact=True).wait_for()
        await page.get_by_role("button", name="Panel", exact=True).click()
        await page.get_by_role("button", name="Breaker 29A: Storage lights", exact=True).click()
        await page.get_by_label("Starting space", exact=True).fill("2")
        await page.get_by_role("button", name="Save breaker", exact=True).click()
        await page.locator(".form-error").filter(has_text="Overlapping").wait_for()
        await page.get_by_role("button", name="Close", exact=True).click()
        # A phone sees both sides and all actions without horizontal overflow.
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.screenshot(path=str(OUT / "phone.png"), full_page=True)
        dimensions = await page.locator("breakerboard-panel").evaluate("e => ({w:e.shadowRoot.querySelector('.app').scrollWidth, client:e.clientWidth})")
        assert dimensions["w"] <= dimensions["client"], dimensions
        # Batch entry uses the same room spelling and adds unique numbered fixtures.
        await page.get_by_role("button", name="Breaker 1: Kitchen counter", exact=True).click()
        assert await page.get_by_label("Mapping verified on (leave blank until checked)").input_value()
        await page.get_by_text("Add numbered fixtures in a batch", exact=True).click()
        await page.get_by_label("Batch room", exact=True).fill("kitchen")
        await page.get_by_label("How many?", exact=True).fill("3")
        await page.get_by_role("button", name="Add numbered fixtures", exact=True).click()
        assert await page.get_by_label("Fixture / location", exact=True).evaluate_all("els => els.map(e => e.value)") == ["Counter outlets","Outlet #1","Outlet #2","Outlet #3"]
        assert not await page.get_by_label("Mapping verified on (leave blank until checked)").input_value()
        await page.get_by_role("button", name="Duplicate fixture", exact=True).last.click()
        assert await page.get_by_label("Fixture / location", exact=True).last.input_value() == "Outlet #4"
        assert await page.get_by_label("Room", exact=True).last.input_value() == "Kitchen"
        await page.locator("details").filter(has=page.get_by_text("Notes and checked date", exact=True)).evaluate("e => e.open = true")
        await page.get_by_role("button", name="I checked this today", exact=True).click()
        assert await page.get_by_label("Mapping verified on (leave blank until checked)").input_value()
        await page.get_by_role("button", name="Save breaker", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        # The guided queue advances after applying an explicitly verified circuit.
        await page.get_by_role("button", name="Check labels", exact=True).click()
        await page.screenshot(path=str(OUT / "mapping-preview.png"), full_page=True)
        await page.get_by_role("button", name="Review next circuit", exact=True).click()
        assert await page.get_by_label("Circuit name", exact=True).input_value() == "Kitchen & dining lights"
        await page.locator("details").filter(has=page.get_by_text("Notes and checked date", exact=True)).evaluate("e => e.open = true")
        await page.get_by_role("button", name="I checked this today", exact=True).click()
        await page.get_by_role("button", name="Apply & next unchecked", exact=True).click()
        assert await page.get_by_label("Circuit name", exact=True).input_value() == "Bedrooms"
        await page.get_by_role("button", name="Close", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.get_by_role("button", name="Panel", exact=True).click()
        await page.get_by_role("button", name="Print sheet", exact=True).click()
        await page.get_by_label("Legend width (inches)", exact=True).fill("5")
        async with page.expect_popup() as popup_info:
            await page.get_by_role("button", name="Open print sheet", exact=True).click()
        popup = await popup_info.value
        await popup.get_by_role("heading", name="Main panel").wait_for()
        assert "Outlet beside entry door" in await popup.locator("body").inner_text()
        await popup.pdf(path=str(OUT / "sample-panel-sheet.pdf"), format="Letter", print_background=True)
        await popup.close()
        # Print templates convert units, remember preferences, and reject oversize labels.
        await page.get_by_role("button", name="Print sheet", exact=True).click()
        await page.get_by_label("Print template", exact=True).select_option("door")
        assert await page.get_by_label("Legend width (inches)", exact=True).input_value() == "4"
        await page.get_by_label("Measurement units", exact=True).select_option("mm")
        assert float(await page.get_by_label("Legend width (mm)", exact=True).input_value()) == 101.6
        await page.get_by_label("Legend width (mm)", exact=True).fill("100")
        await page.get_by_label("Paper size", exact=True).select_option("a4")
        async with page.expect_popup() as label_info:
            await page.get_by_role("button", name="Open print sheet", exact=True).click()
        label_page = await label_info.value
        await label_page.get_by_role("heading", name="Main panel").wait_for()
        assert "Outlet beside entry door" not in await label_page.locator("body").inner_text()
        width = await label_page.locator("main").evaluate("e => e.getBoundingClientRect().width")
        assert abs(width - 100 / 25.4 * 96) < 1, width
        await label_page.pdf(path=str(OUT / "compact-panel-label.pdf"), prefer_css_page_size=True)
        await label_page.close()
        await page.get_by_role("button", name="Print sheet", exact=True).click()
        assert await page.get_by_label("Measurement units", exact=True).input_value() == "mm"
        assert float(await page.get_by_label("Legend width (mm)", exact=True).input_value()) == 100
        await page.get_by_label("Measurement units", exact=True).select_option("in")
        await page.get_by_label("Legend width (inches)", exact=True).fill("11")
        await page.get_by_role("button", name="Open print sheet", exact=True).click()
        await page.locator(".form-error").filter(has_text="wider than").wait_for()
        await page.get_by_role("button", name="Close", exact=True).click()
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
        await other.get_by_role("button", name="Breaker 1: Kitchen counter", exact=True).click()
        await other.get_by_label("Circuit name", exact=True).fill("Other device saved edit")
        await other.get_by_role("button", name="Save breaker", exact=True).click()
        await other.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.get_by_role("button", name="Save breaker", exact=True).click()
        await page.get_by_role("status").filter(has_text="Someone else saved changes").wait_for()
        assert await page.get_by_role("button", name="Breaker 1: Local unsaved edit", exact=True).count() == 1
        # Export keeps the staged edit, and valid imports require an explicit save.
        await page.locator(".more-actions summary").click()
        async with page.expect_download() as export_info:
            await page.get_by_role("button", name="Back up directory", exact=True).click()
        exported = await export_info.value
        backup_path = OUT / "generic-test-backup.json"
        await exported.save_as(backup_path)
        import json
        exported_doc = json.loads(backup_path.read_text())
        assert exported_doc["panels"][0]["circuits"][0]["name"] == "Local unsaved edit"
        page.once("dialog", lambda dialog: dialog.accept())
        await page.locator(".more-actions summary").click()
        await page.get_by_role("button", name="Reload", exact=True).click()
        await page.get_by_role("button", name="Breaker 1: Other device saved edit", exact=True).wait_for()
        page.once("dialog", lambda dialog: dialog.accept())
        await page.locator('input[name="import"]').set_input_files(backup_path)
        await page.get_by_role("status").filter(has_text="Backup imported").wait_for()
        await page.get_by_role("button", name="Save changes", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        # New panel creation also works entirely through the UI.
        await page.locator(".more-actions summary").click()
        await page.get_by_role("button", name="+ New panel", exact=True).click()
        await page.get_by_label("Panel name", exact=True).fill("Workshop subpanel")
        await page.get_by_role("button", name="Save panel", exact=True).click()
        await page.get_by_role("heading", name="Label your breakers", exact=True).wait_for()
        await page.get_by_label("Breaker name", exact=True).first.fill("Workshop lights")
        await page.get_by_label("Amps", exact=True).first.fill("15")
        await page.get_by_role("button", name="Apply labels", exact=True).click()
        await page.get_by_role("heading", name="Workshop subpanel", exact=True).wait_for()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        # Photos, device/entity mappings and whole-circuit monitoring share one workflow.
        await page.get_by_label("Panel", exact=True).select_option("main-panel")
        await page.get_by_role("button", name="Panel", exact=True).click()
        breaker = page.get_by_role("button", name="Breaker 1: Local unsaved edit", exact=True)
        assert "350 W" in await breaker.inner_text()
        assert "4567.8 kWh" in await breaker.inner_text()
        await breaker.click()
        assert await page.get_by_label("Home Assistant device", exact=True).first.input_value() == "sample-plug"
        # On a phone, selecting a device opens its own tappable entity list
        # immediately, without needing the native browser datalist or keyboard.
        device = page.get_by_label("Home Assistant device", exact=True).first
        entity = page.get_by_label("Home Assistant entity", exact=True).first
        choices = page.get_by_role("group", name="Home Assistant entity matches", exact=True).first
        assert await entity.get_attribute("list") is None
        await device.select_option("")
        await device.select_option("sample-plug")
        assert await choices.is_visible()
        assert await choices.locator("button").count() == 2
        assert await choices.get_by_text("sensor.kitchen_circuit_power", exact=True).count() == 0
        await entity.fill("CoUnTeR power")
        assert await choices.locator("button").count() == 1
        await choices.get_by_role("button").tap()
        assert await entity.input_value() == "sensor.counter_plug_power"
        assert not await choices.is_visible()
        # With no device selected, an entity selection can still fill in its owner.
        await device.select_option("")
        await entity.fill("counter smart")
        await choices.get_by_role("button").tap()
        assert await device.input_value() == "sample-plug"
        assert await entity.input_value() == "switch.counter_plug"
        await entity.fill("sensor.counter_plug_power")
        await choices.get_by_role("button").tap()
        assert await entity.input_value() == "sensor.counter_plug_power"
        await page.get_by_label("Whole-circuit power sensor", exact=True).fill("sensor.kitchen_circuit_energy")
        await page.get_by_role("button", name="Save breaker", exact=True).click()
        await page.locator(".form-error").filter(has_text="Choose a power sensor").wait_for()
        power = page.get_by_label("Whole-circuit power sensor", exact=True)
        energy = page.get_by_label("Whole-circuit energy sensor", exact=True)
        assert await power.get_attribute("list") is None
        await power.fill("Kitchen circuit")
        power_choices = page.get_by_role("group", name="Whole-circuit power sensor matches", exact=True)
        assert await power_choices.locator("button").count() == 1
        await power_choices.get_by_role("button").tap()
        assert await power.input_value() == "sensor.kitchen_circuit_power"
        await energy.fill("Kitchen circuit")
        energy_choices = page.get_by_role("group", name="Whole-circuit energy sensor matches", exact=True)
        assert await energy_choices.locator("button").count() == 1
        await energy_choices.get_by_role("button").tap()
        assert await energy.input_value() == "sensor.kitchen_circuit_energy"
        photo_path = OUT / "generic-fixture.jpg"
        Image.new("RGB", (100, 80), "gray").save(photo_path)
        await page.locator('[data-photo-input="0"]').set_input_files(photo_path)
        await page.wait_for_function("() => { const img=document.querySelector('breakerboard-panel').shadowRoot.querySelector('.photo-editor img'); return img && img.complete && img.naturalWidth>0; }")
        await page.get_by_role("button", name="Save breaker", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        # Incoming HA state changes update readings without adding a smart plug's 30 W.
        await page.locator("breakerboard-panel").evaluate("e => { const current=e._hass; e.hass={...current,states:{...current.states,'sensor.kitchen_circuit_power':{...current.states['sensor.kitchen_circuit_power'],state:'410'}}}; }")
        assert "410 W" in await breaker.inner_text()
        assert "440 W" not in await breaker.inner_text()
        await page.get_by_role("button", name="Rooms", exact=True).click()
        await page.wait_for_function("() => { const img=document.querySelector('breakerboard-panel').shadowRoot.querySelector('img.thumbnail'); return img && img.complete && img.naturalWidth>0; }")
        await page.evaluate("window.addEventListener('hass-more-info',e=>{window.openedBreakerBoardEntity=e.detail.entityId;});")
        await page.get_by_role("button", name="Counter plug power", exact=True).first.click()
        assert await page.evaluate("window.openedBreakerBoardEntity") == "sensor.counter_plug_power"
        await page.screenshot(path=str(OUT / "connections-preview.png"), full_page=True)
        # A photo export restores onto an installation whose photo directory is empty.
        await page.locator(".more-actions summary").click()
        async with page.expect_download() as media_export_info:
            await page.get_by_role("button", name="Back up directory", exact=True).click()
        media_export = await media_export_info.value
        media_path = OUT / "generic-photo-backup.json"
        await media_export.save_as(media_path)
        media_bundle = json.loads(media_path.read_text())
        assert media_bundle["format"] == "breakerboard-backup"
        fixture = media_bundle["document"]["panels"][0]["circuits"][0]["fixtures"][0]
        assert fixture["device_id"] == "sample-plug" and fixture["entity_id"] == "sensor.counter_plug_power"
        assert media_bundle["photos"][fixture["photo_id"]].startswith("/9j/")
        await page.evaluate("localStorage.removeItem('breakerboard-demo-photos-v1')")
        page.once("dialog", lambda dialog: dialog.accept())
        await page.locator('input[name="import"]').set_input_files(media_path)
        await page.get_by_role("status").filter(has_text="Backup imported").wait_for()
        await page.get_by_role("button", name="Save changes", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await viewer.reload()
        await viewer.get_by_role("button", name="Breaker 1: Local unsaved edit", exact=True).click()
        await viewer.wait_for_function("() => { const img=document.querySelector('breakerboard-panel').shadowRoot.querySelector('dialog img'); return img && img.complete && img.naturalWidth>0; }")
        assert await viewer.get_by_role("button", name="Counter plug power", exact=True).count() == 1
        assert await viewer.get_by_role("button", name="Add photo", exact=True).count() == 0
        # Monitoring can be removed without changing device/fixture documentation.
        await page.get_by_role("button", name="Panel", exact=True).click()
        await breaker.click()
        await page.get_by_label("Whole-circuit power sensor", exact=True).fill("")
        await page.get_by_label("Whole-circuit energy sensor", exact=True).fill("")
        await page.get_by_role("button", name="Save breaker", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        assert not await breaker.locator(".monitor-readings").inner_text()
        # Energy directory and undo must reflect the persisted circuit state.
        await page.get_by_role("button", name="Energy", exact=True).click()
        await page.get_by_text("No energy sensors linked.", exact=False).wait_for()
        await page.locator(".more-actions summary").click()
        await page.get_by_role("button", name="Undo last saved change", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.get_by_role("button", name="Panel", exact=True).click()
        assert "410 W" in await breaker.inner_text()
        await page.get_by_role("button", name="Energy", exact=True).click()
        await page.get_by_text("Local unsaved edit", exact=True).first.wait_for()
        assert not errors, errors
        print("PASS: full directory workflows, guided mapping, printing, photo upload/export/restore, read-only photo viewing, device/entity mapping, native entity details and optional live circuit monitors")
        await browser.close()


asyncio.run(main())
