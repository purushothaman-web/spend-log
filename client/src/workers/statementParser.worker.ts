import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { parseDecimalToMinor } from '@spendlog/finance';

export interface ParsedStatementResult {
  headers: string[];
  rawRows: string[][];
  detectedFormat: 'csv' | 'xlsx' | 'pdf';
  warnings: string[];
}

const MAX_ROWS = 1000;
const MAX_BYTES = 10 * 1024 * 1024;

export function normalizeDateCell(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${month}-${day}`;
  }
  return null;
}

export function parseAmountCell(raw: string): string | null {
  const cleaned = raw.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return null;
  try {
    return parseDecimalToMinor(cleaned, { allowNegative: true, allowZero: true }).toString();
  } catch {
    return null;
  }
}

self.onmessage = async (event: MessageEvent<{ fileName: string; buffer: ArrayBuffer }>) => {
  const { fileName, buffer } = event.data;
  try {
    if (buffer.byteLength > MAX_BYTES) {
      self.postMessage({ error: 'File exceeds 10 MB local parsing limit.' });
      return;
    }

    const lower = fileName.toLowerCase();
    if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
      const text = new TextDecoder('utf-8').decode(buffer);
      const parsed = Papa.parse<string[]>(text, { skipEmptyLines: true });
      const rows = (parsed.data ?? []).slice(0, MAX_ROWS + 1);
      const headers = rows[0] ?? [];
      self.postMessage({
        headers,
        rawRows: rows.slice(1),
        detectedFormat: 'csv',
        warnings: parsed.errors.length ? [parsed.errors[0].message] : [],
      } satisfies ParsedStatementResult);
      return;
    }

    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      const wb = XLSX.read(buffer, { type: 'array', cellFormula: false, cellHTML: false });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        self.postMessage({ error: 'Workbook contains no sheets.' });
        return;
      }
      const sheet = wb.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false }).slice(0, MAX_ROWS + 1);
      const headers = (rows[0] ?? []).map(String);
      self.postMessage({
        headers,
        rawRows: rows.slice(1).map((r) => r.map((c) => String(c ?? ''))),
        detectedFormat: 'xlsx',
        warnings: [],
      } satisfies ParsedStatementResult);
      return;
    }

    if (lower.endsWith('.pdf')) {
      const pdfjs = await import('pdfjs-dist');
      const doc = await pdfjs.getDocument({ data: buffer, disableWorker: true } as Parameters<typeof pdfjs.getDocument>[0]).promise;
      const lines: string[][] = [];
      for (let p = 1; p <= Math.min(doc.numPages, 20); p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        const pageText = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        for (const line of pageText.split(/\r?\n/)) {
          const cols = line.trim().split(/\s{2,}/);
          if (cols.length >= 3) lines.push(cols);
        }
      }
      if (lines.length === 0) {
        self.postMessage({
          error: 'Scanned or image-only PDF detected. Export CSV/XLSX from your bank or enter rows manually.',
        });
        return;
      }
      self.postMessage({
        headers: lines[0] ?? ['Date', 'Description', 'Amount'],
        rawRows: lines.slice(1, MAX_ROWS + 1),
        detectedFormat: 'pdf',
        warnings: [],
      } satisfies ParsedStatementResult);
      return;
    }

    self.postMessage({ error: 'Unsupported statement format. Use CSV, XLSX, or text PDF.' });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : 'Failed to parse statement locally' });
  }
};
