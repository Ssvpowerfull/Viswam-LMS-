import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  getPdfContentPreviewProxyUrl,
  getPdfOpenInNewTabUrl,
  mustProxyPdfOnClient,
  normalizeContentFileUrl,
} from '@/lib/api-config';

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

/** Same fetch strategy as working PDF thumbnails in subject-content-management. */
async function fetchPdfBytes(fileUrl: string, title?: string): Promise<ArrayBuffer> {
  if (isLocalPdfUrl(fileUrl)) {
    const res = await fetch(fileUrl);
    if (!res.ok) throw new Error('PDF_FETCH_FAILED');
    const buf = await res.arrayBuffer();
    if (isPdfBuffer(buf)) return buf;
    throw new Error('PDF_FETCH_FAILED');
  }

  const absolute = normalizeContentFileUrl(fileUrl);
  const proxy = getPdfContentPreviewProxyUrl(fileUrl, title);
  const sameOriginUploads = absolute.startsWith('/uploads/');
  const candidates = (
    mustProxyPdfOnClient(fileUrl) || !sameOriginUploads
      ? [proxy, absolute]
      : [absolute, proxy]
  ).filter(Boolean);
  const seen = new Set<string>();
  const token = typeof window !== 'undefined' ? localStorage.getItem('authToken') || '' : '';

  for (const url of candidates) {
    if (seen.has(url)) continue;
    seen.add(url);

    const isProxyPreview = /\/api\/student\/content-preview/i.test(url);
    const isStaticUpload =
      !isProxyPreview &&
      (/^https?:\/\/[^/]+\/uploads\//i.test(url) || url.startsWith('/uploads/'));
    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: isStaticUpload ? 'omit' : 'include',
        headers:
          !isStaticUpload && token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (isPdfBuffer(buf)) return buf;
    } catch {
      /* try next URL */
    }
  }

  throw new Error('PDF_FETCH_FAILED');
}

class PdfPreviewErrorBoundary extends Component<
  { children: ReactNode; onRetryOpen?: () => void },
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
            Preview crashed while loading this PDF. You can still open it in a new tab.
          </p>
          {this.props.onRetryOpen ? (
            <Button type="button" onClick={this.props.onRetryOpen}>
              Open PDF in new tab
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

  const localPdf = isLocalPdfUrl(fileUrl);
  const absoluteUrl = localPdf ? fileUrl : normalizeContentFileUrl(fileUrl);

  const openInNewTab = useCallback(() => {
    const target = getPdfOpenInNewTabUrl(fileUrl, title);
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  }, [fileUrl, title]);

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
            'Could not download this PDF on the display. Check network or use Open in new tab.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fileUrl, title]);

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
        <Button type="button" variant="outline" size="sm" onClick={openInNewTab}>
          <ExternalLink className="mr-2 h-4 w-4" />
          Open in new tab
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
            <Button type="button" onClick={openInNewTab}>
              Open PDF in new tab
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
  const openInNewTab = useCallback(() => {
    const target = getPdfOpenInNewTabUrl(props.fileUrl, props.title);
    if (target) window.open(target, '_blank', 'noopener,noreferrer');
  }, [props.fileUrl, props.title]);

  return (
    <PdfPreviewErrorBoundary key={`${props.fileUrl}|${props.title || ''}`} onRetryOpen={openInNewTab}>
      <PdfPreviewInner {...props} />
    </PdfPreviewErrorBoundary>
  );
}
