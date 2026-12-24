#!/usr/bin/env python3
"""
Clean-room sprite sheet extractor for Rainy Tea Pavilion (雨歇茶钓).
Extracts the user's 6 ref1 portraits + 6x4 toast_tea action sheet into a single
razor-sharp 48x48-cell PNG atlas (`public/sprites/cast_sheet.png`) + `cast_meta.json`
compatible with the SpriteAtlas dual-track loader (and future nb3 walk packs).
"""
import json
import os
from collections import Counter, deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "sprites"
OUT_DIR.mkdir(parents=True, exist_ok=True)

REF1_FILES = {
    "keeper":  "/home/antigravity/upload/a1b00103-879a-4095-b516-6a4fdeb907f0/photo-20261224-105048-7s1e82.jpg",
    "tanuki":  "/home/antigravity/upload/a1b00103-879a-4095-b516-6a4fdeb907f0/photo-20261224-105048-074j9e.jpg",
    "fox":     "/home/antigravity/upload/a1b00103-879a-4095-b516-6a4fdeb907f0/photo-20261224-105048-y9nn3t.jpg",
    "scholar": "/home/antigravity/upload/a1b00103-879a-4095-b516-6a4fdeb907f0/photo-20261224-105048-f024rd.jpg",
    "frog":    "/home/antigravity/upload/a1b00103-879a-4095-b516-6a4fdeb907f0/photo-20261224-105048-4howut.jpg",
    "cat":     "/home/antigravity/upload/a1b00103-879a-4095-b516-6a4fdeb907f0/photo-20261224-105048-e100c1.jpg",
}

TOAST_SHEET = "/home/antigravity/upload/abb9c62c-daca-45e4-ada5-37292bceb60a/photo-20261224-105524-0r302d.jpg"
ORDER = ["keeper", "tanuki", "fox", "scholar", "frog", "cat"]

CELL = 48
FOOT_Y = 45


def is_magenta_bg(r: int, g: int, b: int) -> bool:
    """Detect pure #FF00FF background including JPEG chroma compression bleed."""
    return (r > 150 and b > 140 and g < 120 and (r + b - 2 * g) > 155)


def is_magenta_fringe(r: int, g: int, b: int) -> bool:
    """Tighter fringe detector for pixels directly adjacent to removed background."""
    return (r + b - 2 * g) > 110 and r > 120 and b > 110 and g < 145


def remove_magenta(img: Image.Image) -> Image.Image:
    """Edge-flood-fill magenta removal + 1-pass halo despill."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    visited = [[False] * w for _ in range(h)]
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if is_magenta_bg(r, g, b):
                visited[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if visited[y][x]:
                continue
            r, g, b, _ = px[x, y]
            if is_magenta_bg(r, g, b):
                visited[y][x] = True
                q.append((x, y))

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                r, g, b, _ = px[nx, ny]
                if is_magenta_bg(r, g, b):
                    visited[ny][nx] = True
                    q.append((nx, ny))

    # Remove tiny interior magenta pockets (e.g. between arm and waist / tail gap)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and is_magenta_bg(r, g, b):
                px[x, y] = (0, 0, 0, 0)

    # Stronger 2-pass edge despill: JPEG chroma bleeds magenta into dark outlines!
    for _ in range(2):
        to_clear = []
        to_darken = []
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                touches_alpha = False
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                        touches_alpha = True
                        break
                if touches_alpha and is_magenta_fringe(r, g, b):
                    to_clear.append((x, y))
                elif touches_alpha and (r > g + 14 and b > g + 12 and (r + b - 2 * g) > 42):
                    to_darken.append((x, y))
        for x, y in to_clear:
            px[x, y] = (0, 0, 0, 0)
        for x, y in to_darken:
            px[x, y] = (46, 31, 27, 255)

    # Interior safety pass for residual purple bleed along hat/scarf/boot edges
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if r > g + 22 and b > g + 18 and (r + b - 2 * g) > 62:
                px[x, y] = (48, 33, 29, 255)

    return rgba


def trim_bbox(img: Image.Image):
    bbox = img.getbbox()
    if not bbox:
        return img
    return img.crop(bbox)


def fit_to_cell(sprite: Image.Image, target_h: int, cell: int = CELL, foot_y: int = FOOT_Y) -> Image.Image:
    """
    Downsample sprite cleanly to exact integer pixel blocks (mode-like nearest with
    sharp alpha threshold so outlines stay crisp 1px dark lines).
    """
    sw, sh = sprite.size
    if sw == 0 or sh == 0:
        return Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    scale = target_h / sh
    nw = max(1, min(cell - 2, round(sw * scale)))
    nh = max(1, min(foot_y - 1, round(sh * scale)))

    # Box-average resample alpha+RGB slightly then hard-threshold alpha to avoid fuzzy edges,
    # using NEAREST fallback if very small upscaling isn't needed.
    resized = sprite.resize((nw, nh), Image.Resampling.NEAREST)
    rpx = resized.load()
    for y in range(nh):
        for x in range(nw):
            r, g, b, a = rpx[x, y]
            if a < 128:
                rpx[x, y] = (0, 0, 0, 0)
            else:
                rpx[x, y] = (r, g, b, 255)

    # Center horizontally based on bottom-third foot center-of-mass so walk/toast never shifts
    xs = []
    for y in range(max(0, nh - max(4, nh // 4)), nh):
        for x in range(nw):
            if rpx[x, y][3] > 0:
                xs.append(x)
    foot_cx = (sum(xs) / len(xs)) if xs else nw / 2.0
    ox = int(round(cell / 2.0 - foot_cx))
    ox = max(1, min(cell - nw - 1, ox))
    oy = foot_y - nh

    out = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    out.paste(resized, (ox, oy), resized)
    return out


def split_sheet_rows(sheet: Image.Image, n_rows: int = 6, n_cols: int = 4):
    """Detect exact transparent row/column bands in the 6x4 magenta-cleared sheet."""
    w, h = sheet.size
    px = sheet.load()
    row_has = [any(px[x, y][3] > 0 for x in range(w)) for y in range(h)]

    row_bands = []
    in_band = False
    start = 0
    for y, has in enumerate(row_has):
        if has and not in_band:
            start = y
            in_band = True
        elif not has and in_band:
            if y - start > 24:
                row_bands.append((start, y))
            in_band = False
    if in_band and h - start > 24:
        row_bands.append((start, h))

    if len(row_bands) != n_rows:
        print(f"WARN: detected {len(row_bands)} rows, falling back to equal split")
        step = h / n_rows
        row_bands = [(int(i * step), int((i + 1) * step)) for i in range(n_rows)]

    grid = []
    for r0, r1 in row_bands:
        col_has = [any(px[x, y][3] > 0 for y in range(r0, r1)) for x in range(w)]
        col_bands = []
        in_c = False
        cs = 0
        for x, has in enumerate(col_has):
            if has and not in_c:
                cs = x
                in_c = True
            elif not has and in_c:
                if x - cs > 16:
                    col_bands.append((cs, x))
                in_c = False
        if in_c and w - cs > 16:
            col_bands.append((cs, w))

        if len(col_bands) != n_cols:
            print(f"WARN: row ({r0},{r1}) detected {len(col_bands)} cols, equal split")
            cstep = w / n_cols
            col_bands = [(int(i * cstep), int((i + 1) * cstep)) for i in range(n_cols)]

        frames = []
        for c0, c1 in col_bands:
            crop = trim_bbox(sheet.crop((c0, r0, c1, r1)))
            frames.append(crop)
        grid.append(frames)
    return grid


def main():
    print("Cleaning 6x4 toast_tea sheet...")
    toast_raw = Image.open(TOAST_SHEET)
    toast_clean = remove_magenta(toast_raw)
    toast_grid = split_sheet_rows(toast_clean, 6, 4)

    # Consistent heights matching cozy_48 hierarchy (keeper/scholar slightly taller, frog/cat cozy compact)
    target_heights = {
        "keeper": 41,
        "scholar": 40,
        "fox": 41,
        "tanuki": 39,
        "frog": 37,
        "cat": 38,
    }

    cols = 5  # col 0 = ref1 idle, cols 1..4 = toast_tea 4 frames
    rows = len(ORDER)
    atlas = Image.new("RGBA", (CELL * cols, CELL * rows), (0, 0, 0, 0))
    meta = {
        "cell": CELL,
        "footY": FOOT_Y,
        "fps": 4,
        "characters": {}
    }

    for r_idx, cid in enumerate(ORDER):
        th = target_heights[cid]
        ref_raw = Image.open(REF1_FILES[cid])
        ref_clean = trim_bbox(remove_magenta(ref_raw))
        ref_cell = fit_to_cell(ref_clean, th)
        atlas.paste(ref_cell, (0, r_idx * CELL), ref_cell)

        for f_idx in range(4):
            f_cell = fit_to_cell(toast_grid[r_idx][f_idx], th)
            # Subtle teacup cream glint fix on frog frame 2 (sip frame) near raised hand
            if cid == "frog" and f_idx == 1:
                fp = f_cell.load()
                cx, cy = 20, 24
                for dx, dy, col in [
                    (0, 0, (242, 232, 212, 255)), (1, 0, (242, 232, 212, 255)), (2, 0, (242, 232, 212, 255)),
                    (0, 1, (226, 212, 188, 255)), (1, 1, (192, 174, 148, 255)), (2, 1, (226, 212, 188, 255)),
                    (1, 2, (162, 144, 120, 255)),
                ]:
                    fp[cx + dx, cy + dy] = col
            atlas.paste(f_cell, ((f_idx + 1) * CELL, r_idx * CELL), f_cell)

        meta["characters"][cid] = {
            "row": r_idx,
            "idle": {"col": 0, "frames": 1},
            "toast_tea": {"col": 1, "frames": 4}
        }

    out_png = OUT_DIR / "cast_sheet.png"
    out_meta = OUT_DIR / "cast_meta.json"
    atlas.save(out_png)
    out_meta.write_text(json.dumps(meta, indent=2, ensure_ascii=False))
    print(f"Saved {out_png} ({atlas.size}) and {out_meta}")

    # Emit 4x zoomed preview on dark indigo background for visual inspection
    prev = Image.new("RGBA", (atlas.width * 4, atlas.height * 4), (24, 34, 46, 255))
    big = atlas.resize((atlas.width * 4, atlas.height * 4), Image.Resampling.NEAREST)
    prev.alpha_composite(big)
    prev_path = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/2f70e74d-9efc-4d91-89b6-0a3eb98732c9/scratch/sprites_preview.png")
    prev.save(prev_path)
    print(f"Saved preview {prev_path}")


if __name__ == "__main__":
    main()
