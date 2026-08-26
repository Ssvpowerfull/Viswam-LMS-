import { API_BASE_URL } from '@/src/lib/api';

/**
 * Embedding base64 into the HTML string blanks / crashes the Android WebView renderer
 * well below 1MB on some devices (e.g. MIUI). Inline only tiny files; chunk-inject the rest.
 */
const MAX_INLINE_BASE64_CHARS = 200_000;

const PDFJS_VERSION = '3.11.174';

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

function pdfJsScriptBases(): string[] {
  const bases: string[] = [];
  try {
    const origin = new URL(API_BASE_URL).origin.replace(/\/$/, '');
    // Prefer LMS host — Android boxes often reach the API but block public CDNs.
    bases.push(`${origin}/vendor/pdfjs`);
  } catch {
    /* ignore */
  }
  bases.push(
    `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build`,
    `https://unpkg.com/pdfjs-dist@${PDFJS_VERSION}/build`,
    `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}`,
  );
  return bases;
}

/**
 * Render PDF pages with pdf.js inside WebView (iframe navigations often download on Android).
 * Large drafts: stream base64 in chunks via injected JS instead of embedding the whole file in HTML.
 */
export function buildPdfWebViewHtml(pdfSource: string): string {
  const base64 = extractPdfBase64(pdfSource);
  const pdfUrl = base64 ? '' : pdfSource.trim();
  const useChunkedBase64 = Boolean(base64 && base64.length > MAX_INLINE_BASE64_CHARS);
  const pdfBase64Js =
    base64 && !useChunkedBase64 ? escapeForHtmlJsString(base64) : '';
  const pdfUrlJs = pdfUrl ? escapeForHtmlJsString(pdfUrl) : '';
  const waitForChunks = useChunkedBase64 ? 'true' : 'false';
  const scriptBasesJson = JSON.stringify(pdfJsScriptBases());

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
  <script>
    function reportPdfError(message) {
      try {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(
            JSON.stringify({ type: 'pdf-preview-error', message: String(message || 'unknown') })
          );
        }
      } catch (e) {}
    }

    var PDF_BASE64 = '${pdfBase64Js}';
    var PDF_URL = '${pdfUrlJs}';
    var WAIT_FOR_CHUNKS = ${waitForChunks};
    var CHUNK_PARTS = [];
    var CHUNK_READY = false;
    var CHUNKS_DONE = false;
    var PDFJS_BASES = ${scriptBasesJson};
    var pdfJsReady = false;

    function b64ToUint8Array(b64) {
      var raw = atob(b64);
      var out = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
      return out;
    }

    window.__appendPdfChunk = function(part) {
      if (CHUNKS_DONE) return;
      if (typeof part === 'string' && part.length) CHUNK_PARTS.push(part);
    };
    window.__finishPdfChunks = function() {
      if (CHUNKS_DONE) return;
      CHUNKS_DONE = true;
      CHUNK_READY = true;
      PDF_BASE64 = CHUNK_PARTS.join('');
      CHUNK_PARTS = [];
      renderPdf();
    };

    async function renderPdf() {
      var status = document.getElementById('status');
      var pages = document.getElementById('pages');
      if (!pdfJsReady) {
        status.textContent = 'Loading document…';
        return;
      }
      if (WAIT_FOR_CHUNKS && !CHUNK_READY && !PDF_BASE64) {
        status.textContent = 'Loading document…';
        return;
      }
      if (typeof pdfjsLib === 'undefined') {
        status.textContent = 'Could not load the PDF viewer.';
        reportPdfError('pdfjs unavailable');
        return;
      }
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
        status.textContent = 'Could not preview this PDF.';
        reportPdfError(err && err.message ? err.message : err);
      }
    }

    function onPdfJsLoaded(base) {
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = base + '/pdf.worker.min.js';
      } catch (e) {}
      pdfJsReady = true;
      if (!WAIT_FOR_CHUNKS) renderPdf();
      else if (CHUNK_READY || PDF_BASE64) renderPdf();
    }

    function loadPdfJs(index) {
      var status = document.getElementById('status');
      if (index >= PDFJS_BASES.length) {
        status.textContent = 'Could not load the PDF viewer.';
        reportPdfError('pdfjs failed to load from LMS and CDNs');
        return;
      }
      var base = PDFJS_BASES[index];
      var s = document.createElement('script');
      s.async = true;
      s.src = base + '/pdf.min.js';
      s.onload = function() {
        if (typeof pdfjsLib === 'undefined') {
          loadPdfJs(index + 1);
          return;
        }
        onPdfJsLoaded(base);
      };
      s.onerror = function() { loadPdfJs(index + 1); };
      document.head.appendChild(s);
    }

    loadPdfJs(0);
  <\/script>
</body>
</html>`;
}

/** True when HTML should wait for injected base64 chunks (large drafts). */
export function pdfWebViewNeedsChunkedInjection(pdfSource: string): boolean {
  const base64 = extractPdfBase64(pdfSource);
  return Boolean(base64 && base64.length > MAX_INLINE_BASE64_CHARS);
}

/** Build JS that pushes base64 chunks then starts render. */
export function buildPdfBase64ChunkInjectScript(pdfSource: string): string {
  const base64 = extractPdfBase64(pdfSource);
  if (!base64) return '';
  const chunkSize = 200_000;
  const parts: string[] = [];
  for (let i = 0; i < base64.length; i += chunkSize) {
    parts.push(escapeForHtmlJsString(base64.slice(i, i + chunkSize)));
  }
  return `
(function(){
  try {
    if (typeof window.__appendPdfChunk !== 'function') return;
    ${parts.map((p) => `window.__appendPdfChunk('${p}');`).join('\n    ')}
    if (typeof window.__finishPdfChunks === 'function') window.__finishPdfChunks();
  } catch (e) {}
})();
true;
`;
}

export function pdfWebViewBaseUrl(): string {
  try {
    return new URL(API_BASE_URL).origin;
  } catch {
    return API_BASE_URL;
  }
}
