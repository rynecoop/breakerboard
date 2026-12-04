"""Private, immutable JPEG assets stored alongside Home Assistant's local data."""

import base64
import binascii
import hashlib
from io import BytesIO
import os
from pathlib import Path
import tempfile
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError

from .model import PHOTO_ID, InvalidDirectory, referenced_photos

MAX_INPUT = 1_500_000
MAX_PHOTO = 524_288
MAX_EDGE = 1280
MAX_PIXELS = 20_000_000


def decode_photo(data):
    if not isinstance(data, str) or len(data) > MAX_INPUT * 4 // 3 + 8:
        raise InvalidDirectory("Photo upload is too large")
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error) as err:
        raise InvalidDirectory("Photo is not valid base64") from err
    if not raw or len(raw) > MAX_INPUT:
        raise InvalidDirectory("Photo upload is empty or too large")
    return raw


def normalize_photo(data, expected_id=None):
    """Decode, rotate and re-encode uploads; strip metadata before storing."""
    raw = decode_photo(data)
    if expected_id is not None and (not isinstance(expected_id, str)
            or not PHOTO_ID.fullmatch(expected_id)
            or hashlib.sha256(raw).hexdigest() != expected_id):
        raise InvalidDirectory("Backup photo does not match its ID")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw)) as original:
                if original.format not in {"JPEG", "PNG", "WEBP"} or getattr(original, "n_frames", 1) != 1:
                    raise InvalidDirectory("Use a still JPEG, PNG or WebP photo")
                if original.width * original.height > MAX_PIXELS:
                    raise InvalidDirectory("Photo dimensions are too large")
                if expected_id is not None:
                    if (original.format != "JPEG" or max(original.size) > MAX_EDGE
                            or len(raw) > MAX_PHOTO or original.getexif()
                            or set(original.info) - {"jfif", "jfif_version", "jfif_unit", "jfif_density", "dpi"}):
                        raise InvalidDirectory("Backup photo is not a normalized BreakerBoard JPEG")
                    original.load()
                    return raw
                image = ImageOps.exif_transpose(original)
                image.thumbnail((MAX_EDGE, MAX_EDGE))
                rgba = image.convert("RGBA")
                clean = Image.new("RGB", rgba.size, "white")
                clean.paste(rgba, mask=rgba.getchannel("A"))
                for edge, quality in ((1280, 82), (960, 72), (640, 65)):
                    clean.thumbnail((edge, edge))
                    output = BytesIO()
                    clean.save(output, format="JPEG", quality=quality, optimize=True)
                    if len(output.getvalue()) <= MAX_PHOTO:
                        return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError,
            Image.DecompressionBombWarning) as err:
        raise InvalidDirectory("Cannot read this photo; use JPEG, PNG or WebP") from err
    raise InvalidDirectory("Photo cannot be reduced to the storage limit")


class PhotoStore:
    """Content-addressed files; all calls run in Home Assistant's executor."""

    def __init__(self, directory):
        self.directory = Path(directory)

    def _path(self, photo_id):
        if not isinstance(photo_id, str) or not PHOTO_ID.fullmatch(photo_id):
            raise InvalidDirectory("Invalid photo ID")
        return self.directory / f"{photo_id}.jpg"

    def put(self, data, expected_id=None):
        raw = normalize_photo(data, expected_id)
        photo_id = hashlib.sha256(raw).hexdigest()
        target = self._path(photo_id)
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        if target.is_file() and target.stat().st_size == len(raw) and target.read_bytes() == raw:
            return photo_id
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=self.directory, delete=False) as handle:
                temporary = Path(handle.name)
                handle.write(raw)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, target)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
        return photo_id

    def get(self, photo_id):
        path = self._path(photo_id)
        try:
            if path.stat().st_size > MAX_PHOTO:
                raise InvalidDirectory("Stored photo is damaged")
            raw = path.read_bytes()
        except FileNotFoundError as err:
            raise InvalidDirectory("Photo not found; restore it from a backup") from err
        if hashlib.sha256(raw).hexdigest() != photo_id:
            raise InvalidDirectory("Stored photo is damaged")
        return base64.b64encode(raw).decode("ascii")

    def require_references(self, document):
        for photo_id in referenced_photos(document):
            if not self._path(photo_id).is_file():
                raise InvalidDirectory("A linked photo is missing. Import its photo backup before saving.")
