"""Build the Shelly app icon derivatives for Android, iOS, Windows and web.

Run: python3 scripts/icon/make_icon.py
The master artwork is branding/shelly-app-icon.png: a full-bleed warm square with
Shelly, the pearl in an orange scallop shell, built from src/assets/shelly/mascot.png.
Platforms that mask icons themselves (Android adaptive, iOS, maskable PWA) get the
full-bleed square; Windows and plain web icons get the rounded square from the artwork.
"""
import base64
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'branding' / 'shelly-app-icon.png'
MASTER = Image.open(SOURCE).convert('RGBA')
MASCOT = Image.open(ROOT / 'src' / 'assets' / 'shelly' / 'mascot.png').convert('RGBA')
ANDROID_RES = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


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


def trim(image: Image.Image) -> Image.Image:
    box = image.getbbox()
    return image.crop(box) if box else image


def foreground(size: int) -> Image.Image:
    """Shelly centred in the adaptive-icon safe zone, on a transparent canvas."""
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    art = trim(MASCOT)
    limit = round(size * 0.62)
    art.thumbnail((limit, limit), Image.Resampling.LANCZOS)
    canvas.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
    return canvas


def monochrome(size: int) -> Image.Image:
    """The same silhouette in white, so Android themed icons tint the shell and pearl."""
    art = foreground(size)
    alpha = art.getchannel('A')
    solid = Image.new('RGBA', (size, size), (255, 255, 255, 255))
    solid.putalpha(alpha)
    return solid


# Android legacy launcher icons and the adaptive-icon layers (API 26+).
for density, scale in DENSITIES.items():
    size = round(48 * scale)
    out = ANDROID_RES / f'mipmap-{density}'
    masked(size, 'rounded').save(out / 'ic_launcher.png')
    masked(size, 'circle').save(out / 'ic_launcher_round.png')
    layer_dir = ANDROID_RES / f'drawable-{density}'
    layer_dir.mkdir(parents=True, exist_ok=True)
    adaptive_size = round(108 * scale)
    foreground(adaptive_size).save(layer_dir / 'ic_launcher_foreground.png')
    monochrome(adaptive_size).save(layer_dir / 'ic_launcher_monochrome.png')

masked(192, 'rounded').save(ANDROID_RES / 'drawable' / 'splash_logo.png')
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

# The SVG favicon embeds the 512 rounded PNG so every browser shows the same Shelly icon.
icon_bytes = (web_icons / 'icon-512.png').read_bytes()
encoded = base64.b64encode(icon_bytes).decode('ascii')
(web_icons / 'icon.svg').write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">'
    f'<image width="512" height="512" href="data:image/png;base64,{encoded}"/></svg>\n',
    encoding='utf-8',
)

print('Built Shelly icon derivatives from branding/shelly-app-icon.png')
