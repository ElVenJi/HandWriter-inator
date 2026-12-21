import * as pdfjsLib from 'pdfjs-dist';

// Configure PDF.js worker once via Vite URL resolution for both dev & static builds
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export { pdfjsLib };
