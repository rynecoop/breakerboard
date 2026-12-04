"""Strict, dependency-free directory validation and atomic revision handling."""

from __future__ import annotations

import asyncio
from copy import deepcopy
from datetime import date
import json
import re

MAX_BYTES = 2_000_000
ID = re.compile(r"^[a-zA-Z0-9_-]{1,64}$")
ENTITY_ID = re.compile(r"^[a-z_][a-z0-9_]*\.[a-z0-9_]+$")
PHOTO_ID = re.compile(r"^[0-9a-f]{64}$")
KINDS = {"outlet", "light", "switch", "appliance", "equipment", "other"}


class InvalidDirectory(ValueError):
    """A document cannot be stored."""


class RevisionConflict(ValueError):
    """Another client saved first."""


def empty_document():
    return {"schema_version": 1, "revision": 0, "panels": []}


def _check(ok, message):
    if not ok:
        raise InvalidDirectory(message)


def _keys(value, required, optional=()):
    _check(isinstance(value, dict), "Expected an object")
    _check(set(required) <= value.keys(), "Missing required fields")
    _check(value.keys() <= set(required) | set(optional), "Unknown fields")


def _text(value, field, maximum=200, required=False):
    _check(isinstance(value, str), f"{field} must be text")
    _check(len(value) <= maximum, f"{field} is too long")
    _check(not required or bool(value.strip()), f"{field} is required")
    return value


def _int(value, field, minimum, maximum):
    _check(type(value) is int and minimum <= value <= maximum,
           f"{field} must be {minimum}–{maximum}")


def validate_document(document):
    """Validate every field, placement, date and ID; return a detached copy."""
    _keys(document, {"schema_version", "revision", "panels"})
    _check(type(document["schema_version"]) is int and document["schema_version"] == 1,
           "Unsupported directory version")
    _int(document["revision"], "Revision", 0, 2**53 - 1)
    _check(isinstance(document["panels"], list) and len(document["panels"]) <= 50,
           "Use at most 50 panels")
    ids = set()

    def identifier(value):
        _check(isinstance(value, str) and ID.fullmatch(value) is not None,
               "Invalid record ID")
        _check(value not in ids, "Duplicate record ID")
        ids.add(value)

    for panel in document["panels"]:
        _keys(panel, {"id", "name", "location", "spaces", "main_amps", "circuits"})
        identifier(panel["id"])
        _text(panel["name"], "Panel name", required=True)
        _text(panel["location"], "Location")
        _int(panel["spaces"], "Panel spaces", 2, 120)
        _check(panel["spaces"] % 2 == 0, "Panel spaces must be even")
        _int(panel["main_amps"], "Main rating", 0, 2000)
        _check(isinstance(panel["circuits"], list)
               and len(panel["circuits"]) <= 240, "Too many circuits")
        occupied = {}
        for circuit in panel["circuits"]:
            _keys(circuit, {"id", "slot", "poles", "tandem", "amps", "name",
                            "notes", "verified", "fixtures"}, {"power_entity_id", "energy_entity_id"})
            for field in ("power_entity_id", "energy_entity_id"):
                if field in circuit:
                    _text(circuit[field], field, 255)
                    _check(not circuit[field] or (ENTITY_ID.fullmatch(circuit[field])
                           and circuit[field].startswith("sensor.")), "Circuit monitors must be sensor entity IDs")
            identifier(circuit["id"])
            _int(circuit["slot"], "Starting space", 1, panel["spaces"])
            _int(circuit["poles"], "Poles", 1, 3)
            _check(circuit["tandem"] in ("", "A", "B"), "Invalid tandem half")
            _check(not circuit["tandem"] or circuit["poles"] == 1,
                   "Tandem circuits occupy one space")
            _int(circuit["amps"], "Breaker rating", 1, 1200)
            _text(circuit["name"], "Circuit name", required=True)
            _text(circuit["notes"], "Circuit notes", 5000)
            _text(circuit["verified"], "Verification date", 10)
            if circuit["verified"]:
                try:
                    parsed = date.fromisoformat(circuit["verified"])
                except ValueError as err:
                    raise InvalidDirectory("Use a YYYY-MM-DD verification date") from err
                _check(parsed.isoformat() == circuit["verified"], "Invalid date format")
            for slot in range(circuit["slot"], circuit["slot"] + circuit["poles"] * 2, 2):
                _check(slot <= panel["spaces"], "Breaker extends past the panel")
                lanes = (circuit["tandem"],) if circuit["tandem"] else ("A", "B")
                for lane in lanes:
                    _check((slot, lane) not in occupied,
                           f"Overlapping breakers at space {slot}{lane}")
                    occupied[(slot, lane)] = circuit["id"]
            fixtures = circuit["fixtures"]
            _check(isinstance(fixtures, list) and len(fixtures) <= 300,
                   "Use at most 300 fixtures per circuit")
            for fixture in fixtures:
                _keys(fixture, {"id", "room", "name", "kind", "notes"},
                      {"device_id", "entity_id", "photo_id"})
                identifier(fixture["id"])
                _text(fixture["room"], "Room", required=True)
                _text(fixture["name"], "Fixture name", required=True)
                _check(isinstance(fixture["kind"], str) and fixture["kind"] in KINDS,
                       "Unknown fixture type")
                _text(fixture["notes"], "Fixture notes", 2000)
                for field, pattern, maximum in (("device_id", ID, 64), ("entity_id", ENTITY_ID, 255),
                                                ("photo_id", PHOTO_ID, 64)):
                    if field in fixture:
                        _text(fixture[field], field, maximum)
                        _check(not fixture[field] or pattern.fullmatch(fixture[field]) is not None,
                               f"Invalid {field}")
    try:
        size = len(json.dumps(document, ensure_ascii=False, allow_nan=False).encode())
    except (TypeError, ValueError) as err:
        raise InvalidDirectory("Directory is not valid JSON") from err
    _check(size <= MAX_BYTES, "Directory exceeds the 2 MB limit")
    return deepcopy(document)


def referenced_photos(document):
    """Only IDs, never paths or public image URLs, belong in the directory."""
    return {f["photo_id"] for p in document["panels"] for c in p["circuits"]
            for f in c["fixtures"] if f.get("photo_id")}


class DirectoryRepository:
    """Serialize competing saves and publish memory only after disk succeeds."""

    def __init__(self, store):
        self.store = store
        self.document = empty_document()
        self.lock = asyncio.Lock()

    async def load(self):
        saved = await self.store.async_load()
        self.document = validate_document(saved) if saved is not None else empty_document()

    def read(self):
        return deepcopy(self.document)

    async def save(self, candidate):
        candidate = validate_document(candidate)
        async with self.lock:
            if candidate["revision"] != self.document["revision"]:
                raise RevisionConflict("Someone else saved changes. Export your work, then reload.")
            candidate["revision"] += 1
            await self.store.async_save(candidate)
            self.document = candidate
            return self.read()
