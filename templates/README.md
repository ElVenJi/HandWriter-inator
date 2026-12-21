# Plantillas de tablet (`a × b`) — HandWriter-inator

Esta carpeta contiene las hojas PNG listas para rellenar en tu tablet (GoodNotes, Notability, Samsung Notes, Concepts, Procreate, Krita, OneNote, etc.). Todas están en tamaño **A4 a 300 DPI (`2480 × 3508` px)** con **10 variantes por carácter**.

## Archivos incluidos

| Archivo | Cuadrícula | Contenido |
|---|---|---|
| `01_minusculas_a-m_13x10.png` | `13 × 10` | `a b c d e f g h i j k l m` |
| `02_minusculas_n-z_14x10.png` | `14 × 10` | `n ñ o p q r s t u v w x y z` |
| `03_mayusculas_A-M_13x10.png` | `13 × 10` | `A B C D E F G H I J K L M` |
| `04_mayusculas_N-Z_14x10.png` | `14 × 10` | `N Ñ O P Q R S T U V W X Y Z` |
| `05_numeros_10x10.png` | `10 × 10` | `0 1 2 3 4 5 6 7 8 9` |
| `06_acentos_12x10.png` | `12 × 10` | `á é í ó ú ü Á É Í Ó Ú Ü` |
| `07_puntuacion_12x10.png` | `12 × 10` | `. , ; : ! ? ¡ ¿ - – — _` |
| `08_simbolos_19x10.png` | `19 × 10` | `( ) [ ] { } " ' / @ # $ % & * + = < >` |
| `09_combinaciones_8x10.png` | `8 × 10` | `la al de el en es qu ch` |
| `plantilla_vacia_10x10.png` | `10 × 10` | Libre para símbolos extra o tus propias combinaciones |

> **Tip:** Desde la pestaña **Paquete** de la app web puedes descargar **todas las plantillas juntas en un `.zip`** personalizando el número de columnas (1–20 variantes por carácter).

## Cómo rellenarlas correctamente

1. **Importa el PNG** en tu app de notas/dibujo de tablet manteniendo la página en tamaño original (sin márgenes extra).
2. **Usa tinta oscura y uniforme** (negro o azul oscuro) con un grosor cómodo (ej. 0.4–0.7 mm en apps de notas, o 6–10 px en dibujo).
3. **Respeta las guías cian claras**:
   - Línea continua inferior: **línea base** donde se apoyan letras como `a`, `e`, `m`, `n`, `o`.
   - Línea punteada media: altura de la `x` (cuerpo de las minúsculas).
   - Línea punteada superior: altura de mayúsculas y trazos altos (`b`, `d`, `h`, `k`, `l`, `t`).
   - El espacio bajo la línea base sirve para colas descendentes (`g`, `j`, `p`, `q`, `y`).
   - **No hace falta borrar las líneas cian**: el programa las filtra automáticamente al detectar tu tinta.
4. **Escribe con naturalidad**: varía ligeramente cada casilla `#1` a `#10` (no copies y pegues la misma letra), porque esa diferencia natural es lo que da realismo al documento final.
5. **Exporta como PNG** sin recortar ni cambiar la proporción del archivo.

## Cómo subirlas a HandWriter-inator

### Opción A — Directamente en la aplicación web
1. Abre **HandWriter-inator** → pestaña **Canvas a×b** → submodo **Plantilla a × b (PNG)**.
2. Elige el preset correspondiente (o escribe exactamente los caracteres de cada fila separados por espacio y el número de columnas).
3. Haz clic en **Subir plantilla rellena**.
4. Ajusta el **umbral de tinta** si quieres captar trazos más suaves o limpiar ruido.
5. Revisa las miniaturas recortadas y pulsa **Importar al paquete**.

### Opción B — Desde la terminal con Python
```bash
python3 scripts/slice_template.py templates/01_minusculas_a-m_13x10.png \
  --chars "a b c d e f g h i j k l m" \
  --cols 10 \
  --output mi_letra_am.hwi.json
```
Luego importa `mi_letra_am.hwi.json` desde la pestaña **Paquete**.

## Generar tus propias plantillas personalizadas
```bash
python3 scripts/generate_template.py \
  --chars "que tion er ar st" \
  --cols 12 \
  --title "Mis combinaciones (12 variantes)" \
  --output templates/mis_combinaciones_5x12.png
```
