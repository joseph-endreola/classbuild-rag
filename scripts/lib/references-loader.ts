/**
 * Local reference document loader.
 *
 * Reads .txt, .md, .pdf, and .docx files from a folder and returns
 * their extracted text. Per-file read/parse errors are logged but do
 * not abort the whole load.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';

export interface ReferenceDoc {
  filename: string;
  text: string;
}

const SUPPORTED_EXTENSIONS = new Set(['.txt', '.md', '.pdf', '.docx']);

function log(msg: string) {
  console.log(`[${new Date().toLocaleTimeString()}] ${msg}`);
}

async function extractPdf(path: string): Promise<string> {
  // pdf-parse exports CJS — use default interop via dynamic import.
  const mod = (await import('pdf-parse')) as unknown as {
    default: (data: Buffer) => Promise<{ text: string }>;
  };
  const parse = mod.default ?? (mod as unknown as (data: Buffer) => Promise<{ text: string }>);
  const buffer = await readFile(path);
  const result = await parse(buffer);
  return result.text || '';
}

async function extractDocx(path: string): Promise<string> {
  const mod = (await import('mammoth')) as unknown as {
    extractRawText: (opts: { path: string }) => Promise<{ value: string }>;
  };
  const result = await mod.extractRawText({ path });
  return result.value || '';
}

async function extractPlain(path: string): Promise<string> {
  return await readFile(path, 'utf-8');
}

/**
 * Walk a folder and return extracted text for every supported reference file.
 * Errors on individual files are logged and skipped.
 */
export async function loadReferences(folder: string): Promise<ReferenceDoc[]> {
  let entries: string[];
  try {
    entries = await readdir(folder);
  } catch (err) {
    throw new Error(
      `Could not read references folder "${folder}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const docs: ReferenceDoc[] = [];

  for (const name of entries) {
    const ext = extname(name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) continue;

    const full = join(folder, name);

    try {
      const info = await stat(full);
      if (!info.isFile()) continue;

      let text = '';
      if (ext === '.pdf') {
        text = await extractPdf(full);
      } else if (ext === '.docx') {
        text = await extractDocx(full);
      } else {
        text = await extractPlain(full);
      }

      const trimmed = text.trim();
      if (!trimmed) {
        log(`  References: "${name}" produced no text — skipping`);
        continue;
      }

      docs.push({ filename: name, text: trimmed });
    } catch (err) {
      log(`  References: failed to read "${name}" — ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return docs;
}
