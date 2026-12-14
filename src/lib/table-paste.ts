function cleanCellText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' / ')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function rowsToMarkdownTable(rows: string[][]): string | null {
  const nonEmpty = rows.filter((r) => r.some((c) => c.length > 0));
  if (nonEmpty.length < 2) return null;
  const colCount = Math.max(...nonEmpty.map((r) => r.length));
  if (colCount < 2) return null;

  const padRow = (r: string[]) => {
    const out = [...r];
    while (out.length < colCount) out.push('');
    return out;
  };

  const header = padRow(nonEmpty[0]);
  const separator = Array.from({ length: colCount }, () => '---');
  const body = nonEmpty.slice(1).map(padRow);

  const formatRow = (r: string[]) => `| ${r.join(' | ')} |`;
  return [formatRow(header), formatRow(separator), ...body.map(formatRow)].join('\n');
}

export function extractTableMarkdownFromClipboard(dt: DataTransfer): string | null {
  if (typeof DOMParser !== 'undefined') {
    const html = dt.getData('text/html');
    if (html && /<table[\s>]/i.test(html)) {
      try {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const table = doc.querySelector('table');
        if (table) {
          const rows: string[][] = [];
          const trs = Array.from(table.querySelectorAll('tr'));
          for (const tr of trs) {
            const cells = Array.from(tr.querySelectorAll('th, td'));
            if (cells.length === 0) continue;
            rows.push(
              cells.map((cell) => cleanCellText(cell.textContent || ''))
            );
          }
          const md = rowsToMarkdownTable(rows);
          if (md) return md;
        }
      } catch {
        // fall through to TSV check
      }
    }
  }

  const plain = dt.getData('text/plain');
  if (plain && plain.includes('\t')) {
    const lines = plain
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length >= 2 && lines.every((l) => l.includes('\t'))) {
      const rows = lines.map((l) => l.split('\t').map(cleanCellText));
      return rowsToMarkdownTable(rows);
    }
  }

  return null;
}
