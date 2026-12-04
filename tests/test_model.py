"""Regression checks for placements, hostile imports, and competing saves."""

import asyncio
from copy import deepcopy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("model", Path(__file__).resolve().parents[1] / "custom_components/breakerboard/model.py")
model = importlib.util.module_from_spec(spec)
spec.loader.exec_module(model)


def circuit(slot=1, **updates):
    value = {"id": f"c-{slot}", "slot": slot, "poles": 1, "tandem": "", "amps": 15,
             "name": "Lights", "notes": "", "verified": "", "fixtures": []}
    return value | updates


def document(*circuits):
    return {"schema_version": 1, "revision": 0, "panels": [{"id": "p-1", "name": "Main panel",
            "location": "Basement", "spaces": 30, "main_amps": 200, "circuits": list(circuits)}]}


class ModelTests(unittest.TestCase):
    def test_two_pole_uses_same_side(self):
        model.validate_document(document(circuit(2, poles=2), circuit(3)))
        with self.assertRaisesRegex(model.InvalidDirectory, "Overlapping"):
            model.validate_document(document(circuit(2, poles=2), circuit(4)))

    def test_tandem_halves_share_space(self):
        model.validate_document(document(circuit(29, tandem="A"), circuit(29, id="c-29-b", tandem="B")))
        with self.assertRaisesRegex(model.InvalidDirectory, "Overlapping"):
            model.validate_document(document(circuit(29, tandem="A"), circuit(29, id="c-29-full")))

    def test_bad_placements_and_input(self):
        for patch in ({"slot": 30, "poles": 2}, {"poles": 2, "tandem": "A"},
                      {"slot": True}, {"amps": 0}, {"amps": 20.5},
                      {"verified": "2026-02-30"}, {"verified": "20261201"},
                      {"name": " "}, {"name": "x" * 201}, {"extra": "unexpected"}):
            with self.subTest(patch=patch), self.assertRaises(model.InvalidDirectory):
                model.validate_document(document(circuit(**patch)))

    def test_duplicate_ids_across_panels(self):
        value = document(circuit())
        value["panels"].append(deepcopy(value["panels"][0]) | {"id": "second"})
        with self.assertRaisesRegex(model.InvalidDirectory, "Duplicate"):
            model.validate_document(value)

    def test_invalid_fixture_and_immutable_input(self):
        value = document(circuit(fixtures=[{"id": "f-1", "room": "Kitchen", "name": "North outlet", "kind": "outlet", "notes": ""}]))
        result = model.validate_document(value)
        result["panels"][0]["name"] = "Changed"
        self.assertEqual(value["panels"][0]["name"], "Main panel")
        value["panels"][0]["circuits"][0]["fixtures"][0]["room"] = ""
        with self.assertRaises(model.InvalidDirectory):
            model.validate_document(value)

    def test_invalid_schema_does_not_become_empty_directory(self):
        for value in (None, [], {"schema_version": 99, "revision": 0, "panels": []}):
            with self.assertRaises(model.InvalidDirectory):
                model.validate_document(value)

    def test_optional_device_entity_photo_and_monitor_fields(self):
        fixture = {"id": "f-1", "room": "Office", "name": "Desk plug", "kind": "outlet", "notes": "",
                   "device_id": "device-1", "entity_id": "switch.desk", "photo_id": "a" * 64}
        value = document(circuit(fixtures=[fixture], power_entity_id="sensor.circuit_w", energy_entity_id="sensor.circuit_kwh"))
        self.assertEqual(model.validate_document(value), value)
        self.assertEqual(model.referenced_photos(value), {"a" * 64})
        for field, invalid in (("photo_id", "../../private"), ("entity_id", "javascript:bad"), ("device_id", "path/to/device")):
            broken = deepcopy(value)
            broken["panels"][0]["circuits"][0]["fixtures"][0][field] = invalid
            with self.assertRaises(model.InvalidDirectory):
                model.validate_document(broken)
        with self.assertRaises(model.InvalidDirectory):
            model.validate_document(document(circuit(power_entity_id="switch.desk")))


class MemoryStore:
    def __init__(self):
        self.value = None
        self.fail = False

    async def async_load(self):
        return deepcopy(self.value)

    async def async_save(self, value):
        await asyncio.sleep(0)
        if self.fail:
            raise OSError("Disk full")
        self.value = deepcopy(value)


class RepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.store = MemoryStore()
        self.repo = model.DirectoryRepository(self.store)
        await self.repo.load()

    async def test_concurrent_clients_only_one_wins(self):
        results = await asyncio.gather(self.repo.save(document(circuit())), self.repo.save(document(circuit(2))), return_exceptions=True)
        self.assertEqual(sum(isinstance(x, model.RevisionConflict) for x in results), 1)
        self.assertEqual(self.repo.read()["revision"], 1)
        self.assertEqual(self.store.value, self.repo.read())

    async def test_failed_disk_save_preserves_memory(self):
        self.store.fail = True
        with self.assertRaises(OSError):
            await self.repo.save(document(circuit()))
        self.assertEqual(self.repo.read(), model.empty_document())

    async def test_restart_retains_saved_data(self):
        await self.repo.save(document(circuit(notes="North outlet")))
        restarted = model.DirectoryRepository(self.store)
        await restarted.load()
        self.assertEqual(restarted.read(), self.repo.read())

    async def test_broken_storage_is_not_silently_replaced(self):
        self.store.value = {"bad": "data"}
        with self.assertRaises(model.InvalidDirectory):
            await self.repo.load()
        self.assertEqual(self.store.value, {"bad": "data"})


if __name__ == "__main__":
    unittest.main()
