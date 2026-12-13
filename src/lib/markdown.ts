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
      `<code class="rounded bg-zinc-200/70 px-1.5 py-0.5 text-[0.85em] font-mono text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">${code}</code>`
    )
  );

  // Markdown links [label](https://...)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_, label, href) =>
    hold(
      `<a href="${href}" target="_blank" rel="noopener noreferrer" class="text-indigo-600 underline decoration-indigo-500/40 underline-offset-2 hover:text-indigo-500 dark:text-indigo-400">${label}</a>`
    )
  );

  // Auto-linkify bare http(s):// URLs
  out = out.replace(/https?:\/\/[^\s<]+/g, (rawUrl) => {
    const trimmed = rawUrl.replace(/[.,;:!?)]+$/, '');
    const trailing = rawUrl.slice(trimmed.length);
    return (
      `<a href="${trimmed}" target="_blank" rel="noopener noreferrer" class="text-indigo-600 underline decoration-indigo-500/40 underline-offset-2 hover:text-indigo-500 dark:text-indigo-400 break-all">${trimmed}</a>` +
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

export function renderMarkdownToHtml(markdown: string): string {
  const lines = markdown.split('\n');
  const html: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (const line of lines) {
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
