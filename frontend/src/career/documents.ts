import { PDFDocument, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { zipSync, strToU8 } from 'fflate';
import { verifyText } from '../../../supabase/functions/_shared/career';
import { importProfileResume } from '../services/profileResume';
import latin from '@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff?url';
import extended from '@fontsource/noto-sans/files/noto-sans-latin-ext-400-normal.woff?url';
import greek from '@fontsource/noto-sans/files/noto-sans-greek-400-normal.woff?url';
import cyrillic from '@fontsource/noto-sans/files/noto-sans-cyrillic-400-normal.woff?url';
import symbols from '@fontsource/noto-sans-symbols-2/files/noto-sans-symbols-2-symbols-400-normal.woff?url';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

const size = 10;
type Run = { font: PDFFont; text: string; width: number };
type Line = Run[];
function wrap(text: string, fonts: PDFFont[]) {
  const sets = fonts.map((font) => new Set(font.getCharacterSet()));
  const widths = new Map<string, { font: PDFFont; width: number }>();
  function measure(ch: string) {
    const cached = widths.get(ch);
    if (cached) return cached;
    const font = fonts[sets.findIndex((set) => set.has(ch.codePointAt(0)!))];
    if (!font) throw new Error('No local font for “' + ch + '”. Use a supported character in a new version.');
    const metric = { font, width: font.widthOfTextAtSize(ch, size) };
    widths.set(ch, metric);
    return metric;
  }
  return text.split('\t').join('    ').split(/\r?\n/).flatMap((paragraph) => wrapParagraph(paragraph, measure));
}

function wrapParagraph(paragraph: string, measure: (ch: string) => { font: PDFFont; width: number }) {
  const lines: Line[] = [];
  let line: Line = [];
  let used = 0;
  function flush() {
    lines.push(line);
    line = [];
    used = 0;
  }
  for (const token of paragraph.match(/\S+|\s+/g) ?? []) {
    const chars = Array.from(token);
    const length = chars.reduce((sum, ch) => sum + measure(ch).width, 0);
    if (used && used + length > 480) flush();
    for (const ch of chars) {
      const { font, width } = measure(ch);
      if (used + width > 480) flush();
      const last = line[line.length - 1];
      if (last?.font === font) {
        last.text += ch;
        last.width += width;
      } else line.push({ font, text: ch, width });
      used += width;
    }
  }
  flush();
  return lines;
}

const escapeXml = (s: string) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!);
export function wordFile(pages: string[][]) {
  const body = pages
    .map((lines, i) =>
      lines
        .map((text, j) => {
          const breakPage = i && !j ? '<w:pageBreakBefore/>' : '';
          return (
            '<w:p><w:pPr>' +
            breakPage +
            '<w:widowControl w:val="0"/><w:spacing w:after="0" w:before="0" w:line="300" w:lineRule="exact"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">' +
            escapeXml(text) +
            '</w:t></w:r></w:p>'
          );
        })
        .join(''),
    )
    .join('');
  const files = zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    'word/document.xml': strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        body +
        '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="960" w:bottom="960" w:left="960" w:right="960"/></w:sectPr></w:body></w:document>',
    ),
  });
  return new File([new Uint8Array(files)], 'resume.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

async function pdfText(file: File) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const loading = pdfjs.getDocument({ data: await file.arrayBuffer(), useSystemFonts: false });
  const pdf = await loading.promise;
  try {
    const text = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const parts = content.items.map((item) => {
        if (!('str' in item)) return '';
        return item.str + (item.hasEOL ? '\n' : '');
      });
      text.push(parts.join(''));
    }
    return text.join('\n');
  } finally {
    await loading.destroy();
  }
}

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-document-export
//# Candidates SHALL preview, reorder and verify DOCX and PDF exports of a saved version before downloading.
export async function renderDocuments(source: string) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fonts = await Promise.all(
    [latin, extended, greek, cyrillic, symbols].map(async (url) =>
      doc.embedFont(await (await fetch(url)).arrayBuffer(), { subset: true }),
    ),
  );
  const lines = wrap(source.normalize('NFC'), fonts);
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += 44) {
    const page = doc.addPage([612, 792]);
    const rows = lines.slice(index, index + 44);
    pages.push(rows.map((row) => row.map((run) => run.text).join('')));
    rows.forEach((row, j) => {
      let x = 54;
      for (const run of row) {
        page.drawText(run.text, { x, y: 730 - j * 15, size, font: run.font });
        x += run.width;
      }
    });
  }
  const pdf = new File([new Uint8Array(await doc.save())], 'resume.pdf', { type: 'application/pdf' });
  const docx = wordFile(pages);
  const [pdfCopy, wordCopy] = await Promise.all([pdfText(pdf), importProfileResume(docx)]);
  const problems = [
    ...verifyText(source, pdfCopy).map((m) => 'PDF · ' + m),
    ...verifyText(source, wordCopy).map((m) => 'DOCX · ' + m),
  ];
  return { pdf, docx, pages, problems };
}
