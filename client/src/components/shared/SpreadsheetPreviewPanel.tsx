import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadDocumentFile } from '@/lib/download-document-file';
import {
  buildSpreadsheetPreviewTableHtml,
} from '@/lib/spreadsheet-preview';

type Props = {
  fileUrl: string;
  title?: string;
  className?: string;
};

export default function SpreadsheetPreviewPanel({ fileUrl, title, className = '' }: Props) {
  const [tableHtml, setTableHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const openDownload = useCallback(() => {
    void downloadDocumentFile(fileUrl, title);
  }, [fileUrl, title]);

  const retry = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTableHtml(null);

    buildSpreadsheetPreviewTableHtml(fileUrl, title)
      .then((table) => {
        if (!cancelled) setTableHtml(table);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load spreadsheet preview.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fileUrl, title, reloadKey]);

  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
        <Button type="button" variant="outline" size="sm" onClick={openDownload}>
          <Download className="mr-2 h-4 w-4" />
          Download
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
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={retry}>
                Retry preview
              </Button>
              <Button type="button" onClick={openDownload}>
                Download file
              </Button>
            </div>
          </div>
        ) : tableHtml ? (
          <div className="sheet-preview-scroll h-full min-h-[min(55dvh,720px)] overflow-auto bg-slate-50 p-3">
            <div
              className="sheet-preview-table-wrap rounded-md bg-white p-2 shadow-sm"
              dangerouslySetInnerHTML={{ __html: tableHtml }}
            />
          </div>
        ) : null}
      </div>
      <style>{`
        .sheet-preview-table-wrap table {
          border-collapse: collapse;
          width: max-content;
          min-width: 100%;
          font-size: 13px;
          background: #fff;
        }
        .sheet-preview-table-wrap td,
        .sheet-preview-table-wrap th {
          border: 1px solid #e2e8f0;
          padding: 6px 8px;
          text-align: left;
          vertical-align: top;
          white-space: nowrap;
        }
        .sheet-preview-table-wrap th {
          background: #f1f5f9;
          font-weight: 600;
          position: sticky;
          top: 0;
          z-index: 1;
        }
        .sheet-preview-table-wrap tr:nth-child(even) td {
          background: #fafafa;
        }
      `}</style>
    </div>
  );
}
