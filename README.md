# HandWriter-inator

> *¡Contempla, Perry el Ornitorrinco, el **HandWriter-inator**!*

Aplicación web (100% local en el navegador y desplegable en GitHub Pages) para **transcribir archivos `.txt`, `.md`, `.docx` y `.pdf`** a páginas con estética de escritura a mano en tablet, además de un **estudio en tiempo real estilo Overleaf** donde escribes a la izquierda y ves la hoja manuscrita generarse al instante a la derecha.

---

## Características principales

- **10+ variantes por carácter (flexible)**: cada letra se almacena como un conjunto de variantes. Al renderizar, el motor escoge una variante al azar de forma determinista por coordenadas (para que las líneas anteriores no salten mientras sigues escribiendo).
- **Combinaciones / ligaduras personalizadas**: agrega tantos pares o secuencias como quieras (`la`, `al`, `de`, `el`, `en`, `es`, `qu`, `ch`, etc.) y controla la **probabilidad de reemplazo** (0%–100%) de usar la ligadura unida frente a las letras separadas.
- **Aleatoriedad humana configurable**:
  - Traslación aleatoria en eje **X** e **Y**
  - **Rotación** leve por letra
  - Variación de **escala**
  - **Curvatura suave del renglón** (dos senoides de baja frecuencia) y **deriva vertical** progresiva
  - **Semilla aleatoria** editable o regenerable con un clic
- **Estudio en vivo (tipo Overleaf)**: editor a la izquierda + importador de `.txt`, `.md`, `.docx`, `.pdf` + vista previa multipágina de tablet a la derecha + exportación a **PDF en alta resolución**.
- **Canvas `a × b` dual**:
  1. **Dibujar en vivo** con mouse, touch o stylus (soporta presión del lápiz).
  2. **Plantillas PNG `a × b` (A4 @ 300 DPI)**: genera y descarga plantillas para rellenar en tu tablet; al subirlas, el sistema borra automáticamente las guías cian, extrae la tinta con canal alfa y alinea la línea base.
- **Detección de caracteres faltantes**: si tu texto incluye un carácter que no existe en tu paquete, se resalta en la hoja y aparece una alerta con un botón directo para dibujarlo.
- **Pool base incluido**: trae un banco completo de glifos orgánicos (10 variantes por carácter para `a–z`, `A–Z`, `0–9`, acentos/ñ, puntuación y 8 combinaciones) para que puedas probar todo de inmediato.
- **Modo claro y modo oscuro** sobrios, inspirados en papelería editorial y tablet digital.
- **Almacenamiento privado y portable**: tus trazos se guardan en **IndexedDB** dentro de tu navegador y puedes exportarlos/importarlos como `.hwi.json`.

---

## Arquitectura y stack tecnológico

| Tecnología | Uso | Por qué |
|---|---|---|
| **Vite + React 18 + TypeScript** | UI y empaquetado | Arranque instantáneo, tipado estricto del motor de layout y build estático ideal para GitHub Pages. |
| **CSS con variables (`theme.css`)** | Estética y temas claro/oscuro | Cero sobrecarga de runtime, diseño sobrio y control total del layout tipo Overleaf. |
| **Canvas 2D API** | Motor de renderizado y tintado | Permite aplicar rotación, jitter, curvatura, papeles de tablet y tintado de tinta (`source-in`) a 60 fps. |
| **IndexedDB** | Persistencia local de glifos | Evita el límite de ~5 MB de `localStorage` para guardar cientos de variantes en PNG. |
| **jsPDF** | Exportación a PDF | Generación multipágina 100% en cliente sin backend. |
| **mammoth** | Importación de `.docx` | Extrae texto de archivos Word directamente en el navegador. |
| **pdfjs-dist** | Importación de `.pdf` | Lee texto multipágina de PDFs en cliente. |
| **Python 3 + Pillow** | Scripts de plantillas (`scripts/`) | Genera hojas A4 300 DPI exactas y ofrece un recortador CLI opcional. |

---

## Estructura del proyecto

```text
HandWriter-inator/
├── .github/workflows/deploy.yml   # Despliegue automático a GitHub Pages
├── scripts/
│   ├── generate_template.py       # Genera plantillas a×b en A4 300 DPI
│   └── slice_template.py          # Recortador CLI -> .hwi.json
├── templates/                     # Plantillas PNG listas para rellenar en tablet
│   ├── README.md                  # Guía detallada de uso de plantillas
│   ├── 01_minusculas_a-m_13x10.png
│   ├── 02_minusculas_n-z_14x10.png
│   ├── 03_mayusculas_A-M_13x10.png
│   ├── 04_mayusculas_N-Z_14x10.png
│   ├── 05_numeros_puntuacion_16x10.png
│   ├── 06_acentos_y_combinaciones_14x10.png
│   └── plantilla_vacia_10x10.png
└── src/
    ├── engine/                    # PRNG, pool base, tokenizador, render, recorte, import/export
    ├── storage/glyphDb.ts         # IndexedDB + .hwi.json
    ├── components/                # StudioView, CanvasStudio, CombinationsView, PackManagerView
    ├── styles/theme.css           # Temas claro/oscuro
    └── types/handwriting.ts       # Contratos TypeScript
```

---

## Uso local

```bash
npm install
npm run dev
```

Para compilar la versión de producción:

```bash
npm run build
npm run preview
```

Para regenerar las plantillas PNG con Python (requiere `Pillow`):

```bash
npm run templates
# o directamente:
python3 scripts/generate_template.py
```

---

## Plantillas de tablet

Consulta [templates/README.md](templates/README.md) para ver qué contiene cada hoja y las instrucciones exactas para rellenarlas en tu tablet y subirlas al programa.

---

## Despliegue en GitHub Pages

El repositorio incluye `.github/workflows/deploy.yml`. En GitHub ve a **Settings → Pages → Source: GitHub Actions** y cada `git push` a `main` publicará automáticamente la aplicación.

---

## Autor

Creado para **ElVenJi** (`https://github.com/ElVenJi`).
