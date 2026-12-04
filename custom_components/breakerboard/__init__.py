"""A local, free electrical panel directory for Home Assistant."""

from pathlib import Path

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send
from homeassistant.helpers.storage import Store

try:  # Home Assistant migrated its schema library; support both APIs.
    import probatio as schema
except ImportError:
    import voluptuous as schema

from .const import DOMAIN, PANEL_PATH, SIGNAL_UPDATED, STATIC_URL, VERSION
from .model import DirectoryRepository, InvalidDirectory, RevisionConflict


async def async_setup(hass, config):
    """Register the static frontend and authenticated WebSocket API once."""
    hass.data[DOMAIN] = {"repository": None, "active": False}
    await hass.http.async_register_static_paths([
        StaticPathConfig(STATIC_URL, str(Path(__file__).parent / "frontend"), False)
    ])
    for handler in (ws_get, ws_save, ws_subscribe):
        websocket_api.async_register_command(hass, handler)
    return True


async def async_setup_entry(hass, entry):
    """Load shared storage and add a sidebar page automatically."""
    repository = DirectoryRepository(Store(hass, 1, f"{DOMAIN}.directory"))
    await repository.load()
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_PATH,
        webcomponent_name="breakerboard-panel",
        sidebar_title="BreakerBoard",
        sidebar_icon="mdi:home-lightning-bolt-outline",
        module_url=f"{STATIC_URL}/breakerboard.js?v={VERSION}",
        require_admin=False,
    )
    hass.data[DOMAIN].update(repository=repository, active=True)
    return True


async def async_unload_entry(hass, entry):
    """Remove the sidebar and disable the API; keep saved directories."""
    hass.data[DOMAIN]["active"] = False
    frontend.async_remove_panel(hass, PANEL_PATH)
    async_dispatcher_send(hass, SIGNAL_UPDATED, -1)
    return True


def _repository(hass, connection, msg):
    runtime = hass.data.get(DOMAIN, {})
    if not runtime.get("active"):
        connection.send_error(msg["id"], "not_loaded", "Add the BreakerBoard integration first.")
        return None
    return runtime["repository"]


@websocket_api.websocket_command({"type": f"{DOMAIN}/get"})
@websocket_api.async_response
async def ws_get(hass, connection, msg):
    """Authenticated household members can read the shared directory."""
    if (repository := _repository(hass, connection, msg)) is not None:
        connection.send_result(msg["id"], {
            "document": repository.read(), "can_edit": connection.user.is_admin
        })


@websocket_api.websocket_command({
    "type": f"{DOMAIN}/save", schema.Required("document"): dict,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save(hass, connection, msg):
    """Enforce edit permissions, full validation and optimistic concurrency."""
    if (repository := _repository(hass, connection, msg)) is None:
        return
    try:
        document = await repository.save(msg["document"])
    except InvalidDirectory as err:
        connection.send_error(msg["id"], "invalid_directory", str(err))
        return
    except RevisionConflict as err:
        connection.send_error(msg["id"], "conflict", str(err))
        return
    connection.send_result(msg["id"], {"document": document, "can_edit": True})
    async_dispatcher_send(hass, SIGNAL_UPDATED, document["revision"])


@websocket_api.websocket_command({"type": f"{DOMAIN}/subscribe"})
@callback
def ws_subscribe(hass, connection, msg):
    """Notify connected viewers when another device saves."""
    if _repository(hass, connection, msg) is None:
        return

    @callback
    def updated(revision):
        connection.send_event(msg["id"], {"revision": revision})

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(
        hass, SIGNAL_UPDATED, updated
    )
    connection.send_result(msg["id"])
    updated(hass.data[DOMAIN]["repository"].read()["revision"])
