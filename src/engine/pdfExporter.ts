import { jsPDF } from 'jspdf';
import { RenderSettings } from '../types/handwriting';
import { RenderedPage, renderPageToCanvas } from './pageRenderer';

export async function exportPagesToPdf(
  pages: RenderedPage[],
  settings: RenderSettings,
  fileName = 'documento-manuscrito.pdf',
  scale = 2
): Promise<void> {
  if (pages.length === 0) return;

  const format = settings.pageSize === 'letter' ? 'letter' : 'a4';
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format,
  });

  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  const canvas = document.createElement('canvas');

  for (let i = 0; i < pages.length; i++) {
    if (i > 0) pdf.addPage(format, 'portrait');
    renderPageToCanvas(canvas, pages[i], settings, scale);
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  }

  pdf.save(fileName);
}
