#!/usr/bin/env python3
"""
Recortador CLI complementario para plantillas a×b de HandWriter-inator.

Permite procesar una imagen PNG rellena desde la terminal y exportar un paquete
`.hwi.json` importable directamente en la pestaña "Paquete" de la app web.

Ejemplo:
    python3 scripts/slice_template.py templates/01_minusculas_a-m_13x10.png \
        --chars "a b c d e f g h i j k l m" \
        --cols 10 \
        --output mi_paquete_am.hwi.json
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

from PIL import Image

from generate_template import (
    BASELINE_RATIO,
    FOOTER_HEIGHT,
    HEADER_HEIGHT,
    LABEL_COL_WIDTH,
    MARGIN_X,
    PAGE_HEIGHT,
    PAGE_WIDTH,
)


def is_guide_color(r: int, g: int, b: int) -> bool:
    cyan_dominance = min(g, b) - r
    if cyan_dominance > 22 and b > 140:
        return True
    if b - r > 55 and b > 165 and g > 120:
        return True
    return False


def compute_scaled_grid(rows: int, cols: int, width: int, height: int):
    is_landscape = width > height
    ref_w = PAGE_HEIGHT if is_landscape else PAGE_WIDTH
    ref_h = PAGE_WIDTH if is_landscape else PAGE_HEIGHT
    sx = width / ref_w
    sy = height / ref_h
    margin_x = round(MARGIN_X * sx)
    header_h = round(HEADER_HEIGHT * sy)
    footer_h = round(FOOTER_HEIGHT * sy)
    label_w = round(LABEL_COL_WIDTH * sx)

    avail_w = width - margin_x * 2 - label_w
    avail_h = height - header_h - footer_h
    cell_size = int(min(avail_w / max(1, cols), avail_h / max(1, rows)))

    grid_w = cell_size * cols
    grid_h = cell_size * rows
    start_x = (width - (label_w + grid_w)) // 2
    grid_x = start_x + label_w
    grid_y = header_h + (avail_h - grid_h) // 2
    return grid_x, grid_y, cell_size


def extract_cell(cell: Image.Image, threshold: int, baseline_ratio: float, target_h: int = 240, min_ink: int = 4):
    rgba = cell.convert("RGBA")
    w, h = rgba.size
    src = rgba.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dst = out.load()

    ink_count = 0
    min_x, max_x = w, 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a < 20 or is_guide_color(r, g, b):
                continue
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            if lum < threshold:
                strength = max(0.0, min(1.0, (threshold - lum) / max(25.0, threshold * 0.45)))
                out_a = int(strength * (a / 255.0) * 255)
                if out_a > 18:
                    dst[x, y] = (0, 0, 0, out_a)
                    ink_count += 1
                    if x < min_x:
                        min_x = x
                    if x > max_x:
                        max_x = x

    if ink_count < min_ink or max_x < min_x:
        return None

    pad_x = max(4, int(w * 0.05))
    cx0 = max(0, min_x - pad_x)
    cx1 = min(w, max_x + 1 + pad_x)
    cropped = out.crop((cx0, 0, cx1, h))
    norm_w = max(24, round(cropped.width * (target_h / h)))
    resized = cropped.resize((norm_w, target_h), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    resized.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    return {
        "id": f"cli_{int(time.time() * 1000)}_{ink_count}",
        "dataUrl": f"data:image/png;base64,{b64}",
        "width": norm_w,
        "height": target_h,
        "baselineRatio": baseline_ratio,
        "createdAt": int(time.time() * 1000),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Recorta una plantilla PNG rellena y genera un archivo .hwi.json.")
    parser.add_argument("image", type=Path, help="Ruta a la plantilla PNG rellena.")
    parser.add_argument("--chars", type=str, required=True, help="Etiquetas de fila separadas por espacio.")
    parser.add_argument("--cols", type=int, default=10, help="Número de columnas/variantes.")
    parser.add_argument("--threshold", type=int, default=195, help="Umbral de luminancia (0..255). Por defecto: 195.")
    parser.add_argument("--inset", type=float, default=0.055, help="Margen interno por celda (fracción).")
    parser.add_argument("--output", type=Path, default=Path("paquete_exportado.hwi.json"), help="Archivo de salida .hwi.json.")
    args = parser.parse_args()

    labels = args.chars.split()
    rows = len(labels)
    img = Image.open(args.image)
    grid_x, grid_y, cell_size = compute_scaled_grid(rows, args.cols, img.width, img.height)
    inset = round(cell_size * args.inset)
    inner = max(16, cell_size - inset * 2)
    adj_baseline = max(0.4, min(0.9, (BASELINE_RATIO * cell_size - inset) / inner))

    glyphs: Dict[str, List[dict]] = {}
    combos: List[str] = []
    detected = 0

    for r, label in enumerate(labels):
        variants = []
        for c in range(args.cols):
            sx = grid_x + c * cell_size + inset
            sy = grid_y + r * cell_size + inset
            cell = img.crop((sx, sy, sx + inner, sy + inner))
            v = extract_cell(cell, args.threshold, adj_baseline)
            if v:
                variants.append(v)
                detected += 1
        if variants:
            glyphs[label] = variants
            if len(label) >= 2:
                combos.append(label)

    payload = {
        "format": "handwriter-inator-pack",
        "version": 1,
        "name": args.output.stem,
        "exportedAt": datetime.now(timezone.utc).isoformat(),
        "recommendedVariants": 10,
        "glyphs": glyphs,
        "combinations": combos,
    }
    args.output.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[OK] Detectadas {detected}/{rows * args.cols} casillas → {args.output}")


if __name__ == "__main__":
    main()
