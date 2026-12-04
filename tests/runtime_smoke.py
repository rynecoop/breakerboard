"""Run against an installed Home Assistant in an isolated temporary config.

Usage: python tests/runtime_smoke.py
Never points at a user's Home Assistant instance or config directory.
"""

import asyncio
from copy import deepcopy
import logging
from pathlib import Path
import shutil
import socket
import tempfile
import base64
from io import BytesIO

import aiohttp
from PIL import Image
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.bootstrap import async_from_config_dict
from homeassistant.core import HomeAssistant
from homeassistant import loader
from homeassistant.helpers import device_registry, entity_registry
from homeassistant.helpers.storage import Store
from unittest.mock import patch
import os

ROOT = Path(__file__).resolve().parents[1]


async def run():
    logging.basicConfig(level=logging.WARNING)
    with tempfile.TemporaryDirectory(prefix="breakerboard-ha-") as directory:
        target = Path(directory) / "custom_components" / "breakerboard"
        shutil.copytree(ROOT / "custom_components" / "breakerboard", target,
                        ignore=shutil.ignore_patterns("__pycache__"))
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        hass = HomeAssistant(directory)
        loader.async_setup(hass)
        try:
            configured = await async_from_config_dict({
                "homeassistant": {"latitude": 0, "longitude": 0, "elevation": 0,
                                  "time_zone": "UTC", "unit_system": "metric"},
                "http": {"server_host": "127.0.0.1", "server_port": port},
                "breakerboard": {},
            }, hass)
            assert configured is not None, "Home Assistant bootstrap failed"
            legacy = {"schema_version": 1, "revision": 0, "panels": [{"id": "legacy-panel", "name": "Legacy panel", "location": "",
                "spaces": 30, "main_amps": 0, "circuits": [{"id": "legacy-circuit", "slot": 1, "poles": 1, "tandem": "", "amps": 15,
                "name": "Original lights", "notes": "", "verified": "", "fixtures": [{"id": "legacy-fixture", "room": "Office", "name": "Original outlet", "kind": "outlet", "notes": ""}]}]}]}
            await Store(hass, 1, "breakerboard.directory").async_save(legacy)
            result = await hass.config_entries.flow.async_init("breakerboard", context={"source": "user"})
            assert result["type"] == "form", result
            result = await hass.config_entries.flow.async_configure(result["flow_id"], {})
            assert result["type"] == "create_entry", result
            entry = result["result"]
            await hass.async_block_till_done()
            assert hass.data["breakerboard"]["active"], entry.state
            duplicate = await hass.config_entries.flow.async_init("breakerboard", context={"source": "user"})
            assert duplicate["type"] == "abort" and duplicate["reason"] == "already_configured", duplicate
            await hass.async_start()
            admin = await hass.auth.async_create_user("Lab admin", group_ids=[GROUP_ID_ADMIN])
            viewer = await hass.auth.async_create_user("Lab viewer", group_ids=[GROUP_ID_USER])

            async def token(user):
                refresh = await hass.auth.async_create_refresh_token(user, client_id="http://localhost/breakerboard-lab")
                return hass.auth.async_create_access_token(refresh)

            async with aiohttp.ClientSession() as session:
                async def connect(user):
                    ws = await session.ws_connect(f"http://127.0.0.1:{port}/api/websocket")
                    assert (await ws.receive_json())["type"] == "auth_required"
                    await ws.send_json({"type": "auth", "access_token": await token(user)})
                    assert (await ws.receive_json())["type"] == "auth_ok"
                    return ws

                ws = await connect(admin)
                watch = await connect(viewer)
                await ws.send_json({"id": 1, "type": "breakerboard/get"})
                read = await ws.receive_json()
                assert read["success"] and read["result"]["can_edit"], read
                doc = read["result"]["document"]
                assert doc == legacy, "An existing pre-photo directory changed during setup"
                await watch.send_json({"id": 1, "type": "breakerboard/subscribe"})
                assert (await watch.receive_json())["success"]
                assert (await watch.receive_json())["event"]["revision"] == 0
                doc["panels"] = [{"id": "p-1", "name": "Lab panel", "location": "Test only",
                                  "spaces": 30, "main_amps": 200, "circuits": []}]
                await ws.send_json({"id": 2, "type": "breakerboard/save", "document": doc})
                saved = await ws.receive_json()
                assert saved["success"], saved
                event = await watch.receive_json()
                assert event["event"]["revision"] == 1, event
                await watch.send_json({"id": 2, "type": "breakerboard/save", "document": doc})
                denied = await watch.receive_json()
                assert not denied["success"] and denied["error"]["code"] == "unauthorized", denied
                await ws.send_json({"id": 3, "type": "breakerboard/save", "document": doc})
                conflict = await ws.receive_json()
                assert not conflict["success"] and conflict["error"]["code"] == "conflict", conflict
                broken = deepcopy(saved["result"]["document"])
                broken["panels"][0]["spaces"] = 3
                await ws.send_json({"id": 4, "type": "breakerboard/save", "document": broken})
                invalid = await ws.receive_json()
                assert not invalid["success"] and invalid["error"]["code"] == "invalid_directory", invalid
                device = device_registry.async_get(hass).async_get_or_create(config_entry_id=entry.entry_id,
                    identifiers={("breakerboard", "lab-plug")}, name="Lab smart plug")
                entity = entity_registry.async_get(hass).async_get_or_create("switch", "breakerboard", "lab-plug",
                    config_entry=entry, device_id=device.id, original_name="Lab smart plug")
                hass.states.async_set(entity.entity_id, "on", {"friendly_name": "Lab smart plug"})
                hass.states.async_set("sensor.lab_circuit_power", "123", {"device_class": "power", "unit_of_measurement": "W"})
                await ws.send_json({"id": 5, "type": "breakerboard/inventory"})
                inventory = await ws.receive_json()
                assert any(d["id"] == device.id for d in inventory["result"]["devices"]), inventory
                assert any(e["entity_id"] == entity.entity_id and e["device_id"] == device.id for e in inventory["result"]["entities"]), inventory
                await watch.send_json({"id": 3, "type": "breakerboard/inventory"})
                assert not (await watch.receive_json())["success"]
                image = Image.new("RGB", (64, 48), "gray")
                output = BytesIO(); image.save(output, format="JPEG")
                encoded = base64.b64encode(output.getvalue()).decode()
                await watch.send_json({"id": 4, "type": "breakerboard/photo/upload", "data": encoded})
                assert not (await watch.receive_json())["success"]
                await ws.send_json({"id": 6, "type": "breakerboard/photo/upload", "data": encoded})
                photo = await ws.receive_json()
                assert photo["success"], photo
                photo_id = photo["result"]["photo_id"]
                await ws.send_json({"id": 7, "type": "breakerboard/photo/get", "photo_id": photo_id})
                canonical = await ws.receive_json()
                assert canonical["success"], canonical
                await watch.send_json({"id": 5, "type": "breakerboard/photo/get", "photo_id": photo_id})
                assert not (await watch.receive_json())["success"], "Unattached photos must not be visible to viewers"
                enhanced = deepcopy(saved["result"]["document"])
                enhanced["panels"][0]["circuits"] = [{"id": "photo-circuit", "slot": 1, "poles": 1, "tandem": "", "amps": 15,
                    "name": "Photo circuit", "notes": "", "verified": "", "power_entity_id": "sensor.lab_circuit_power", "fixtures": [
                    {"id": "photo-fixture", "room": "Office", "name": "Desk plug", "kind": "outlet", "notes": "",
                     "device_id": device.id, "entity_id": entity.entity_id, "photo_id": photo_id}]}]
                await ws.send_json({"id": 8, "type": "breakerboard/save", "document": enhanced})
                enhanced_saved = await ws.receive_json()
                assert enhanced_saved["success"], enhanced_saved
                assert (await watch.receive_json())["event"]["revision"] == 2
                await watch.send_json({"id": 6, "type": "breakerboard/photo/get", "photo_id": photo_id})
                visible = await watch.receive_json()
                assert visible["success"] and visible["result"]["data"] == canonical["result"]["data"]
                missing = deepcopy(enhanced_saved["result"]["document"])
                missing["panels"][0]["circuits"][0]["fixtures"][0]["photo_id"] = "a" * 64
                await ws.send_json({"id": 9, "type": "breakerboard/save", "document": missing})
                rejected = await ws.receive_json()
                assert not rejected["success"] and rejected["error"]["code"] == "invalid_directory", rejected
                await ws.send_json({"id": 10, "type": "breakerboard/photo/upload", "expected_id": photo_id, "data": "YWJj"})
                assert not (await ws.receive_json())["success"], "Corrupt backup photos must be rejected"
                asset = Path(directory) / ".storage" / "breakerboard_photos" / f"{photo_id}.jpg"
                assert asset.exists() and not (Path(directory) / "www" / f"{photo_id}.jpg").exists()
                asset.unlink()  # Disposable lab fixture: simulate a restore onto another installation.
                await ws.send_json({"id": 11, "type": "breakerboard/photo/upload", "expected_id": photo_id, "data": canonical["result"]["data"]})
                restored = await ws.receive_json()
                assert restored["success"] and restored["result"]["photo_id"] == photo_id, restored
                async with session.get(f"http://127.0.0.1:{port}/breakerboard_static/breakerboard.js") as response:
                    assert response.status == 200, response.status
                    assert "breakerboard-panel" in await response.text()
                await ws.close()
                await watch.close()
            stored = hass.data["breakerboard"]["repository"].read()
            assert await hass.config_entries.async_unload(entry.entry_id)
            assert not hass.data["breakerboard"]["active"]
            assert await hass.config_entries.async_setup(entry.entry_id)
            assert hass.data["breakerboard"]["repository"].read() == stored
            assert hass.data["breakerboard"]["photos"].get(photo_id) == canonical["result"]["data"]
            print("PASS: live HA setup, legacy Store loading, authenticated photo upload/read/restore, viewer photo permissions, device/entity inventory, optional circuit monitors, save conflicts and persistence")
        finally:
            await hass.async_stop(force=True)


if os.environ.get("BREAKERBOARD_SANDBOX_NETWORK"):
    # OS adapter discovery and DNS resolution are mocked in restricted CI. The HA HTTP server,
    # authentication, WebSocket API, integration and disk store remain real.
    class LabResolver(aiohttp.ThreadedResolver):
        async def real_close(self):
            await self.close()

    with patch("ifaddr.get_adapters", return_value=[]), patch(
        "homeassistant.helpers.aiohttp_client._async_make_resolver",
        side_effect=lambda hass: LabResolver(),
    ):
        asyncio.run(run())
else:
    asyncio.run(run())
