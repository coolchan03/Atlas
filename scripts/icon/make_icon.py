"""Build the Atlas/Atlantis app icon derivatives for Android, iOS, Windows and web.

Run: python3 scripts/icon/make_icon.py
The master artwork is branding/atlantis-app-icon.png, a full-bleed render of
branding/atlantis-icon-fullbleed.svg, which is traced from Alex's artwork in
branding/source (see scripts/icon/trace/README.md). Platforms that mask icons
themselves (Android adaptive, iOS, maskable PWA) get the full-bleed square;
Windows and plain web icons get the rounded square from the artwork.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'branding' / 'atlantis-app-icon.png'
MASTER = Image.open(SOURCE).convert('RGBA')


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
    image.putalpha(mask)
    return image


# Android legacy launcher icons; API 26+ uses the matching vector adaptive icon.
for density, scale in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    size = round(48 * scale)
    out = ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / f'mipmap-{density}'
    masked(size, 'rounded').save(out / 'ic_launcher.png')
    masked(size, 'circle').save(out / 'ic_launcher_round.png')

masked(192, 'rounded').save(ROOT / 'android' / 'app' / 'src' / 'main' / 'res' / 'drawable' / 'splash_logo.png')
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

print('Built Atlantis icon derivatives from branding/atlantis-app-icon.png')
