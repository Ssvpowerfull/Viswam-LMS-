import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  appendPdfViewerChromelessHash,
  getContentAuthToken,
  getContentDownloadProxyUrl,
  getPdfContentPreviewProxyUrl,
  normalizeContentFileUrl,
} from '@/lib/api-config';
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
  const bytes = new Uint8Array(buffer);
  const limit = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i <= limit; i += 1) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46
    ) {
      return true;
    }
  }
  return false;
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
      /* fall through */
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
  { children: ReactNode; onRetry?: () => void },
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
          <p className="text-sm text-muted-foreground">Preview crashed while loading this PDF.</p>
          {this.props.onRetry ? (
            <Button type="button" variant="outline" onClick={this.props.onRetry}>
              Retry preview
            </Button>
          ) : null}
        </div>
      );
    }
    return this.props.children;
  }
}

/** Prefer Chromium's native PDF viewer (reliable in the desktop EXE). */
function NativePdfFrame({ blobUrl, title }: { blobUrl: string; title?: string }) {
  // toolbar=0 hides download / print / menu in Chromium's built-in PDF viewer.
  const src = appendPdfViewerChromelessHash(blobUrl);
  return (
    <object
      data={src}
      type="application/pdf"
      aria-label={title || 'PDF preview'}
      className="h-full min-h-[min(60dvh,720px)] w-full rounded-lg bg-white"
    >
      <iframe
        title={title || 'PDF preview'}
        src={src}
        className="h-full min-h-[min(60dvh,720px)] w-full rounded-lg border-0 bg-white"
      />
    </object>
  );
}

function CanvasPdfPages({
  pdfData,
  pageWidth,
  onFailed,
}: {
  pdfData: ArrayBuffer;
  pageWidth: number;
  onFailed: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    if (pageWidth < 80) return;
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = '';
    setBusy(true);

    (async () => {
      let pdf: pdfjs.PDFDocumentProxy | null = null;
      try {
        pdf = await pdfjs.getDocument({
          data: copyArrayBuffer(pdfData),
          useSystemFonts: true,
          ...{ isEvalSupported: false },
        }).promise;
        if (cancelled) return;
        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
          if (cancelled) break;
          const page = await pdf.getPage(pageNum);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: pageWidth / base.width });
          const canvas = document.createElement('canvas');
          canvas.className = 'mb-4 max-w-full shadow-md bg-white';
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          if (!cancelled) host.appendChild(canvas);
        }
        if (!cancelled && host.childElementCount === 0) onFailed();
      } catch (err) {
        console.error('PDF canvas render failed:', err);
        if (!cancelled) onFailed();
      } finally {
        try {
          await pdf?.destroy();
        } catch {
          /* ignore */
        }
        if (!cancelled) setBusy(false);
      }
    })();

    return () => {
      cancelled = true;
      host.innerHTML = '';
    };
  }, [pdfData, pageWidth, onFailed]);

  return (
    <div className="relative min-h-[min(60dvh,720px)]">
      {busy ? (
        <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin" />
          <span className="text-sm">Rendering pages…</span>
        </div>
      ) : null}
      <div ref={hostRef} className={`flex flex-col items-center ${busy ? 'hidden' : ''}`} />
    </div>
  );
}

function PdfPreviewInner({ fileUrl, title, className = '' }: PdfPreviewPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const desktopApp = isDesktopApp();
  const [pageWidth, setPageWidth] = useState(0);
  const [pdfData, setPdfData] = useState<ArrayBuffer | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  /** Desktop EXE: native iframe. Web: canvas first, iframe fallback. */
  const [useNativeViewer, setUseNativeViewer] = useState(() => desktopApp);

  const localPdf = isLocalPdfUrl(fileUrl);
  const absoluteUrl = localPdf ? fileUrl : normalizeContentFileUrl(fileUrl);

  const retry = useCallback(() => {
    setUseNativeViewer(desktopApp);
    setReloadKey((k) => k + 1);
  }, [desktopApp]);

  const onCanvasFailed = useCallback(() => {
    setUseNativeViewer(true);
  }, []);

  const blobUrl = useMemo(() => {
    if (!pdfData || !useNativeViewer) return null;
    const blob = new Blob([copyArrayBuffer(pdfData)], { type: 'application/pdf' });
    return URL.createObjectURL(blob);
  }, [pdfData, useNativeViewer]);

  useEffect(() => {
    if (!blobUrl) return;
    return () => URL.revokeObjectURL(blobUrl);
  }, [blobUrl]);

  useEffect(() => {
    if (!containerRef.current) return;
    const el = containerRef.current;
    const update = () => {
      const w = el.clientWidth;
      if (w > 80) setPageWidth(Math.min(w - 24, 1400));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const t = window.setTimeout(update, 50);
    return () => {
      ro.disconnect();
      window.clearTimeout(t);
    };
  }, [fileUrl, title, reloadKey]);

  useEffect(() => {
    let cancelled = false;
    setLoadingPdf(true);
    setPdfError(null);
    setPdfData(null);

    fetchPdfBytes(fileUrl, title)
      .then((buf) => {
        if (!cancelled) setPdfData(copyArrayBuffer(buf));
      })
      .catch(() => {
        if (!cancelled) {
          setPdfError('Could not load this PDF in the app. Check your connection and try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fileUrl, title, reloadKey]);

  if (!absoluteUrl) {
    return (
      <p className="p-4 text-center text-sm text-muted-foreground">No file URL for preview.</p>
    );
  }

  return (
    <div className={`flex min-h-0 flex-1 flex-col ${className}`}>
      <div
        ref={containerRef}
        className="relative min-h-[min(60dvh,720px)] flex-1 overflow-hidden rounded-lg border bg-white"
      >
        {loadingPdf ? (
          <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Loading document…</span>
          </div>
        ) : pdfError ? (
          <div className="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
            <p className="text-sm text-slate-600">{pdfError}</p>
            <Button type="button" variant="outline" onClick={retry}>
              Retry preview
            </Button>
          </div>
        ) : pdfData && useNativeViewer && blobUrl ? (
          <NativePdfFrame blobUrl={blobUrl} title={title} />
        ) : pdfData && pageWidth >= 80 ? (
          <div className="h-full overflow-y-auto p-2 sm:p-3">
            <CanvasPdfPages pdfData={pdfData} pageWidth={pageWidth} onFailed={onCanvasFailed} />
          </div>
        ) : pdfData ? (
          <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Preparing preview…</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function PdfPreviewPanel(props: PdfPreviewPanelProps) {
  const [boundaryKey, setBoundaryKey] = useState(0);
  const retry = useCallback(() => {
    setBoundaryKey((k) => k + 1);
  }, []);

  return (
    <PdfPreviewErrorBoundary
      key={`${props.fileUrl}|${props.title || ''}|${boundaryKey}`}
      onRetry={retry}
    >
      <PdfPreviewInner {...props} />
    </PdfPreviewErrorBoundary>
  );
}
