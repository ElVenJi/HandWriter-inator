import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';

// Configure PDF.js worker via Vite URL resolution for both dev & static builds
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export function stripMarkdownLight(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/`{1,3}([^`]+)`{1,3}/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^>\s?/gm, '');
}

export interface ImportedDocument {
  text: string;
  fileName: string;
  fileType: 'txt' | 'md' | 'docx' | 'pdf';
  pages?: number;
}

export async function importTextFile(
  file: File,
  cleanMarkdown = true
): Promise<ImportedDocument> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    return {
      text: result.value.trim(),
      fileName: file.name,
      fileType: 'docx',
    };
  }

  if (lower.endsWith('.pdf')) {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pageTexts: string[] = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      let lastY: number | null = null;
      let line = '';
      const lines: string[] = [];

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
          lines.push(line.trim());
          line = item.str;
        } else {
          line += item.str;
        }
        if (item.hasEOL) {
          lines.push(line.trim());
          line = '';
          lastY = null;
        } else if (y !== null) {
          lastY = y;
        }
      }
      if (line.trim()) lines.push(line.trim());
      pageTexts.push(lines.join('\n'));
    }

    return {
      text: pageTexts.join('\n\n').trim(),
      fileName: file.name,
      fileType: 'pdf',
      pages: pdf.numPages,
    };
  }

  const rawText = await file.text();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return {
      text: cleanMarkdown ? stripMarkdownLight(rawText) : rawText,
      fileName: file.name,
      fileType: 'md',
    };
  }

  return {
    text: rawText,
    fileName: file.name,
    fileType: 'txt',
  };
}
