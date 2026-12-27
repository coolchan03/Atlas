"""Build the Atlantis app icon derivatives for Android, iOS, Windows and web.

Run: python3 scripts/icon/make_icon.py
The master artwork is the supplied icon picture in branding/source/atlantis-filled-rounded.jpg
(the navy rounded square with the silver temple-column A and scallop shell). The script strips
the white margin around the rounded square, crops just inside its corners for a full-bleed
master, and writes branding/atlantis-app-icon.png. Every platform size is built from that
master. Platforms that mask icons themselves (Android adaptive, iOS, maskable PWA) get the
full-bleed square; Windows and plain web icons get the rounded square from the artwork.
"""
import base64
import io
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'branding' / 'source' / 'atlantis-filled-rounded.jpg'
MASTER_PATH = ROOT / 'branding' / 'atlantis-app-icon.png'

# The source picture is a navy tile on white. Find the tile, then crop inside its rounded corners
# so the full-bleed master has navy in every corner and no white fringe.
_picture = Image.open(SOURCE).convert('RGB')
_w, _h = _picture.size
_px = _picture.load()
_min_x, _min_y, _max_x, _max_y = _w, _h, 0, 0
for _y in range(0, _h, 2):
    for _x in range(0, _w, 2):
        _r, _g, _b = _px[_x, _y]
        if not (_r > 235 and _g > 235 and _b > 235):
            _min_x = min(_min_x, _x)
            _min_y = min(_min_y, _y)
            _max_x = max(_max_x, _x)
            _max_y = max(_max_y, _y)
_tile = _picture.crop((_min_x, _min_y, _max_x + 1, _max_y + 1))
_inset = max(1, round(_tile.size[0] * 0.055))  # inside the rounded corners (radius is about 13%)
MASTER = _tile.crop((_inset, _inset, _tile.size[0] - _inset, _tile.size[1] - _inset)).resize((1254, 1254), Image.Resampling.LANCZOS)
MASTER.save(MASTER_PATH)


def square(size: int) -> Image.Image:
    return MASTER.resize((size, size), Image.Resampling.LANCZOS)


def masked(size: int, shape: str) -> Image.Image:
    image = square(size)
    mask = Image.new('L', (size, size), 0)
    draw = ImageDraw.Draw(mask)
    if shape == 'circle':
        draw.ellipse((0, 0, size - 1, size - 1), fill=255)
    else:
        draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=round(size * 0.22), fill=255)
    image = image.convert('RGBA')
    image.putalpha(mask)
    return image


# Android legacy launcher icons; API 26+ uses the adaptive icon below.
for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    size = round(48 * scale)
    out = ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / f'mipmap-{density}'
    masked(size, 'rounded').save(out / 'ic_launcher.png')
    masked(size, 'circle').save(out / 'ic_launcher_round.png')

# Adaptive icon foreground: the icon picture scaled so the whole mark sits inside the safe zone
# of the 108dp adaptive canvas, centred on transparency over the navy background layer.
for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    canvas = round(108 * scale)
    inner = round(82 * scale)
    foreground = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
    foreground.alpha_composite(square(inner).convert('RGBA'), ((canvas - inner) // 2, (canvas - inner) // 2))
    out = ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / f'drawable-{density}'
    out.mkdir(parents=True, exist_ok=True)
    foreground.save(out / 'ic_launcher_foreground.png')

splash = masked(192, 'rounded')
splash.save(ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / 'drawable' / 'splash_logo.png')
square(512).save(ROOT / 'src' / 'assets' / 'logo.png')

# iOS app icon catalog and About-screen logo.
ios_icons = ROOT / 'ios' / 'OffgridMobile' / 'Images.xcassets' / 'AppIcon.appiconset'
for size in (40, 58, 60, 80, 87, 120, 180, 1024):
    square(size).save(ios_icons / f'icon-{size}.png')
ios_logo = ROOT / 'ios' / 'OffgridMobile' / 'Images.xcassets' / 'Logo.imageset'
for name, size in (('logo.png', 512), ('logo@2x.png', 1024), ('logo@3x.png', 1536)):
    square(size).save(ios_logo / name)

# Desktop shell, Windows taskbar/tray, and installed PWA icons.
desktop_build = ROOT / 'desktop' / 'build'
masked(512, 'rounded').save(desktop_build / 'icon.png')
masked(256, 'rounded').save(desktop_build / 'icon.ico', format='ICO', sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
web_icons = ROOT / 'web' / 'public' / 'icons'
for size in (48, 72, 96, 128, 144, 152, 192, 256, 384, 512):
    masked(size, 'rounded').save(web_icons / f'icon-{size}.png')
for size in (192, 512):
    square(size).save(web_icons / f'maskable-{size}.png')
square(180).save(web_icons / 'apple-touch-icon.png')
# Favicon: the same picture, embedded so browsers show the icon picture rather than the old traced vector.
favicon = masked(256, 'rounded')
buffer = io.BytesIO()
favicon.save(buffer, format='PNG')
encoded = base64.b64encode(buffer.getvalue()).decode('ascii')
(web_icons / 'icon.svg').write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">'
    f'<image width="256" height="256" href="data:image/png;base64,{encoded}"/></svg>\n',
    encoding='utf-8',
)

print('Built Atlantis icon derivatives from the supplied icon picture')
