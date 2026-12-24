#!/usr/bin/env python3
"""
Generador de plantillas a×b en alta resolución (A4 @ 300 DPI) para HandWriter-inator.

Usa exactamente la misma geometría proporcional que el recortador web
(`src/engine/templateCanvas.ts`), por lo que cualquier hoja generada aquí
puede rellenarse en tablet y subirse directamente a la aplicación.

Uso por defecto (genera las 7 plantillas base en templates/):
    python3 scripts/generate_template.py

Uso personalizado:
    python3 scripts/generate_template.py --rows 5 --cols 10 --chars "la al de qu ch" --output templates/mis_combos.png
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import List, Tuple

from PIL import Image, ImageDraw, ImageFont

# Geometría compartida con src/engine/templateCanvas.ts
PAGE_WIDTH = 2480
PAGE_HEIGHT = 3508
MARGIN_X = 56
HEADER_HEIGHT = 228
FOOTER_HEIGHT = 92
LABEL_COL_WIDTH = 124
BASELINE_RATIO = 0.72
X_HEIGHT_RATIO = 0.36
ASCENDER_RATIO = 0.14
GUIDE_COLOR = (138, 216, 240)       # #8AD8F0 — cian claro, filtrado al recortar
BORDER_COLOR = (96, 165, 250)       # #60A5FA — azul suave, filtrado al recortar
FRAME_COLOR = (51, 65, 85)          # #334155 — marco exterior
TEXT_DARK = (15, 23, 42)            # #0F172A
TEXT_MUTED = (71, 85, 105)          # #475569
LABEL_BG = (248, 250, 252)          # #F8FAFC


def load_font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates: List[str] = []
    if mono and bold:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf",
        ]
    elif mono:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
        ]
    elif bold:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        ]
    else:
        candidates = [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]

    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def compute_grid(
    rows: int,
    cols: int,
    page_w: int = PAGE_WIDTH,
    page_h: int = PAGE_HEIGHT,
) -> Tuple[int, int, int, int, int, int]:
    """Devuelve (grid_x, grid_y, cell_size, grid_w, grid_h, label_x)."""
    avail_w = page_w - MARGIN_X * 2 - LABEL_COL_WIDTH
    avail_h = page_h - HEADER_HEIGHT - FOOTER_HEIGHT
    cell_size = min(avail_w // max(1, cols), avail_h // max(1, rows))
    grid_w = cell_size * cols
    grid_h = cell_size * rows
    total_w = LABEL_COL_WIDTH + grid_w
    label_x = (page_w - total_w) // 2
    grid_x = label_x + LABEL_COL_WIDTH
    grid_y = HEADER_HEIGHT + (avail_h - grid_h) // 2
    return grid_x, grid_y, cell_size, grid_w, grid_h, label_x


def pick_orientation(rows: int, cols: int) -> Tuple[int, int, str]:
    """Elige A4 retrato u horizontal según cuál deje casillas más grandes."""
    p_cell = compute_grid(rows, cols, PAGE_WIDTH, PAGE_HEIGHT)[2]
    l_cell = compute_grid(rows, cols, PAGE_HEIGHT, PAGE_WIDTH)[2]
    if l_cell > p_cell:
        return PAGE_HEIGHT, PAGE_WIDTH, "horizontal"
    return PAGE_WIDTH, PAGE_HEIGHT, "retrato"


def draw_dashed_hline(
    draw: ImageDraw.ImageDraw,
    x1: int,
    x2: int,
    y: int,
    color: Tuple[int, int, int],
    width: int = 2,
    dash: int = 10,
    gap: int = 8,
) -> None:
    x = x1
    while x < x2:
        draw.line([(x, y), (min(x + dash, x2), y)], fill=color, width=width)
        x += dash + gap


def generate_template(
    output_path: Path,
    rows: int,
    cols: int,
    row_labels: List[str],
    title: str,
) -> None:
    page_w, page_h, orient_label = pick_orientation(rows, cols)
    img = Image.new("RGB", (page_w, page_h), (255, 255, 255))
    draw = ImageDraw.Draw(img)

    # Barra superior sobria
    draw.rectangle([0, 0, page_w, 14], fill=(30, 41, 59))

    # Encabezado compacto para maximizar el área de escritura
    title_font = load_font(50, bold=True)
    body_font = load_font(28)
    col_font = load_font(24, bold=True, mono=True)
    footer_font = load_font(24)

    draw.text((MARGIN_X, 46), title, fill=TEXT_DARK, font=title_font)
    draw.text(
        (MARGIN_X, 112),
        f"Cuadrícula: {rows} filas × {cols} variantes por carácter  •  Escribe con tinta oscura sobre las líneas guía cian (se borran automáticamente).",
        fill=TEXT_MUTED,
        font=body_font,
    )

    # Marcas de esquina para referencia visual
    m, pad = 42, 28
    corners = [
        (pad, pad, 1, 1),
        (page_w - pad, pad, -1, 1),
        (pad, page_h - pad, 1, -1),
        (page_w - pad, page_h - pad, -1, -1),
    ]
    for cx, cy, dx, dy in corners:
        draw.line([(cx, cy + dy * m), (cx, cy), (cx + dx * m, cy)], fill=FRAME_COLOR, width=4)

    grid_x, grid_y, cell_size, grid_w, grid_h, label_x = compute_grid(rows, cols, page_w, page_h)

    # Encabezados de columna (#1 .. #b)
    for c in range(cols):
        cx = grid_x + c * cell_size + cell_size // 2
        draw.text((cx, grid_y - 16), f"#{c + 1}", fill=(100, 116, 139), font=col_font, anchor="ms")

    # Filas: etiqueta + celdas de escritura
    for r in range(rows):
        y = grid_y + r * cell_size
        label = row_labels[r] if r < len(row_labels) else ""

        # Columna de etiqueta
        draw.rectangle([label_x, y, label_x + LABEL_COL_WIDTH, y + cell_size], fill=LABEL_BG, outline=(148, 163, 184), width=3)
        font_sz = min(72, max(28, int(cell_size * (0.34 if len(label) > 1 else 0.44))))
        lbl_font = load_font(font_sz, bold=True, mono=True)
        display_label = label if label else f"F{r + 1}"
        draw.text(
            (label_x + LABEL_COL_WIDTH // 2, y + cell_size // 2),
            display_label,
            fill=TEXT_DARK,
            font=lbl_font,
            anchor="mm",
        )

        # Celdas cuadradas
        for c in range(cols):
            x = grid_x + c * cell_size
            asc_y = y + int(cell_size * ASCENDER_RATIO)
            xh_y = y + int(cell_size * X_HEIGHT_RATIO)
            base_y = y + int(cell_size * BASELINE_RATIO)

            draw_dashed_hline(draw, x + 8, x + cell_size - 8, asc_y, GUIDE_COLOR, width=2)
            draw_dashed_hline(draw, x + 8, x + cell_size - 8, xh_y, GUIDE_COLOR, width=2)
            draw.line([(x + 8, base_y), (x + cell_size - 8, base_y)], fill=GUIDE_COLOR, width=3)

            draw.rectangle([x, y, x + cell_size, y + cell_size], outline=BORDER_COLOR, width=2)

    # Marco exterior
    draw.rectangle([label_x, grid_y, label_x + LABEL_COL_WIDTH + grid_w, grid_y + grid_h], outline=FRAME_COLOR, width=4)

    # Pie de página
    draw.text(
        (page_w // 2, page_h - 32),
        "No recortes ni cambies la proporción del archivo al exportarlo desde tu tablet",
        fill=(100, 116, 139),
        font=footer_font,
        anchor="ms",
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(output_path, "PNG", dpi=(300, 300))
    print(f"[OK] {output_path} ({rows}×{cols}, {orient_label}, celda {cell_size}px)")


def generate_default_pack(out_dir: Path) -> None:
    presets = [
        (
            out_dir / "01_minusculas_a-m_13x10.png",
            list("abcdefghijklm"),
            10,
            "HandWriter-inator — 01 Minúsculas (a–m)",
        ),
        (
            out_dir / "02_minusculas_n-z_14x10.png",
            list("nñopqrstuvwxyz"),
            10,
            "HandWriter-inator — 02 Minúsculas (n–z + ñ)",
        ),
        (
            out_dir / "03_mayusculas_A-M_13x10.png",
            list("ABCDEFGHIJKLM"),
            10,
            "HandWriter-inator — 03 Mayúsculas (A–M)",
        ),
        (
            out_dir / "04_mayusculas_N-Z_14x10.png",
            list("NÑOPQRSTUVWXYZ"),
            10,
            "HandWriter-inator — 04 Mayúsculas (N–Z + Ñ)",
        ),
        (
            out_dir / "05_numeros_10x10.png",
            list("0123456789"),
            10,
            "HandWriter-inator — 05 Números (0–9)",
        ),
        (
            out_dir / "06_acentos_12x10.png",
            list("áéíóúüÁÉÍÓÚÜ"),
            10,
            "HandWriter-inator — 06 Acentos y diéresis",
        ),
        (
            out_dir / "07_puntuacion_12x10.png",
            [".", ",", ";", ":", "!", "?", "¡", "¿", "-", "–", "—", "_"],
            10,
            "HandWriter-inator — 07 Puntuación y guiones",
        ),
        (
            out_dir / "08_simbolos_19x10.png",
            ["(", ")", "[", "]", "{", "}", '"', "'", "/", "@", "#", "$", "%", "&", "*", "+", "=", "<", ">"],
            10,
            "HandWriter-inator — 08 Símbolos y operadores",
        ),
        (
            out_dir / "09_combinaciones_8x10.png",
            ["la", "al", "de", "el", "en", "es", "qu", "ch"],
            10,
            "HandWriter-inator — 09 Combinaciones base",
        ),
        (
            out_dir / "plantilla_vacia_10x10.png",
            [""] * 10,
            10,
            "HandWriter-inator — Plantilla libre (10×10)",
        ),
    ]

    for path, labels, cols, title in presets:
        generate_template(path, len(labels), cols, labels, title)


def main() -> None:
    parser = argparse.ArgumentParser(description="Genera plantillas a×b para HandWriter-inator.")
    parser.add_argument("--out-dir", type=Path, default=Path("templates"), help="Carpeta destino para el pack por defecto.")
    parser.add_argument("--rows", type=int, help="Número de filas (a) para plantilla personalizada.")
    parser.add_argument("--cols", type=int, default=10, help="Número de columnas/variantes (b). Por defecto: 10.")
    parser.add_argument("--chars", type=str, help="Etiquetas de fila separadas por espacio (ej: 'la al de que').")
    parser.add_argument("--title", type=str, default="HandWriter-inator — Plantilla personalizada", help="Título superior.")
    parser.add_argument("--output", type=Path, help="Ruta de salida PNG para plantilla personalizada.")
    args = parser.parse_args()

    if args.chars or args.rows or args.output:
        labels = args.chars.split() if args.chars else [""] * (args.rows or 10)
        rows = len(labels)
        output = args.output or (args.out_dir / f"plantilla_{rows}x{args.cols}.png")
        generate_template(output, rows, args.cols, labels, args.title)
    else:
        generate_default_pack(args.out_dir)


if __name__ == "__main__":
    main()
