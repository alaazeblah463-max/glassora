import json, os, re, time, zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from io import BytesIO

import requests
import vtracer
from PIL import Image
import glassora_build as engine

BATCH = int(os.environ.get("BATCH_NUMBER", "1"))
SIZE = 512
ROOT = Path("factory_output")
RASTER = ROOT / "raster"
SVG = ROOT / "svg"
RASTER.mkdir(parents=True, exist_ok=True)
SVG.mkdir(parents=True, exist_ok=True)

def safe_id(value):
    return re.sub(r"[^A-Za-z0-9._-]+", "_", str(value))[:90] or "app"

def process(app):
    app_id = str(app["id"])
    stem = safe_id(app_id)
    raster_path = RASTER / f"{stem}.png"
    svg_path = SVG / f"{stem}.svg"
    try:
        response = requests.get(app["iconUrl"], timeout=30, headers={"User-Agent": "Mozilla/5.0"})
        response.raise_for_status()
        if len(response.content) < 500:
            raise ValueError("Icon download too small")
        image = engine.render_glassora(response.content, size=SIZE)
        image.save(raster_path, "PNG", optimize=True)
        # Support both the legacy VTracer binding and the current PyPI API.
        if hasattr(vtracer, "convert_image_to_svg_py"):
            vtracer.convert_image_to_svg_py(
                str(raster_path), str(svg_path),
                colormode="color", hierarchical="stacked", mode="spline",
                filter_speckle=4, color_precision=6, layer_difference=16,
                corner_threshold=60, length_threshold=4.0, max_iterations=10,
                splice_threshold=45, path_precision=3
            )
        elif hasattr(vtracer, "Config"):
            config = vtracer.Config(
                mode="spline", hierarchical="stacked",
                filter_speckle=4, color_precision=6,
                layer_difference=16, corner_threshold=60,
                length_threshold=4.0, max_iterations=10,
                splice_threshold=45, path_precision=3
            )
            config.convert_file(str(raster_path), str(svg_path))
        elif hasattr(vtracer, "convert_file"):
            vtracer.convert_file(str(raster_path), str(svg_path))
        else:
            raise RuntimeError(
                "Unsupported VTracer API. Module path: "
                + str(getattr(vtracer, "__file__", "unknown"))
                + "; available names: "
                + ", ".join(name for name in dir(vtracer) if not name.startswith("_"))
            )
        if not svg_path.exists() or svg_path.stat().st_size < 200:
            raise ValueError("SVG missing or invalid")
        return {"id": app_id, "name": app.get("name", ""), "status": "ok", "svg": str(svg_path)}
    except Exception as exc:
        return {"id": app_id, "name": app.get("name", ""), "status": "failed", "error": str(exc)}

def main():
    if not 1 <= BATCH <= 600:
        raise SystemExit("BATCH_NUMBER must be between 1 and 600")
    # The current repository catalogue is sourced from Apple's Search API.
    # Fetching progressively larger catalogues is intentionally capped for this pilot.
    target = BATCH * 100
    print(f"Fetching catalogue through item {target}...")
    apps = engine.fetch_ios_apps(target)
    selected = apps[(BATCH - 1) * 100:BATCH * 100]
    print(f"Selected {len(selected)} apps for batch {BATCH}")
    results = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(process, app) for app in selected]
        for index, future in enumerate(as_completed(futures), 1):
            results.append(future.result())
            if index % 10 == 0 or index == len(futures):
                print(f"Processed {index}/{len(futures)}")
    results.sort(key=lambda item: item["id"])
    manifest = {"batch": BATCH, "requested": len(selected),
                "successful": sum(x["status"] == "ok" for x in results),
                "failed": sum(x["status"] != "ok" for x in results), "items": results}
    (ROOT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    if manifest["successful"] == 0:
        print("All conversion errors (first 20):")
        for item in results[:20]:
            print(f'FAILED {item["id"]} | {item.get("name", "")} | {item.get("error", "unknown error")}')
        raise SystemExit(
            "No SVG files were generated. The errors above identify the cause; "
            "refusing to upload an empty ZIP."
        )
    # Build a 10-column visual contact sheet from the generated raster previews.
    from PIL import ImageDraw, ImageFont
    preview_dir = ROOT / "preview"
    preview_dir.mkdir(parents=True, exist_ok=True)
    successful = [item for item in results if item["status"] == "ok"]
    cols, tile_w, tile_h = 10, 140, 160
    rows = (len(successful) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile_w, max(1, rows) * tile_h), (20, 22, 24))
    draw_font = ImageFont.load_default()
    for index, item in enumerate(successful):
        image_path = RASTER / (safe_id(item["id"]) + ".png")
        if not image_path.exists():
            continue
        with Image.open(image_path) as source:
            icon = source.convert("RGBA")
            icon.thumbnail((112, 112), Image.Resampling.LANCZOS)
        tile = Image.new("RGBA", (tile_w, tile_h), (38, 40, 43, 255))
        tile.alpha_composite(icon, ((tile_w - icon.width) // 2, 5 + (112 - icon.height) // 2))
        label = str(item.get("name", item["id"]))[:19]
        ImageDraw.Draw(tile).text((5, 124), label, font=draw_font, fill=(235, 235, 235, 255))
        sheet.paste(tile.convert("RGB"), ((index % cols) * tile_w, (index // cols) * tile_h))
    contact_sheet = preview_dir / "contact-sheet.png"
    sheet.save(contact_sheet, "PNG", optimize=True)

    archive_path = Path(f"glassora-svg-batch-{BATCH:03d}.zip")
    with zipfile.ZipFile(archive_path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for file in sorted(SVG.glob("*.svg")):
            archive.write(file, f"svg/{file.name}")
        for file in sorted(RASTER.glob("*.png")):
            archive.write(file, f"preview/png/{file.name}")
        archive.write(contact_sheet, "preview/contact-sheet.png")
        archive.write(ROOT / "manifest.json", "manifest.json")
    print(f"Finished: {manifest['successful']} SVG, {manifest['failed']} failed")
    print(f"Archive: {archive_path}")

if __name__ == "__main__":
    main()
