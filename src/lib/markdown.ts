function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInline(text: string): string {
  let out = escapeHtml(text);
  const tokens: string[] = [];
  const hold = (html: string) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000TRAY_TOKEN_${idx}\u0000`;
  };

  // Inline code
  out = out.replace(/`([^`]+)`/g, (_, code) =>
    hold(
      `<code class="rounded bg-[var(--tray-surface-2)] px-1.5 py-0.5 text-[0.85em] font-mono text-[var(--tray-ink)]">${code}</code>`
    )
  );

  // Markdown links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_, label, href) =>
    hold(
      `<a href="${href}" target="_blank" rel="noopener noreferrer" class="text-[var(--tray-accent)] underline decoration-[var(--tray-accent)]/40 underline-offset-2 hover:opacity-80">${label}</a>`
    )
  );

  // Auto-linkify bare http(s):// URLs
  out = out.replace(/https?:\/\/[^\s<]+/g, (rawUrl) => {
    const trimmed = rawUrl.replace(/[.,;:!?)]+$/, '');
    const trailing = rawUrl.slice(trimmed.length);
    return (
      `<a href="${trimmed}" target="_blank" rel="noopener noreferrer" class="text-[var(--tray-accent)] underline decoration-[var(--tray-accent)]/40 underline-offset-2 hover:opacity-80 break-all">${trimmed}</a>` +
      trailing
    );
  });

  // Restore held tokens
  out = out.replace(/\u0000TRAY_TOKEN_(\d+)\u0000/g, (_, i) => tokens[Number(i)] || '');

  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold">$1</strong>');
  // Italic
  out = out.replace(/\*([^*]+)\*/g, '<em class="italic">$1</em>');
  return out;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.replace(/\\\|/g, '|').trim());
}

export function renderMarkdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        html.push(
          `<pre class="my-2 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-100/80 p-3 text-xs font-mono text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"><code>${escapeHtml(
            codeLines.join('\n')
          )}</code></pre>`
        );
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    // GFM Markdown table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim())
    ) {
      const headers = parseTableRow(line);
      i += 1; // skip separator
      const bodyRows: string[][] = [];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        i += 1;
        bodyRows.push(parseTableRow(lines[i]));
      }
      const ths = headers
        .map(
          (h) =>
            `<th class="border-b border-[var(--tray-border)] bg-[var(--tray-surface-2)]/70 px-3 py-2 text-left text-xs font-semibold text-[var(--tray-ink)]">${renderInline(
              h
            )}</th>`
        )
        .join('');
      const trs = bodyRows
        .map(
          (row) =>
            `<tr class="border-b border-[var(--tray-border)]/60 last:border-b-0">${headers
              .map(
                (_, idx) =>
                  `<td class="px-3 py-2 text-xs text-[var(--tray-ink)]/90">${renderInline(
                    row[idx] ?? ''
                  )}</td>`
              )
              .join('')}</tr>`
        )
        .join('');
      html.push(
        `<div class="my-2 overflow-x-auto rounded-xl border border-[var(--tray-border)]"><table class="w-full border-collapse text-left"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
      );
      continue;
    }

    if (/^###\s+/.test(line)) {
      html.push(
        `<h3 class="mt-2 mb-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">${renderInline(
          line.replace(/^###\s+/, '')
        )}</h3>`
      );
    } else if (/^##\s+/.test(line)) {
      html.push(
        `<h2 class="mt-2.5 mb-1 text-base font-semibold text-zinc-900 dark:text-zinc-100">${renderInline(
          line.replace(/^##\s+/, '')
        )}</h2>`
      );
    } else if (/^#\s+/.test(line)) {
      html.push(
        `<h1 class="mt-2.5 mb-1.5 text-lg font-semibold text-zinc-900 dark:text-zinc-100">${renderInline(
          line.replace(/^#\s+/, '')
        )}</h1>`
      );
    } else if (/^[-*]\s+\[[xX]\]\s+/.test(line)) {
      html.push(
        `<div class="flex items-start gap-2 py-0.5 text-sm text-zinc-500 line-through dark:text-zinc-400"><span class="mt-1 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border border-indigo-500 bg-indigo-500 text-[10px] text-white">✓</span><span>${renderInline(
          line.replace(/^[-*]\s+\[[xX]\]\s+/, '')
        )}</span></div>`
      );
    } else if (/^[-*]\s+\[\s\]\s+/.test(line)) {
      html.push(
        `<div class="flex items-start gap-2 py-0.5 text-sm"><span class="mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded border border-zinc-400 dark:border-zinc-600"></span><span>${renderInline(
          line.replace(/^[-*]\s+\[\s\]\s+/, '')
        )}</span></div>`
      );
    } else if (/^[-*]\s+/.test(line)) {
      html.push(
        `<div class="flex items-start gap-2 py-0.5 text-sm"><span class="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500"></span><span>${renderInline(
          line.replace(/^[-*]\s+/, '')
        )}</span></div>`
      );
    } else if (line.trim() === '') {
      html.push('<div class="h-2"></div>');
    } else {
      html.push(`<p class="text-sm leading-relaxed">${renderInline(line)}</p>`);
    }
  }

  if (inCodeBlock && codeLines.length > 0) {
    html.push(
      `<pre class="my-2 overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-100/80 p-3 text-xs font-mono text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"><code>${escapeHtml(
        codeLines.join('\n')
      )}</code></pre>`
    );
  }

  return html.join('\n');
}
