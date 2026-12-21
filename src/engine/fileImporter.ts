import JSZip from 'jszip';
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
  pages: number;
  pagesEstimated: boolean;
}

function estimatePlainTextPages(text: string): { pages: number; estimated: boolean } {
  const formFeeds = text.split('\f').length;
  if (formFeeds > 1) {
    return { pages: formFeeds, estimated: false };
  }
  const lines = text.split(/\r?\n/).length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const byLines = lines / 42;
  const byWords = words / 340;
  return {
    pages: Math.max(1, Math.ceil(Math.max(byLines, byWords))),
    estimated: true,
  };
}

async function readDocxPageCount(arrayBuffer: ArrayBuffer, extractedText: string): Promise<{ pages: number; estimated: boolean }> {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    const appXmlFile = zip.file('docProps/app.xml');
    if (appXmlFile) {
      const xml = await appXmlFile.async('text');
      const match = xml.match(/<Pages>\s*(\d+)\s*<\/Pages>/i);
      if (match) {
        const count = Number(match[1]);
        if (Number.isFinite(count) && count > 0) {
          return { pages: count, estimated: false };
        }
      }
    }
  } catch {
    // Fall back to word-count estimation below
  }
  const words = extractedText.trim() ? extractedText.trim().split(/\s+/).length : 0;
  return {
    pages: Math.max(1, Math.ceil(words / 320)),
    estimated: true,
  };
}

export async function importTextFile(
  file: File,
  cleanMarkdown = true
): Promise<ImportedDocument> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const text = result.value.trim();
    const pageInfo = await readDocxPageCount(arrayBuffer, text);
    return {
      text,
      fileName: file.name,
      fileType: 'docx',
      pages: pageInfo.pages,
      pagesEstimated: pageInfo.estimated,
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
      pagesEstimated: false,
    };
  }

  const rawText = await file.text();
  const text = (lower.endsWith('.md') || lower.endsWith('.markdown')) && cleanMarkdown
    ? stripMarkdownLight(rawText)
    : rawText;
  const pageInfo = estimatePlainTextPages(rawText);

  return {
    text,
    fileName: file.name,
    fileType: lower.endsWith('.md') || lower.endsWith('.markdown') ? 'md' : 'txt',
    pages: pageInfo.pages,
    pagesEstimated: pageInfo.estimated,
  };
}
