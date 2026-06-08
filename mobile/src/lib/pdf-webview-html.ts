import { API_BASE_URL } from '@/src/lib/api';

const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174';

function escapeForHtmlJsString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function extractPdfBase64(pdfSource: string): string | null {
  const trimmed = pdfSource.trim();
  const match = trimmed.match(/^data:application\/pdf;base64,(.+)$/i);
  return match ? match[1] : null;
}

/**
 * Render PDF pages with pdf.js inside WebView (iframe navigations often download on Android).
 */
export function buildPdfWebViewHtml(pdfSource: string): string {
  const base64 = extractPdfBase64(pdfSource);
  const pdfUrl = base64 ? '' : pdfSource.trim();
  const pdfBase64Js = base64 ? escapeForHtmlJsString(base64) : '';
  const pdfUrlJs = pdfUrl ? escapeForHtmlJsString(pdfUrl) : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0" />
  <style>
    html, body { margin: 0; padding: 0; background: #525659; }
    #status {
      color: #fff;
      font-family: system-ui, sans-serif;
      text-align: center;
      padding: 24px 12px;
      font-size: 14px;
    }
    #pages { padding: 8px 0 24px; }
    canvas {
      display: block;
      margin: 0 auto 12px;
      max-width: 100%;
      height: auto;
      background: #fff;
      box-shadow: 0 2px 10px rgba(0,0,0,0.35);
    }
  </style>
</head>
<body>
  <div id="status">Loading document…</div>
  <div id="pages"></div>
  <script src="${PDFJS_CDN}/pdf.min.js"><\/script>
  <script>
    pdfjsLib.GlobalWorkerOptions.workerSrc = '${PDFJS_CDN}/pdf.worker.min.js';

    var PDF_BASE64 = '${pdfBase64Js}';
    var PDF_URL = '${pdfUrlJs}';

    function b64ToUint8Array(b64) {
      var raw = atob(b64);
      var out = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
      return out;
    }

    async function renderPdf() {
      var status = document.getElementById('status');
      var pages = document.getElementById('pages');
      try {
        var loadingTask = PDF_BASE64
          ? pdfjsLib.getDocument({ data: b64ToUint8Array(PDF_BASE64) })
          : pdfjsLib.getDocument({ url: PDF_URL, withCredentials: true });
        var pdf = await loadingTask.promise;
        status.style.display = 'none';
        var scale = Math.min((window.innerWidth || 360) / 595, 2);
        for (var n = 1; n <= pdf.numPages; n += 1) {
          var page = await pdf.getPage(n);
          var viewport = page.getViewport({ scale: Math.max(scale, 0.85) });
          var canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          pages.appendChild(canvas);
          await page.render({
            canvasContext: canvas.getContext('2d'),
            viewport: viewport,
          }).promise;
        }
      } catch (err) {
        status.textContent = 'Could not preview this PDF. Try again after saving.';
      }
    }

    renderPdf();
  <\/script>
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
