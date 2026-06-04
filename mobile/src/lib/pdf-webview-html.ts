import { API_BASE_URL } from '@/src/lib/api';

/** Wrap proxy PDF URL in HTML so Android WebView renders inline instead of downloading. */
export function buildPdfWebViewHtml(pdfUrl: string): string {
  const safe = pdfUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <style>
    html, body { margin: 0; padding: 0; height: 100%; background: #525659; overflow: hidden; }
    iframe, embed { border: 0; width: 100%; height: 100%; }
  </style>
</head>
<body>
  <iframe src="${safe}" title="PDF preview" allow="fullscreen"></iframe>
</body>
</html>`;
}

export function pdfWebViewBaseUrl(): string {
  try {
    return new URL(API_BASE_URL).origin;
  } catch {
    return API_BASE_URL;
  }
}
