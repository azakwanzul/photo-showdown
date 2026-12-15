#!/usr/bin/env python3
"""Run after adding or removing pictures in photos/ (needs: pip3 install pillow cryptography).

Writes small, encrypted copies without location data to web/, and the list in photos.js.
The key is kept in secret-key.txt and is part of the link you send to friends.
Changing the photos starts a new contest: links with votes from before stop counting.
"""
import hashlib
import io
import os
import secrets
import shutil
import string
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent
TYPES = {".jpg", ".jpeg", ".png", ".webp"}
SITE = "https://azakwanzul.github.io/photo-showdown/"

# The same key is reused, so the link keeps working after a photo change
key_file = ROOT / "secret-key.txt"
if not key_file.exists():
    key_file.write_text("".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(24)))
    key_file.chmod(0o600)
key = key_file.read_text().strip()
cipher = AESGCM(hashlib.sha256(key.encode()).digest())

files = sorted(p for p in (ROOT / "photos").iterdir() if p.suffix.lower() in TYPES)
if not 3 <= len(files) <= 62:
    raise SystemExit(f"Need 3 to 62 photos, found {len(files)}")

new = ROOT / "web.new"
shutil.rmtree(new, ignore_errors=True)
new.mkdir()
digest = hashlib.sha256()
for number, file in enumerate(files, 1):
    digest.update(file.read_bytes())
    with Image.open(file) as source:
        image = ImageOps.exif_transpose(source)
        profile = image.info.get("icc_profile")
        image = image.convert("RGB")
    for size, name in ((1200, f"{number}.bin"), (240, f"{number}-small.bin")):
        copy = image.copy()
        copy.thumbnail((size, size), Image.LANCZOS)
        data = io.BytesIO()
        copy.save(data, "WEBP", quality=82, method=6, exif=b"", icc_profile=profile)
        nonce = os.urandom(12)
        (new / name).write_bytes(nonce + cipher.encrypt(nonce, data.getvalue(), None))

# Mixed with the key, so the id says nothing about the photos
digest.update(key.encode())
set_id = digest.hexdigest()[:6]
shutil.rmtree(ROOT / "web", ignore_errors=True)
new.rename(ROOT / "web")
(ROOT / "photos.js").write_text(
    "// Written by update_photos.py\n"
    f'const PHOTOS = {{ set: "{set_id}", count: {len(files)} }};\n'
)
print(f"{len(files)} photos ready. Link for friends:\n{SITE}#k={key}")
