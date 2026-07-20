import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  getContentAuthToken,
  getContentDownloadProxyUrl,
  getPdfContentPreviewProxyUrl,
  getPdfOpenInNewTabUrl,
  normalizeContentFileUrl,
} from '@/lib/api-config';
import { downloadDocumentFile } from '@/lib/download-document-file';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { toSameOriginUploadPath } from '@/lib/media-url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPreviewPanelProps {
  fileUrl: string;
  title?: string;
  className?: string;
}

function isPdfBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 5) return false;
  const h = new Uint8Array(buffer, 0, 5);
  return (
    h[0] === 0x25 &&
    h[1] === 0x50 &&
    h[2] === 0x44 &&
    h[3] === 0x46 &&
    h[4] === 0x2d
  );
}

function isLocalPdfUrl(fileUrl: string): boolean {
  const raw = fileUrl?.trim() || '';
  return raw.startsWith('blob:') || raw.startsWith('data:');
}

function copyArrayBuffer(source: ArrayBuffer): ArrayBuffer {
  const copy = new ArrayBuffer(source.byteLength);
  new Uint8Array(copy).set(new Uint8Array(source));
  return copy;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function resolveFetchUrl(url: string): string {
  if (!url.startsWith('/') || typeof window === 'undefined') return url;
  return `${window.location.origin}${url}`;
}

/** Same authenticated / Electron strategy as spreadsheet preview (works in the desktop EXE). */
function pdfFetchCandidates(fileUrl: string, title?: string): string[] {
  const absolute = normalizeContentFileUrl(fileUrl);
  const downloadProxy = getContentDownloadProxyUrl(fileUrl, title);
  const previewProxy = getPdfContentPreviewProxyUrl(fileUrl, title);

  const sameOrigin: string[] = [];
  const sameOriginPath = toSameOriginUploadPath(absolute);
  if (sameOriginPath.startsWith('/uploads/')) sameOrigin.push(sameOriginPath);
  if (absolute.startsWith('/uploads/') && !sameOrigin.includes(absolute)) {
    sameOrigin.push(absolute);
  }

  const remote: string[] = [downloadProxy, previewProxy].filter(Boolean);
  if (
    absolute &&
    !absolute.startsWith('/uploads/') &&
    !sameOrigin.includes(absolute) &&
    !remote.includes(absolute)
  ) {
    remote.push(absolute);
  }

  return [...remote, ...sameOrigin];
}

async function fetchUrlAsArrayBuffer(url: string, token: string): Promise<ArrayBuffer | null> {
  const fetchUrl = resolveFetchUrl(url);

  if (isDesktopApp() && window.viswamDesktop?.fetchBinaryFromUrl) {
    try {
      const res = await window.viswamDesktop.fetchBinaryFromUrl(fetchUrl);
      if (res.ok && res.base64) return base64ToArrayBuffer(res.base64);
    } catch {
      /* fall through to renderer fetch */
    }
  }

  const isApiProxy = /\/api\/student\/content-(download|preview)/i.test(url);
  const isStaticUpload =
    !isApiProxy &&
    (url.startsWith('/uploads/') || /^https?:\/\/[^/]+\/uploads\//i.test(fetchUrl));

  try {
    const res = await fetch(fetchUrl, {
      method: 'GET',
      credentials: isStaticUpload ? 'omit' : 'include',
      headers: !isStaticUpload && token ? { Authorization: `Bearer ${token}` } : undefined,
      redirect: 'follow',
    });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function fetchPdfBytes(fileUrl: string, title?: string): Promise<ArrayBuffer> {
  if (isLocalPdfUrl(fileUrl)) {
    const res = await fetch(fileUrl);
    if (!res.ok) throw new Error('PDF_FETCH_FAILED');
    const buf = await res.arrayBuffer();
    if (isPdfBuffer(buf)) return buf;
    throw new Error('PDF_FETCH_FAILED');
  }

  const candidates = pdfFetchCandidates(fileUrl, title);
  const token = getContentAuthToken();
  const seen = new Set<string>();

  for (const url of candidates) {
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const buf = await fetchUrlAsArrayBuffer(url, token);
    if (!buf) continue;
    if (isPdfBuffer(buf)) return buf;
  }

  throw new Error('PDF_FETCH_FAILED');
}

class PdfPreviewErrorBoundary extends Component<
  { children: ReactNode; onRetryOpen?: () => void; desktopApp?: boolean },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('PDF preview crashed:', error);
  }

  componentDidUpdate(prevProps: { children: ReactNode }) {
    if (prevProps.children !== this.props.children && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
          <p className="text-sm text-muted-foreground">
            {this.props.desktopApp
              ? 'Preview crashed while loading this PDF. You can still download the file.'
              : 'Preview crashed while loading this PDF. You can still open it in a new tab.'}
          </p>
          {this.props.onRetryOpen ? (
            <Button type="button" onClick={this.props.onRetryOpen}>
              {this.props.desktopApp ? 'Download PDF' : 'Open PDF in new tab'}
            </Button>
          ) : null}
        </div>
      );
    }
    return this.props.children;
  }
}

function PdfPreviewInner({ fileUrl, title, className = '' }: PdfPreviewPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const [pageWidth, setPageWidth] = useState(720);
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const desktopApp = isDesktopApp();

  const localPdf = isLocalPdfUrl(fileUrl);
  const absoluteUrl = localPdf ? fileUrl : normalizeContentFileUrl(fileUrl);

  const openFallback = useCallback(() => {
    if (desktopApp) {
      void downloadDocumentFile(fileUrl, title || 'document.pdf');
      return;
    }
    const target = getPdfOpenInNewTabUrl(fileUrl, title);
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  }, [desktopApp, fileUrl, title]);

  useEffect(() => {
    if (!containerRef.current) return;
    const el = containerRef.current;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setPageWidth(Math.min(w - 24, 1400));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fileUrl, title]);

  useEffect(() => {
    let cancelled = false;
    setLoadingPdf(true);
    setPdfError(null);
    setPdfData(null);
    if (canvasHostRef.current) canvasHostRef.current.innerHTML = '';

    fetchPdfBytes(fileUrl, title)
      .then((buf) => {
        if (!cancelled) setPdfData(copyArrayBuffer(buf));
      })
      .catch(() => {
        if (!cancelled) {
          setPdfError(
            desktopApp
              ? 'Could not load this PDF in the app. Try downloading the file.'
              : 'Could not download this PDF on the display. Check network or use Open in new tab.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [desktopApp, fileUrl, title]);

  useEffect(() => {
    if (!pdfData || pdfError || !canvasHostRef.current) return;
    if (pageWidth < 80) return;

    let cancelled = false;
    const host = canvasHostRef.current;
    host.innerHTML = '';

    (async () => {
      if (cancelled) return;

      // Always pass a fresh copy — pdf.js may detach the ArrayBuffer.
      const pdf = await pdfjs.getDocument({ data: copyArrayBuffer(pdfData) }).promise;
      try {
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
          if (cancelled) break;
          const page = await pdf.getPage(pageNum);
          const base = page.getViewport({ scale: 1 });
          const scale = pageWidth / base.width;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.className = 'mb-4 max-w-full shadow-md bg-white';
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          if (!cancelled) host.appendChild(canvas);
        }
      } finally {
        await pdf.destroy();
      }
    })().catch((err) => {
      console.error('PDF render failed:', err);
      if (!cancelled) {
        setPdfError('Could not render this PDF. The file may be damaged or unsupported on this display.');
      }
    });

    return () => {
      cancelled = true;
      host.innerHTML = '';
    };
  }, [pdfData, pdfError, pageWidth]);

  if (!absoluteUrl) {
    return (
      <p className="p-4 text-center text-sm text-muted-foreground">No file URL for preview.</p>
    );
  }

  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
        <Button type="button" variant="outline" size="sm" onClick={openFallback}>
          {desktopApp ? (
            <>
              <Download className="mr-2 h-4 w-4" />
              Download
            </>
          ) : (
            <>
              <ExternalLink className="mr-2 h-4 w-4" />
              Open in new tab
            </>
          )}
        </Button>
      </div>

      <div
        ref={containerRef}
        className="min-h-[min(55dvh,720px)] flex-1 overflow-y-auto overflow-x-hidden rounded-lg border bg-white p-2 sm:p-3"
      >
        {loadingPdf ? (
          <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Loading document…</span>
          </div>
        ) : pdfError ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center px-4">
            <p className="text-sm text-muted-foreground">{pdfError}</p>
            <Button type="button" onClick={openFallback}>
              {desktopApp ? 'Download PDF' : 'Open PDF in new tab'}
            </Button>
          </div>
        ) : (
          <div ref={canvasHostRef} className="flex flex-col items-center" />
        )}
      </div>
    </div>
  );
}

export default function PdfPreviewPanel(props: PdfPreviewPanelProps) {
  const desktopApp = isDesktopApp();
  const openFallback = useCallback(() => {
    if (desktopApp) {
      void downloadDocumentFile(props.fileUrl, props.title || 'document.pdf');
      return;
    }
    const target = getPdfOpenInNewTabUrl(props.fileUrl, props.title);
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  }, [desktopApp, props.fileUrl, props.title]);

  return (
    <PdfPreviewErrorBoundary
      key={`${props.fileUrl}|${props.title || ''}`}
      onRetryOpen={openFallback}
      desktopApp={desktopApp}
    >
      <PdfPreviewInner {...props} />
    </PdfPreviewErrorBoundary>
  );
}
