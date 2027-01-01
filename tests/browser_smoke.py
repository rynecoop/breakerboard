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


async def check_breaker_verification(browser, base, errors):
    """A verified circuit edited through its breaker must rejoin the mapping queue."""
    context = await browser.new_context(viewport={"width": 1440, "height": 1100})
    try:
        page = await context.new_page()
        page.on("pageerror", lambda err: errors.append(str(err)))
        await page.goto(base)
        await page.get_by_role("heading", name="Main panel", exact=True).wait_for()
        await page.get_by_role("button", name="Got it", exact=True).click()
        breaker = page.get_by_role("button", name="Single-pole breaker · space 1", exact=True)
        form = page.locator("#breaker-form")
        async def saved_circuit(cid):
            return await page.evaluate("""cid => JSON.parse(localStorage.getItem('breakerboard-demo-v1'))
                .panels[0].breakers.flatMap(b => b.circuits).find(c => c.id === cid)""", cid)
        async def save_breaker():
            await form.get_by_role("button", name="Save breaker", exact=True).click()
            await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await breaker.click()
        await form.get_by_text("Part number and notes", exact=True).click()
        await form.get_by_label("Part number", exact=True).fill("VERIFICATION-TEST")
        await save_breaker()
        before = await saved_circuit("c-1")
        assert before["verified"], before
        sibling = await saved_circuit("c-5")
        # Discarding a draft leaves the saved label and verification untouched.
        await breaker.click()
        await form.get_by_label("Circuit name for 1", exact=True).fill("Discarded label")
        page.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await form.get_by_role("button", name="Cancel", exact=True).click()
        assert await saved_circuit("c-1") == before
        # Save a name-only edit and ensure its fixtures, IDs and links are unchanged.
        await breaker.click()
        await form.get_by_label("Circuit name for 1", exact=True).fill("Renamed counter")
        await save_breaker()
        assert await saved_circuit("c-1") == {**before, "name": "Renamed counter", "verified": ""}
        assert await saved_circuit("c-5") == sibling
        await page.reload()
        await page.get_by_role("button", name="Circuit 1: Renamed counter", exact=True).filter(has_text="Not checked").wait_for()
        await page.get_by_role("button", name="Check labels", exact=True).click()
        await page.locator(".result").filter(has_text="Renamed counter").filter(has_text="Unverified").wait_for()
        # Explicitly recheck, then change only the amps using the save-and-open-Details path.
        await page.locator(".result").filter(has_text="Renamed counter").click()
        await page.locator("details").filter(has=page.get_by_text("Notes and checked date", exact=True)).evaluate("e => e.open = true")
        await page.get_by_role("button", name="I checked this today", exact=True).click()
        await page.get_by_role("button", name="Save circuit", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        rechecked = await saved_circuit("c-1")
        assert rechecked["verified"]
        await page.get_by_role("button", name="Panel", exact=True).click()
        await breaker.click()
        await form.get_by_label("Amps for 1", exact=True).fill("60")
        page.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await form.get_by_role("button", name="Details for 1", exact=False).click()
        await page.locator("#circuit-form").wait_for()
        assert await page.get_by_label("Mapping verified on (leave blank until checked)").input_value() == ""
        assert await saved_circuit("c-1") == {**rechecked, "amps": 60, "verified": ""}
        await page.get_by_role("button", name="Cancel", exact=True).click()
        # Undo restores the previous saved record, including its verification date.
        await page.get_by_role("button", name="Undo", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        assert await saved_circuit("c-1") == rechecked
        print("PASS: breaker name/amps invalidate verification, mapping queue, recheck, cancel, metadata and undo")
    finally:
        await context.close()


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
        await check_breaker_verification(browser, base, errors)
        await page.goto(base)
        await page.get_by_role("heading", name="Main panel", exact=True).wait_for()
        # Home Assistant assigns its own panel metadata to custom elements.
        await page.locator("breakerboard-panel").evaluate("""e => {
            const metadata = {config: {}, url_path: "breakerboard"};
            e.panel = metadata;
            if (e.panel !== metadata || e.selectedPanel?.name !== "Main panel")
                throw new Error("Home Assistant panel metadata collision");
        }""")
        # The breaker and circuit guide shows once per browser, and again on request.
        guide = page.get_by_role("region", name="Breakers and circuits", exact=True)
        await guide.wait_for()
        assert await guide.locator("figure").count() == 3
        assert await guide.locator("figure button").count() == 0
        await guide.get_by_role("button", name="Got it", exact=True).click()
        await page.reload()
        await page.get_by_role("heading", name="Main panel", exact=True).wait_for()
        assert await guide.count() == 0
        await page.get_by_text("More options", exact=True).click()
        await page.get_by_role("button", name="Breakers and circuits", exact=True).click()
        await guide.wait_for()
        await guide.get_by_role("button", name="Got it", exact=True).click()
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
        await page.get_by_role("button", name="Save circuit", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.reload()
        await page.get_by_role("button", name="Rooms", exact=True).click()
        await page.get_by_text("Outlet beside entry door", exact=True).wait_for()
        await page.get_by_role("button", name="Panel", exact=True).click()
        await page.get_by_role("button", name="Circuit 29A: Storage lights", exact=True).click()
        # A form is a draft: nothing changes until Save, and leaving asks before it discards edits.
        name = page.get_by_label("Circuit name", exact=True)
        questions = []
        async def answer(accept, act):
            async def handle(dialog):
                questions.append(dialog.message)
                await (dialog.accept() if accept else dialog.dismiss())
            page.once("dialog", handle)
            await act
        await name.fill("Not saved")
        await answer(False, page.get_by_role("button", name="Cancel", exact=True).click())
        assert await name.input_value() == "Not saved"
        await answer(False, page.keyboard.press("Escape"))
        assert await name.input_value() == "Not saved"
        await answer(True, page.keyboard.press("Escape"))
        assert questions == ["Discard your changes?"] * 3, questions
        await page.get_by_role("button", name="Circuit 29A: Storage lights", exact=True).click()
        await page.keyboard.press("Escape")
        assert await page.locator("dialog[open]").count() == 0 and len(questions) == 3
        # Deleting saves at once, like every other edit, and Undo brings the circuit back.
        await page.get_by_role("button", name="Circuit 29A: Storage lights", exact=True).click()
        await answer(True, page.get_by_role("button", name="Delete circuit", exact=True).click())
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        assert await page.get_by_role("button", name="Circuit 29A: Storage lights", exact=True).count() == 0
        assert "Storage lights" not in await page.evaluate("localStorage.getItem('breakerboard-demo-v1')")
        undo = page.get_by_role("button", name="Undo", exact=True)
        await page.wait_for_function("() => { const e=document.querySelector('breakerboard-panel').shadowRoot.querySelector('.toast [data-action=undo]')?.getBoundingClientRect(); return e && e.top>=0 && e.bottom<=innerHeight; }")
        await undo.click()
        await page.get_by_role("button", name="Circuit 29A: Storage lights", exact=True).wait_for()
        # A phone sees both sides and all actions without horizontal overflow.
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.screenshot(path=str(OUT / "phone.png"), full_page=True)
        dimensions = await page.locator("breakerboard-panel").evaluate("e => ({w:e.shadowRoot.querySelector('.app').scrollWidth, client:e.clientWidth})")
        assert dimensions["w"] <= dimensions["client"], dimensions
        # Batch entry uses the same room spelling and adds unique numbered fixtures.
        await page.get_by_role("button", name="Circuit 1: Kitchen counter", exact=True).click()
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
        await page.get_by_role("button", name="Save circuit", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        # The guided queue advances after applying an explicitly verified circuit.
        await page.get_by_role("button", name="Check labels", exact=True).click()
        await page.screenshot(path=str(OUT / "mapping-preview.png"), full_page=True)
        await page.get_by_role("button", name="Review next circuit", exact=True).click()
        assert await page.get_by_label("Circuit name", exact=True).input_value() == "Kitchen & dining lights"
        await page.locator("details").filter(has=page.get_by_text("Notes and checked date", exact=True)).evaluate("e => e.open = true")
        await page.get_by_role("button", name="I checked this today", exact=True).click()
        await page.get_by_role("button", name="Save and check next", exact=True).click()
        assert await page.get_by_label("Circuit name", exact=True).input_value() == "Bedrooms"
        await page.get_by_role("button", name="Cancel", exact=True).click()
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
        await viewer.get_by_role("button", name="Circuit 1: Kitchen counter", exact=True).click()
        await viewer.get_by_role("heading", name="Kitchen counter", exact=True).wait_for()
        assert await viewer.get_by_label("Circuit name", exact=True).count() == 0
        # A second editing device cannot overwrite a newer saved revision.
        other = await context.new_page()
        await other.goto(base)
        await other.get_by_role("heading", name="Main panel", exact=True).wait_for()
        await page.get_by_role("button", name="Circuit 1: Kitchen counter", exact=True).click()
        await page.get_by_label("Circuit name", exact=True).fill("Local unsaved edit")
        await other.get_by_role("button", name="Circuit 1: Kitchen counter", exact=True).click()
        await other.get_by_label("Circuit name", exact=True).fill("Other device saved edit")
        await other.get_by_role("button", name="Save circuit", exact=True).click()
        await other.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await page.get_by_role("button", name="Save circuit", exact=True).click()
        await page.get_by_role("status").filter(has_text="Someone else saved changes").wait_for()
        assert await page.get_by_role("button", name="Circuit 1: Local unsaved edit", exact=True).count() == 1
        # Export keeps the staged edit, and valid imports require an explicit save.
        await page.locator(".more-actions summary").click()
        async with page.expect_download() as export_info:
            await page.get_by_role("button", name="Back up directory", exact=True).click()
        exported = await export_info.value
        backup_path = OUT / "generic-test-backup.json"
        await exported.save_as(backup_path)
        import json
        exported_doc = json.loads(backup_path.read_text())
        assert exported_doc["panels"][0]["breakers"][0]["circuits"][0]["name"] == "Local unsaved edit"
        page.once("dialog", lambda dialog: dialog.accept())
        await page.locator(".more-actions summary").click()
        await page.get_by_role("button", name="Reload", exact=True).click()
        await page.get_by_role("button", name="Circuit 1: Other device saved edit", exact=True).wait_for()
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
        await page.get_by_role("heading", name="Label your circuits", exact=True).wait_for()
        await page.get_by_label("Circuit name", exact=True).first.fill("Workshop lights")
        await page.get_by_label("Amps", exact=True).first.fill("15")
        await page.get_by_role("button", name="Save labels", exact=True).click()
        await page.get_by_role("heading", name="Workshop subpanel", exact=True).wait_for()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        # Photos, device/entity mappings and whole-circuit monitoring share one workflow.
        await page.get_by_label("Panel", exact=True).select_option("main-panel")
        await page.get_by_role("button", name="Panel", exact=True).click()
        breaker = page.get_by_role("button", name="Circuit 1: Local unsaved edit", exact=True)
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
        await page.get_by_role("button", name="Save circuit", exact=True).click()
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
        await page.get_by_role("button", name="Save circuit", exact=True).click()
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
        fixture = media_bundle["document"]["panels"][0]["breakers"][0]["circuits"][0]["fixtures"][0]
        assert fixture["device_id"] == "sample-plug" and fixture["entity_id"] == "sensor.counter_plug_power"
        assert media_bundle["photos"][fixture["photo_id"]].startswith("/9j/")
        await page.evaluate("localStorage.removeItem('breakerboard-demo-photos-v1')")
        page.once("dialog", lambda dialog: dialog.accept())
        await page.locator('input[name="import"]').set_input_files(media_path)
        await page.get_by_role("status").filter(has_text="Backup imported").wait_for()
        await page.get_by_role("button", name="Save changes", exact=True).click()
        await page.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await viewer.reload()
        await viewer.get_by_role("button", name="Circuit 1: Local unsaved edit", exact=True).click()
        await viewer.wait_for_function("() => { const img=document.querySelector('breakerboard-panel').shadowRoot.querySelector('dialog img'); return img && img.complete && img.naturalWidth>0; }")
        assert await viewer.get_by_role("button", name="Counter plug power", exact=True).count() == 1
        assert await viewer.get_by_role("button", name="Add photo", exact=True).count() == 0
        # Monitoring can be removed without changing device/fixture documentation.
        await page.get_by_role("button", name="Panel", exact=True).click()
        await breaker.click()
        await page.get_by_label("Whole-circuit power sensor", exact=True).fill("")
        await page.get_by_label("Whole-circuit energy sensor", exact=True).fill("")
        await page.get_by_role("button", name="Save circuit", exact=True).click()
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
        # A fresh directory exercises real quad editing and area renaming end to end.
        physical_context = await browser.new_context(viewport={"width":390,"height":844},has_touch=True)
        physical = await physical_context.new_page()
        physical.on("pageerror", lambda err: errors.append(str(err)))
        await physical.goto(base)
        await physical.get_by_role("heading",name="Main panel",exact=True).wait_for()
        # An empty space opens the breaker editor. The drawing holds each circuit's name and amps.
        await physical.locator('[data-slot="20"]').click()
        form=physical.locator("#breaker-form")
        await form.get_by_role("radio",name="Quad",exact=False).check(force=True)
        # A populated draft handle outside a smaller shape must stay visible and editable.
        await form.get_by_label("Circuit name for 22B",exact=True).fill("Draft lower circuit")
        await form.get_by_label("Amps for 22B",exact=True).fill("15")
        await form.get_by_role("radio",name="Tandem",exact=False).click(force=True)
        await form.locator(".form-error").filter(has_text="outside the new breaker").wait_for()
        assert await form.get_by_label("Circuit name for 22B",exact=True).input_value()=="Draft lower circuit"
        await form.get_by_label("Circuit name for 22B",exact=True).fill("")
        await form.get_by_label("Amps for 22B",exact=True).fill("")
        await form.get_by_label("Circuit name for 20B",exact=True).fill("Test oven")
        await form.get_by_label("Amps for 20B",exact=True).fill("50")
        await form.get_by_text("Tie 20B and 22A",exact=False).click()
        assert await form.get_by_label("Circuit name for 20B/22A",exact=True).input_value()=="Test oven"
        assert await form.locator(".physical-handle [data-same]").inner_text()=="50"
        await form.get_by_text("Part number and notes",exact=True).click()
        await form.get_by_label("Part number",exact=True).fill("Q-TEST-50")
        assert await form.locator("input:visible:not([type=radio]):not([type=checkbox]),button:visible,select:visible,summary,.breaker-type,.checkbox").evaluate_all("e=>e.every(x=>x.offsetHeight>=44)")
        assert await physical.locator("dialog").evaluate("e=>e.scrollWidth<=e.clientWidth")
        await form.get_by_label("Amps for 20A",exact=True).fill("15")
        await form.get_by_role("button",name="Add breaker",exact=True).click()
        await form.locator(".form-error").filter(has_text="Enter what 20A powers").wait_for()
        await form.get_by_label("Amps for 20A",exact=True).fill("")
        await form.get_by_role("button",name="Add breaker",exact=True).click()
        await physical.get_by_role("button",name="Circuit 20B/22A: Test oven",exact=True).wait_for()
        # To scale: a quad handle is half a space, a tie joins the oven's handles, and every target is at least 44px.
        quad_body=physical.get_by_role("button",name="Quad breaker · spaces 20/22",exact=True)
        assert await quad_body.locator(".tie").count()==1
        assert await physical.locator(".physical-body,.circuit-button,.unmapped-handle").evaluate_all("e=>e.every(x=>x.offsetWidth>=44&&x.offsetHeight>=44)")
        await quad_body.click()
        assert await physical.get_by_label("Part number",exact=True).input_value()=="Q-TEST-50"
        await physical.get_by_role("button",name="Cancel",exact=True).click()
        await physical.get_by_role("button",name="Realistic look",exact=True).click()
        assert await physical.locator(".board.realistic").count()==1
        # The button that switches back must stay readable (WCAG AA) on its own surface.
        contrast=await physical.get_by_role("button",name="Theme look",exact=True).evaluate("""e => {
          const lum=c=>{const v=c.match(/[0-9.]+/g).slice(0,3).map(n=>{n/=255;return n<=.03928?n/12.92:((n+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];};
          const s=getComputedStyle(e),[x,y]=[lum(s.color),lum(s.backgroundColor)].sort((a,b)=>b-a);return (x+.05)/(y+.05);}""")
        assert contrast>=4.5,f"Theme look button contrast is {contrast:.1f}"
        await physical.get_by_role("button",name="Theme look",exact=True).click()
        await physical.locator("breakerboard-panel").evaluate("""e => {e.hass={...e._hass,areas:{kitchen:{name:"Kitchen"}}}}""")
        await physical.get_by_role("button",name="Circuit 1: Kitchen counter",exact=True).click()
        await physical.get_by_label("Home Assistant area",exact=True).first.select_option("kitchen")
        await physical.locator("details").filter(has=physical.get_by_text("Notes and checked date",exact=True)).evaluate("e=>e.open=true")
        await physical.get_by_role("button",name="I checked this today",exact=True).click()
        date=await physical.get_by_label("Mapping verified on (leave blank until checked)").input_value()
        await physical.get_by_role("button",name="Save circuit",exact=True).click()
        await physical.get_by_role("status").filter(has_text="Directory saved").wait_for()
        await physical.get_by_role("button",name="Circuit 1: Kitchen counter",exact=True).click()
        await physical.locator("breakerboard-panel").evaluate("""e => {e.hass={...e._hass,areas:{kitchen:{name:"New kitchen"},other:{name:"Kitchen"}}}}""")
        await physical.get_by_role("button",name="Save circuit",exact=True).click()
        await physical.get_by_role("status").filter(has_text="Directory saved").wait_for()
        restored=await physical.evaluate("""JSON.parse(localStorage.getItem('breakerboard-demo-v1'))""")
        linked=next(c for b in restored["panels"][0]["breakers"] for c in b["circuits"] if c["id"]=="c-1")
        assert linked["fixtures"][0]["area_id"]=="kitchen"
        assert linked["fixtures"][0]["room"]=="New kitchen"
        assert linked["verified"]==date
        await physical.get_by_role("button",name="Rooms",exact=True).click()
        await physical.get_by_role("heading",name="New kitchen",exact=False).wait_for()
        # Two tandems become a quad from the lower one, then split again with every circuit in place.
        await physical.get_by_role("button",name="Panel",exact=True).click()
        physical.on("dialog",lambda d: asyncio.ensure_future(d.accept()))
        for space in ("24","26"):
            await physical.locator(f'[data-slot="{space}"]').click()
            await form.get_by_role("radio",name="Tandem",exact=False).check(force=True)
            await form.get_by_label(f"Circuit name for {space}A",exact=True).fill(f"Half in {space}")
            await form.get_by_label(f"Amps for {space}A",exact=True).fill("15")
            await form.get_by_text("Part number and notes",exact=True).click()
            await form.get_by_label("Part number",exact=True).fill(f"PART-{space}")
            await form.get_by_label("Breaker notes",exact=True).fill(f"Hardware in {space}")
            await form.get_by_role("button",name="Add breaker",exact=True).click()
            await physical.get_by_role("button",name=f"Circuit {space}A: Half in {space}",exact=True).wait_for()
        await physical.get_by_role("button",name="Tandem breaker · space 26",exact=True).click()
        await form.get_by_label("Circuit name for 26A",exact=True).fill("Renamed half")
        await form.get_by_label("Part number",exact=True).fill("PART-26-UPDATED")
        await form.get_by_label("Breaker notes",exact=True).fill("Updated hardware in 26")
        await form.get_by_role("radio",name="Quad",exact=False).check(force=True)
        assert await form.get_by_label("Spaces",exact=True).locator("option").all_inner_texts()==["24/26","26/28"]
        await form.get_by_label("Spaces",exact=True).select_option("24")
        assert await form.get_by_label("Circuit name for 24A",exact=True).input_value()=="Half in 24"
        assert "The tandem breaker in space 24 becomes part of this one." in await form.locator(".breaker-changes").inner_text()
        # Going back to the saved type restores the saved breaker, and keeps what was typed.
        await form.get_by_role("radio",name="Tandem",exact=False).check(force=True)
        assert await form.get_by_role("heading",name="Tandem breaker · space 26",exact=True).count()==1
        assert await form.locator(".breaker-changes").inner_text()==""
        assert await form.get_by_label("Circuit name for 26A",exact=True).input_value()=="Renamed half"
        await form.get_by_role("radio",name="Quad",exact=False).check(force=True)
        await form.get_by_label("Spaces",exact=True).select_option("24")
        await form.get_by_role("button",name="Save breaker",exact=True).click()
        await physical.get_by_role("button",name="Quad breaker · spaces 24/26",exact=True).click()
        assert await form.get_by_label("Part number",exact=True).input_value()=="PART-26-UPDATED"
        notes=await form.get_by_label("Breaker notes",exact=True).input_value()
        assert "Updated hardware in 26" in notes and "Hardware in 24" in notes
        assert "Part number recorded in 24: PART-24" in notes
        assert notes.count("Hardware in 24")==1
        # Details save the breaker first, and the circuit form leads back to it.
        await form.get_by_label("Amps for 26A",exact=True).fill("20")
        await form.get_by_role("button",name="Details for 26A",exact=False).click()
        assert await physical.locator("#circuit-form").get_by_label("Circuit name",exact=True).input_value()=="Renamed half"
        await physical.get_by_role("button",name="Edit breaker",exact=True).click()
        assert await form.get_by_label("Amps for 26A",exact=True).input_value()=="20"
        await form.get_by_role("radio",name="Tandem",exact=False).check(force=True)
        await form.get_by_role("button",name="Save breaker",exact=True).click()
        await physical.get_by_role("status").filter(has_text="Directory saved").wait_for()
        for space,name in (("24","Half in 24"),("26","Renamed half")):
            assert await physical.get_by_role("button",name=f"Tandem breaker · space {space}",exact=True).count()==1
            assert await physical.get_by_role("button",name=f"Circuit {space}A: {name}",exact=True).count()==1
        # Same-name circuit records with differing ratings require confirmation and retain their history.
        await physical.locator('[data-slot="28"]').click()
        await form.get_by_role("radio",name="Quad",exact=False).check(force=True)
        for position,amps in (("28B","50"),("30A","40")):
            await form.get_by_label(f"Circuit name for {position}",exact=True).fill("Same oven")
            await form.get_by_label(f"Amps for {position}",exact=True).fill(amps)
        await form.get_by_role("button",name="Add breaker",exact=True).click()
        await physical.get_by_role("button",name="Quad breaker · spaces 28/30",exact=True).click()
        await form.get_by_text("Tie 28B and 30A",exact=False).click()
        await form.locator(".breaker-changes").filter(has_text="Different recorded ratings").wait_for()
        confirmations=[]
        physical.on("dialog",lambda d: confirmations.append(d.message))
        await form.get_by_role("button",name="Save breaker",exact=True).click()
        await physical.get_by_role("button",name="Circuit 28B/30A: Same oven",exact=True).wait_for()
        assert any("Different recorded amperage ratings" in msg and "50A" in msg and "40A" in msg for msg in confirmations)
        saved=await physical.evaluate("""JSON.parse(localStorage.getItem('breakerboard-demo-v1'))""")
        joined=next(c for b in saved["panels"][0]["breakers"] if b["slot"]==28 for c in b["circuits"] if c["handles"]==[1,2])
        assert "50A" in joined["notes"] and "40A" in joined["notes"] and joined["verified"]==""
        await physical_context.close()
        assert not errors, errors
        print("PASS: full directory workflows, guided mapping, printing, photo upload/export/restore, read-only photo viewing, device/entity mapping, native entity details and optional live circuit monitors")
        await browser.close()


asyncio.run(main())
