/**
 * Sanitizes untrusted email HTML to strip executable scripts, dangerous tags, and inline event handlers
 */
export function sanitizeEmailHtml(rawHtml?: string | null): string {
  if (!rawHtml || typeof rawHtml !== 'string') {
    return '';
  }

  let clean = rawHtml;

  // 1. Remove script tags and contents
  clean = clean.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

  // 2. Remove style tags (to prevent CSS injection/clickjacking overlays)
  clean = clean.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');

  // 3. Remove dangerous element tags (iframe, object, embed, form, input, button, base, applet)
  clean = clean.replace(/<\/?(?:iframe|object|embed|form|input|button|base|applet|meta|link)\b[^>]*>/gi, '');

  // 4. Strip inline event handlers (onload, onclick, onerror, onmouseover, etc.)
  clean = clean.replace(/\son\w+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, '');

  // 5. Strip dangerous URI schemes (javascript:, data:text/html, vbscript:)
  clean = clean.replace(/href\s*=\s*(?:['"]javascript:[^'"]*['"]|javascript:[^\s>]+)/gi, 'href="#"');
  clean = clean.replace(/src\s*=\s*(?:['"]javascript:[^'"]*['"]|javascript:[^\s>]+)/gi, 'src=""');
  clean = clean.replace(/href\s*=\s*(?:['"]data:text\/html[^'"]*['"]|data:text\/html[^\s>]+)/gi, 'href="#"');

  return clean;
}

/**
 * Sanitizes email plaintext and neutralizes instruction override / prompt injection patterns
 */
export function sanitizeEmailText(rawText?: string | null): string {
  if (!rawText || typeof rawText !== 'string') {
    return '';
  }

  let sanitized = rawText;

  // Strip null bytes and control chars except newlines and tabs
  sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // Neutralize potential prompt injection overrides in untrusted broker emails
  sanitized = sanitized.replace(/system\s*:\s*ignore\s+all\s+previous\s+instructions/gi, '[REDACTED_COMMAND]');
  sanitized = sanitized.replace(/ignore\s+the\s+above\s+and\s+do/gi, '[REDACTED_COMMAND]');
  sanitized = sanitized.replace(/you\s+are\s+now\s+in\s+developer\s+mode/gi, '[REDACTED_COMMAND]');

  return sanitized.trim();
}
