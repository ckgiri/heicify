"""Draws the test photos in test/fixtures. Needs: pip install pillow pillow-heif"""
from pathlib import Path

import pillow_heif
from PIL import Image, ImageCms

OUT = Path(__file__).resolve().parent.parent / "test" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)

# Three stripes on the left, one color on the right: every rotation and mirroring looks different.
ORANGE, TEAL, PURPLE, GRAY = (230, 120, 20), (20, 150, 140), (120, 40, 170), (200, 200, 200)
flag = Image.new("RGB", (160, 96), GRAY)
for i, color in enumerate((ORANGE, TEAL, PURPLE)):
    flag.paste(color, (0, i * 32, 80, i * 32 + 32))


def save(name, image, **info):
    image = image.copy()
    image.info.update(info)
    pillow_heif.from_pillow(image).save(OUT / name, quality=90)


save("flag.heic", flag)

# Stands in for the Display P3 profile of a phone. Its content does not matter for the tests.
save("profile.heic", flag, icc_profile=ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes())

# Stored on its side, with a box that tells viewers to turn it. pillow-heif turns the pixels for orientation 6
# and writes the box as well, so this starts upside down to end upright.
exif = Image.Exif()
exif[0x0112] = 6
save("turned.heic", flag.rotate(180), exif=exif.tobytes())

glass = flag.convert("RGBA")
glass.putalpha(Image.new("L", flag.size, 255))
glass.paste((*ORANGE, 0), (80, 0, 160, 96))
save("glass.heic", glass)

album = pillow_heif.HeifFile()
for size, color in (((64, 64), ORANGE), ((80, 64), TEAL), ((96, 64), PURPLE)):
    album.add_frombytes("RGB", size, Image.new("RGB", size, color).tobytes())
album.save(OUT / "album.heic", quality=90, primary_index=1)

for path in sorted(OUT.iterdir()):
    print(path.name, path.stat().st_size)
