"""Photo privacy, portable restores, file integrity and reference validation."""

import base64
import hashlib
from io import BytesIO
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from PIL import Image

package = types.ModuleType("breakerboard_photo_tests")
package.__path__ = [str(Path(__file__).resolve().parents[1] / "custom_components/breakerboard")]
sys.modules[package.__name__] = package
from breakerboard_photo_tests.photos import PhotoStore, normalize_photo, InvalidDirectory  # noqa: E402


def image_data(color="red", size=(80, 50), metadata=False):
    image = Image.new("RGB", size, color)
    output = BytesIO()
    exif = Image.Exif()
    if metadata:
        exif[270] = "Private test description"
        exif[274] = 6
    image.save(output, format="JPEG", exif=exif)
    return base64.b64encode(output.getvalue()).decode()


class PhotoTests(unittest.TestCase):
    def test_upload_strips_metadata_and_applies_orientation(self):
        raw = normalize_photo(image_data(metadata=True))
        with Image.open(BytesIO(raw)) as image:
            self.assertEqual(image.format, "JPEG")
            self.assertEqual(image.size, (50, 80))
            self.assertFalse(image.getexif())

    def test_oversized_pixel_count_and_non_image_are_rejected(self):
        with patch("breakerboard_photo_tests.photos.MAX_PIXELS", 10):
            with self.assertRaises(InvalidDirectory):
                normalize_photo(image_data())
        for data in ("", "not base64!", base64.b64encode(b"<svg onload='bad'/>").decode()):
            with self.subTest(data=data), self.assertRaises(InvalidDirectory):
                normalize_photo(data)

    def test_photo_is_resized_and_new_upload_deduplicates(self):
        with tempfile.TemporaryDirectory() as root:
            store = PhotoStore(root)
            original = image_data(size=(1600, 900))
            photo_id = store.put(original)
            self.assertEqual(store.put(original), photo_id)
            self.assertEqual(len(list(Path(root).glob("*.jpg"))), 1)
            with Image.open(BytesIO(base64.b64decode(store.get(photo_id)))) as image:
                self.assertLessEqual(max(image.size), 1280)

    def test_exported_jpeg_restores_with_same_id(self):
        with tempfile.TemporaryDirectory() as first, tempfile.TemporaryDirectory() as second:
            source, destination = PhotoStore(first), PhotoStore(second)
            photo_id = source.put(image_data())
            self.assertEqual(destination.put(source.get(photo_id), photo_id), photo_id)
            self.assertEqual(source.get(photo_id), destination.get(photo_id))

    def test_tampered_backup_and_metadata_restore_are_rejected(self):
        with tempfile.TemporaryDirectory() as root:
            store = PhotoStore(root)
            photo_id = store.put(image_data())
            with self.assertRaises(InvalidDirectory):
                store.put(image_data("blue"), photo_id)
            metadata = image_data(metadata=True)
            expected = hashlib.sha256(base64.b64decode(metadata)).hexdigest()
            with self.assertRaises(InvalidDirectory):
                store.put(metadata, expected)

    def test_paths_are_never_accepted_and_modified_files_fail(self):
        with tempfile.TemporaryDirectory() as root:
            store = PhotoStore(root)
            for key in ("../secret", "/etc/passwd", "a" * 63):
                with self.assertRaises(InvalidDirectory):
                    store.get(key)
            photo_id = store.put(image_data())
            (Path(root) / f"{photo_id}.jpg").write_bytes(b"damaged")
            with self.assertRaisesRegex(InvalidDirectory, "damaged"):
                store.get(photo_id)

    def test_failed_atomic_write_does_not_leave_an_asset_or_temp_file(self):
        with tempfile.TemporaryDirectory() as root:
            store = PhotoStore(root)
            with patch("breakerboard_photo_tests.photos.os.replace", side_effect=OSError("Disk full")):
                with self.assertRaises(OSError):
                    store.put(image_data())
            self.assertEqual(list(Path(root).iterdir()), [])

    def test_missing_references_fail_before_directory_save(self):
        with tempfile.TemporaryDirectory() as root:
            store = PhotoStore(root)
            document = {"panels": [{"circuits": [{"fixtures": [{"photo_id": "a" * 64}]}]}]}
            with self.assertRaisesRegex(InvalidDirectory, "missing"):
                store.require_references(document)


if __name__ == "__main__":
    unittest.main()
