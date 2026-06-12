import type { TeacherOttVideo } from '@/lib/ott/quota-api';
import { TvFocusable } from './TvFocusable';

type Props = {
  video: TeacherOttVideo;
  onSelect: (video: TeacherOttVideo) => void;
  subtitle?: string;
};

export function TvOttCard({ video, onSelect, subtitle }: Props) {
  const thumb = video.thumbnailUrl?.trim();
  return (
    <TvFocusable
      className="tv-ott-card w-full text-left bg-white/5 hover:bg-white/10 p-0 overflow-hidden"
      onClick={() => onSelect(video)}
    >
      <div className="aspect-video bg-slate-800 relative">
        {thumb ? (
          <img src={thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-white/40 text-sm">No preview</div>
        )}
      </div>
      <div className="p-4">
        <p className="font-semibold text-base leading-snug line-clamp-2">{video.title}</p>
        <p className="text-sm text-white/65 mt-1">
          {subtitle || video.subjectName || 'General'}
          {video.classNumber ? ` · Class ${video.classNumber}` : ''}
        </p>
      </div>
    </TvFocusable>
  );
}
