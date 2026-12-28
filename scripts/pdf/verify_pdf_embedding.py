#!/usr/bin/env python3
"""Independent CI check for an exported PDF. Uses pypdf and poppler, not pdf-lib.

Walks every used font resource (including Type0 descendant fonts), confirms an embedded font
stream, extracts Unicode text, checks page order/final marker, checks text positions stay inside
the page, and renders the pages to prove drawing does not need source fonts installed.
"""
import json
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

from PIL import Image
from pypdf import PdfReader
from pypdf.generic import IndirectObject


def resolve(obj):
    return obj.get_object() if isinstance(obj, IndirectObject) else obj


def norm(text: str) -> str:
    text = unicodedata.normalize("NFKC", text or "")
    return re.sub(r"\s+", " ", text).strip()


def embedded_fonts(reader: PdfReader):
    faces = []
    seen = set()
    for page in reader.pages:
        resources = resolve(page.get("/Resources") or {})
        fonts = resolve(resources.get("/Font") or {})
        for name, raw in fonts.items():
            font = resolve(raw)
            candidates = []
            if str(font.get("/Subtype")) == "/Type0" and font.get("/DescendantFonts"):
                for descendant in resolve(font["/DescendantFonts"]):
                    candidates.append(resolve(descendant))
            else:
                candidates.append(font)
            for face in candidates:
                descriptor = resolve(face.get("/FontDescriptor") or {})
                streams = [resolve(descriptor.get(key)) for key in ("/FontFile", "/FontFile2", "/FontFile3") if descriptor.get(key)]
                size = 0
                for stream in streams:
                    data = stream.get_data() if hasattr(stream, "get_data") else b""
                    size += len(data)
                base = str(face.get("/BaseFont") or font.get("/BaseFont") or "")
                key = (base, size)
                if key in seen:
                    continue
                seen.add(key)
                faces.append({"name": base, "embedded": size > 0, "bytes": size, "resource": str(name), "page": reader.pages.index(page) + 1})
    return faces


def main() -> int:
    artifact_dir = Path(os.environ.get("ATLAS_PDF_ARTIFACT_DIR", "artifacts/pdf"))
    pdf_path = artifact_dir / "sample.pdf"
    manifest_path = artifact_dir / "manifest.json"
    if not pdf_path.exists() or not manifest_path.exists():
        print(f"Missing PDF or manifest in {artifact_dir}", file=sys.stderr)
        return 1
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    reader = PdfReader(str(pdf_path))
    errors = []

    if len(reader.pages) != int(manifest["pageCount"]):
        errors.append(f"page count {len(reader.pages)} != expected {manifest['pageCount']}")

    faces = embedded_fonts(reader)
    if not faces:
        errors.append("no font resources found")
    for face in faces:
        if not face["embedded"] or face["bytes"] <= 0:
            errors.append(f"font not embedded: {face}")
    if not any("PTSerif" in face["name"] for face in faces):
        errors.append("PT Serif face not found")
    print("fonts:", json.dumps(faces))

    page_texts = [page.extract_text() or "" for page in reader.pages]
    full = norm("\n".join(page_texts))
    expected = norm(manifest["expectedText"])
    if norm(full) != expected:
        errors.append("extracted Unicode text does not match the manifest text")
    cursor = 0
    for snippet in manifest.get("orderedSnippets", []):
        found = full.find(norm(snippet), cursor)
        if found < 0:
            errors.append(f"ordered snippet missing or out of order: {snippet!r}")
            break
        cursor = found + len(norm(snippet))
    final_marker = norm(manifest.get("finalMarker", ""))
    if final_marker and final_marker not in norm(page_texts[-1]):
        errors.append(f"final marker is not on the last page: {final_marker!r}")

    # Text positions must stay inside each page. This also proves line breaks were laid out as text items.
    line_starts = 0
    for index, page in enumerate(reader.pages):
        width = float(page.mediabox.width)
        height = float(page.mediabox.height)
        origins = []

        def visitor(text, cm, tm, _font, _size):
            if not text or not text.strip():
                return
            x = float(tm[4]) if tm else 0.0
            y = float(tm[5]) if tm else 0.0
            origins.append((x, y))
            if x < -1 or x > width + 1 or y < -1 or y > height + 1:
                errors.append(f"text outside page {index + 1}: ({x:.1f},{y:.1f}) page {width:.0f}x{height:.0f}")

        page.extract_text(visitor_text=visitor)
        if not origins:
            errors.append(f"page {index + 1} has no text items")
        distinct_y = {round(y, 1) for _, y in origins}
        line_starts += len(distinct_y)
    if line_starts < 2:
        errors.append("expected multiple laid-out lines")

    # Render with source fonts unavailable: poppler must use the embedded font streams.
    render_dir = artifact_dir / "render"
    render_dir.mkdir(parents=True, exist_ok=True)
    fontconfig = artifact_dir / "empty-fonts.conf"
    fontconfig.write_text("<?xml version=\"1.0\"?><fontconfig><cachedir>/tmp/atlas-empty-fontcache</cachedir></fontconfig>", encoding="utf-8")
    env = dict(os.environ)
    env["FONTCONFIG_FILE"] = str(fontconfig)
    process = subprocess.run(
        ["pdftoppm", "-png", "-r", "72", str(pdf_path), str(render_dir / "page")],
        env=env, capture_output=True, text=True,
    )
    if process.returncode != 0:
        errors.append(f"pdftoppm failed: {process.stderr.strip()}")
    renders = sorted(render_dir.glob("page-*.png"))
    if len(renders) != len(reader.pages):
        errors.append(f"render count {len(renders)} != page count {len(reader.pages)}")
    for render in renders:
        image = Image.open(render).convert("L")
        dark = sum(1 for value in image.getdata() if value < 200)
        if dark < 50:
            errors.append(f"rendered page looks blank: {render.name} dark={dark}")
    print(f"rendered {len(renders)} page(s); lines={line_starts}")

    result = {
        "pdf": str(pdf_path),
        "pages": len(reader.pages),
        "fonts": faces,
        "renders": [str(r) for r in renders],
        "errors": errors,
    }
    (artifact_dir / "independent-check.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    if errors:
        for error in errors:
            print("ERROR:", error, file=sys.stderr)
        return 1
    print("Independent PDF embedding check passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
