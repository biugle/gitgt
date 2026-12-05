"""Add high-DPI ICO frames after `tauri icon`; Pillow is a development-only tool."""
import io
import struct
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
icons = root / "src-tauri" / "icons"
path = icons / "icon.ico"
raw = path.read_bytes()
reserved, kind, count = struct.unpack_from("<HHH", raw)
if reserved != 0 or kind != 1:
    raise ValueError("Invalid ICO")
frames = {}
for index in range(count):
    width, height, _, _, _, _, length, offset = struct.unpack_from("<BBBBHHII", raw, 6 + index * 16)
    if width != height or offset + length > len(raw):
        raise ValueError("Invalid ICO frame")
    frames[width or 256] = raw[offset:offset + length]
source = Image.open(icons / "128x128@2x.png").convert("RGBA")
for size in (20, 40, 56, 72, 80, 88, 96, 104, 112, 120, 128, 192):
    image = source.resize((size, size), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", compress_level=9)
    frames[size] = buffer.getvalue()
offset = 6 + 16 * len(frames)
directory = bytearray(struct.pack("<HHH", 0, 1, len(frames)))
payload = bytearray()
for size, data in sorted(frames.items()):
    directory.extend(struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(data), offset))
    payload.extend(data)
    offset += len(data)
path.write_bytes(directory + payload)
print("ICO sizes:", ", ".join(map(str, sorted(frames))))
