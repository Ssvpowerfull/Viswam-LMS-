import { LoadError } from '@/components/LoadError';
import { loadErrorMessage } from '@/lib/http-error';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Clock, Play, FileText, Loader2, Eye } from 'lucide-react';
import PdfPreviewPanel from '@/components/shared/PdfPreviewPanel';
import SpreadsheetPreviewPanel from '@/components/shared/SpreadsheetPreviewPanel';
import { fetchStudentPeriods, type PeriodContentItem, type SchoolPeriod } from '@/lib/periods';
import { getContentDownloadProxyUrl, normalizeContentFileUrl } from '@/lib/api-config';
import { downloadDocumentFile } from '@/lib/download-document-file';
import { isDesktopApp } from '@/lib/is-desktop-app';
import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOfficeDocumentUrl,
  isPdfPreviewableDocument,
  isSpreadsheetPreviewableDocument,
  type LearningPathItem,
} from '@/lib/learning-path-content';

function toLearningItem(c: PeriodContentItem): LearningPathItem {
  return {
    _id: c.id,
    title: c.title,
    type: c.type,
    fileUrl: c.fileUrl,
    fileUrls: c.fileUrls,
    contentChannel: c.contentChannel,
  };
}

export function StudentPeriodsPanel() {
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewKind, setPreviewKind] = useState<'pdf' | 'spreadsheet' | null>(null);
  const [videoEmbedUrl, setVideoEmbedUrl] = useState<string | null>(null);
  const [videoTitle, setVideoTitle] = useState('');

  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    setLoading(true);
    setLoadError('');
    fetchStudentPeriods()
      .then(setPeriods)
      .catch((err) => setLoadError(loadErrorMessage(err, 'your periods')))
      .finally(() => setLoading(false));
  }, [reloadKey]);

  const closePreviews = () => {
    setPreviewUrl(null);
    setPreviewKind(null);
    setVideoEmbedUrl(null);
  };

  const openContent = (item: PeriodContentItem) => {
    const learningItem = toLearningItem(item);
    const url = contentPlaybackUrl(learningItem);
    if (!url) return;

    if (isLearningPathVideoContent(learningItem)) {
      setPreviewUrl(null);
      setPreviewKind(null);
      setVideoTitle(item.title || 'Video');
      setVideoEmbedUrl(getYouTubeEmbedUrl(url) || normalizeContentFileUrl(url));
      return;
    }

    if (!isDocumentContent(learningItem)) return;

    if (isSpreadsheetPreviewableDocument(learningItem)) {
      closePreviews();
      setPreviewTitle(item.title || 'Document');
      setPreviewKind('spreadsheet');
      setPreviewUrl(url);
      return;
    }

    if (isOfficeDocumentUrl(url)) {
      const downloadUrl = getContentDownloadProxyUrl(url, item.title || 'document');
      if (!downloadUrl) return;
      if (isDesktopApp()) {
        void downloadDocumentFile(url, item.title || 'document');
        return;
      }
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (isPdfPreviewableDocument(learningItem)) {
      closePreviews();
      setPreviewTitle(item.title || 'Textbook');
      setPreviewKind('pdf');
      setPreviewUrl(url);
    }
  };

  if (loading) {
    return (
      <Card className="bg-white rounded-xl shadow-md">
        <CardContent className="py-10 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        </CardContent>
      </Card>
    );
  }

  if (loadError) return <LoadError message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />;

  if (!periods.length) return null;

  return (
    <Card className="bg-white rounded-xl shadow-md border-l-4 border-l-emerald-500">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg font-bold text-gray-900 flex items-center gap-2">
          <Clock className="h-5 w-5 text-emerald-600" />
          My periods
        </CardTitle>
        <p className="text-xs text-gray-600 mt-1">
          What to read or watch in each period today — no timetable times, just your school&apos;s plan.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {periods.map((period) => (
          <div
            key={period.id}
            className="rounded-lg border border-emerald-100 bg-gradient-to-br from-emerald-50/80 to-white p-4"
          >
            <div className="flex items-center gap-2 mb-3">
              <span className="font-bold text-emerald-900">{period.label}</span>
              <Badge variant="outline" className="text-xs border-emerald-200 text-emerald-800">
                {period.contents.length} to do
              </Badge>
            </div>
            {period.contents.length === 0 ? (
              <p className="text-sm text-gray-500">Nothing assigned yet for this period.</p>
            ) : (
              <ul className="space-y-2">
                {period.contents.map((item) => {
                  const learningItem = toLearningItem(item);
                  const isVideo = isLearningPathVideoContent(learningItem);
                  const isPreviewableDoc =
                    isPdfPreviewableDocument(learningItem) ||
                    isSpreadsheetPreviewableDocument(learningItem);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white/90 border border-emerald-100 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-gray-900 truncate">{item.title}</p>
                        <p className="text-xs text-gray-500">
                          {[item.subjectName, item.type].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0 border-emerald-200 text-emerald-800 hover:bg-emerald-50"
                        onClick={() => openContent(item)}
                      >
                        {isVideo ? (
                          <Play className="h-3.5 w-3.5 mr-1" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 mr-1" />
                        )}
                        {isVideo ? 'Watch' : isPreviewableDoc ? 'Preview' : 'Open'}
                        {isPreviewableDoc ? <Eye className="h-3 w-3 ml-1 opacity-60" /> : null}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ))}

        {previewUrl && previewKind ? (
          <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
            <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-800 truncate">{previewTitle}</p>
              <Button type="button" variant="ghost" size="sm" onClick={closePreviews}>
                Close preview
              </Button>
            </div>
            {previewKind === 'pdf' ? (
              <PdfPreviewPanel fileUrl={previewUrl} title={previewTitle} className="min-h-[480px]" />
            ) : (
              <SpreadsheetPreviewPanel
                fileUrl={previewUrl}
                title={previewTitle}
                className="min-h-[480px]"
              />
            )}
          </div>
        ) : null}

        {videoEmbedUrl ? (
          <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-900">
            <div className="px-4 py-2 border-b border-slate-700 bg-slate-800 flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-white truncate">{videoTitle}</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-slate-200 hover:text-white"
                onClick={() => setVideoEmbedUrl(null)}
              >
                Close
              </Button>
            </div>
            {videoEmbedUrl.includes('youtube.com/embed') ? (
              <iframe
                title={videoTitle}
                src={videoEmbedUrl}
                className="w-full aspect-video min-h-[360px]"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <video src={videoEmbedUrl} controls className="w-full max-h-[480px]" />
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
