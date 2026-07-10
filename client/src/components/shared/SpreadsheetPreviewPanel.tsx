import { useCallback, useEffect, useState } from 'react';
import { Download, ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getContentDownloadProxyUrl } from '@/lib/api-config';
import { buildSpreadsheetPreviewHtml } from '@/lib/spreadsheet-preview';

type Props = {
  fileUrl: string;
  title?: string;
  className?: string;
};

export default function SpreadsheetPreviewPanel({ fileUrl, title, className = '' }: Props) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const downloadUrl = getContentDownloadProxyUrl(fileUrl, title);

  const openDownload = useCallback(() => {
    if (downloadUrl) window.open(downloadUrl, '_blank', 'noopener,noreferrer');
  }, [downloadUrl]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setHtml(null);

    buildSpreadsheetPreviewHtml(fileUrl, title)
      .then((preview) => {
        if (!cancelled) setHtml(preview);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load spreadsheet preview. Try downloading the file instead.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fileUrl, title]);

  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
        <Button type="button" variant="outline" size="sm" onClick={openDownload}>
          <Download className="mr-2 h-4 w-4" />
          Download file
        </Button>
      </div>

      <div className="min-h-[min(55dvh,720px)] flex-1 overflow-hidden rounded-lg border bg-white">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-sm">Loading spreadsheet…</span>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button type="button" onClick={openDownload}>
              <ExternalLink className="mr-2 h-4 w-4" />
              Download file
            </Button>
          </div>
        ) : html ? (
          <iframe
            title={title || 'Spreadsheet preview'}
            srcDoc={html}
            className="h-full min-h-[min(55dvh,720px)] w-full border-0"
            sandbox="allow-same-origin"
          />
        ) : null}
      </div>
    </div>
  );
}
