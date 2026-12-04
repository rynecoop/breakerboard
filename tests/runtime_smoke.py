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

import aiohttp
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.bootstrap import async_from_config_dict
from homeassistant.core import HomeAssistant
from homeassistant import loader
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
            print("PASS: live Home Assistant config flow, singleton, sidebar registration, HTTP assets, admin/viewer WebSocket permissions, notifications, validation, revision conflict, Store persistence and unload/reload")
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
