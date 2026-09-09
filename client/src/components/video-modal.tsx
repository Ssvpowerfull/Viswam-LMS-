import { useState, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Play, Pause, Clock, BookOpen, Star, Share2, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import YouTubePlayer from '@/components/youtube-player';

interface VideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  video: {
    id: string;
    title: string;
    description: string;
    duration: number;
    subject: string;
    youtubeUrl?: string;
    videoUrl?: string;
    isYouTubeVideo?: boolean;
  } | null;
}

const VideoModal = ({ isOpen, onClose, video }: VideoModalProps) => {
  const [calculatedDuration, setCalculatedDuration] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showPlayButton, setShowPlayButton] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Reset video state when modal opens/closes or video changes
  useEffect(() => {
    if (isOpen && video && videoRef.current) {
      setIsPlaying(false);
      setShowPlayButton(true);
      videoRef.current.currentTime = 0;
    }
  }, [isOpen, video?.id]);

  if (!video) return null;

  // Calculate duration from video element if duration is 0 or missing
  const handleVideoLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const videoElement = e.currentTarget;
    if ((!video.duration || video.duration === 0) && videoElement.duration) {
      const durationInMinutes = Math.round(videoElement.duration / 60);
      if (durationInMinutes > 0) {
        setCalculatedDuration(durationInMinutes);
      }
    }
  };

  // Handle play/pause
  const handlePlayPause = async () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
        setShowPlayButton(true);
      } else {
        try {
          await videoRef.current.play();
          setIsPlaying(true);
          setShowPlayButton(false);
        } catch (error) {
          console.error('Error playing video:', error);
        }
      }
    }
  };

  // Handle video play/pause events
  const handlePlay = () => {
    setIsPlaying(true);
    setShowPlayButton(false);
  };

  const handlePause = () => {
    setIsPlaying(false);
    setShowPlayButton(true);
  };

  // Use calculated duration if available, otherwise use video.duration
  const displayDuration = calculatedDuration || (video.duration && video.duration > 0 ? video.duration : 0);

  // Extract YouTube video ID from URL
  const extractYouTubeId = (url: string): string | null => {
    if (!url) return null;
    
    // Handle full YouTube URLs
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
    const match = url.match(regExp);
    if (match && match[2].length === 11) {
      return match[2];
    }
    
    // Handle partial URLs like "com/watch?v=rducf9ajg0e"
    const partialMatch = url.match(/watch\?v=([a-zA-Z0-9_-]{11})/);
    if (partialMatch) {
      return partialMatch[1];
    }
    
    // Handle youtu.be short URLs
    const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
    if (shortMatch) {
      return shortMatch[1];
    }
    
    return null;
  };

  // Check if video is a YouTube video
  const youtubeId = video.youtubeUrl ? extractYouTubeId(video.youtubeUrl) : (video.videoUrl ? extractYouTubeId(video.videoUrl) : null);
  const isYouTube = video.isYouTubeVideo || !!youtubeId;
  const youtubeUrl = video.youtubeUrl || (youtubeId ? `https://www.youtube.com/watch?v=${youtubeId}` : null);

  const handleShare = () => {
    const shareUrl = isYouTube && youtubeUrl ? youtubeUrl : (video.videoUrl || window.location.href);
    if (navigator.share) {
      navigator.share({
        title: video.title,
        text: video.description,
        url: shareUrl
      });
    } else {
      navigator.clipboard.writeText(shareUrl);
      // You could add a toast notification here
    }
  };

  const handleDownload = () => {
    const sourceUrl = isYouTube && youtubeUrl ? youtubeUrl : video.videoUrl;
    if (!sourceUrl) return;
    if (isYouTube) {
      window.open(sourceUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    const link = document.createElement('a');
    link.href = sourceUrl;
    link.download = `${video.title || 'video'}.mp4`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-6xl w-full max-h-[95vh] p-0 overflow-y-auto bg-white flex flex-col">
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="h-full flex flex-col"
            >
              <DialogHeader className="relative p-3 sm:p-4 lg:p-6 pb-4 bg-white border-b border-gray-100">
                <div className="relative z-10 pr-8">
                  <motion.div
                    initial={{ y: -20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.1 }}
                  >
                    <DialogTitle className="text-xl sm:text-2xl font-bold text-gray-900 mb-2">
                      {video.title}
                    </DialogTitle>
                  </motion.div>
                  <motion.div
                    initial={{ y: -20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.2 }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Badge variant="secondary" className="bg-gray-100 text-gray-900 border-gray-200">
                      <BookOpen className="w-3 h-3 mr-1" />
                      {video.subject}
                    </Badge>
                    {displayDuration > 0 && (
                      <Badge variant="secondary" className="bg-gray-100 text-gray-900 border-gray-200">
                        <Clock className="w-3 h-3 mr-1" />
                        {displayDuration} min
                      </Badge>
                    )}
                    <Badge variant="secondary" className="bg-gray-100 text-gray-900 border-gray-200">
                      <Star className="w-3 h-3 mr-1" />
                      Premium
                    </Badge>
                  </motion.div>
                </div>
              </DialogHeader>
              
              {/* Epic Video Player Section */}
              <motion.div
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.4 }}
                className="flex-1 p-4 pt-4 relative min-h-0 flex flex-col overflow-y-auto bg-white"
              >
                <div className="flex-1 relative group min-h-0">
                  <div className="relative w-full h-full bg-black rounded-xl overflow-hidden shadow-lg border border-gray-200">
                    {isYouTube && youtubeUrl ? (
                      <YouTubePlayer 
                        videoUrl={youtubeUrl}
                        title={video.title}
                        className="w-full h-full"
                        trackUsage
                      />
                    ) : video.videoUrl ? (
                      <div className="w-full h-full relative flex items-center justify-center">
                        <video 
                          ref={videoRef}
                          className="w-full h-full object-contain"
                          controls
                          preload="metadata"
                          onLoadedMetadata={handleVideoLoadedMetadata}
                          onPlay={handlePlay}
                          onPause={handlePause}
                          onClick={handlePlayPause}
                        >
                          <source src={video.videoUrl} type="video/mp4" />
                          <source src={video.videoUrl} type="video/webm" />
                          Your browser does not support the video tag.
                        </video>
                        {/* Play/Pause Button Overlay - Shows when paused or on hover */}
                        {(showPlayButton || !isPlaying) && (
                          <div 
                            className="absolute inset-0 flex items-center justify-center bg-black/20 transition-opacity duration-300 cursor-pointer z-10"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayPause();
                            }}
                          >
                          <motion.div
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.95 }}
                              className="w-20 h-20 bg-white/90 rounded-full flex items-center justify-center shadow-2xl hover:bg-white"
                          >
                              {isPlaying ? (
                                <Pause className="w-10 h-10 text-sky-600" />
                              ) : (
                                <Play className="w-10 h-10 text-sky-600 ml-1" fill="currentColor" />
                              )}
                          </motion.div>
                        </div>
                        )}
                      </div>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gray-100">
                        <motion.div
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ delay: 0.5 }}
                          className="text-center"
                        >
                          <div className="w-20 h-20 bg-gray-300 rounded-full flex items-center justify-center mx-auto mb-4">
                            <Play className="w-10 h-10 text-gray-700" />
                          </div>
                          <p className="text-gray-900 text-base sm:text-lg font-medium mb-2">Video not available</p>
                          <p className="text-gray-600">No video URL provided</p>
                        </motion.div>
                      </div>
                    )}
                  </div>
                </div>
                
                {/* Epic Description Section */}
                {video.description && (
                  <motion.div
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.6 }}
                    className="mt-4 p-4 bg-white rounded-2xl border border-gray-200 shadow-sm flex-shrink-0 max-h-[200px] overflow-y-auto"
                  >
                    <div className="flex items-center mb-4">
                      <div className="w-6 h-6 sm:w-7 sm:h-7 lg:w-8 lg:h-8 bg-gray-200 rounded-full flex items-center justify-center mr-3">
                        <BookOpen className="w-3 h-3 sm:w-4 sm:h-4 text-gray-700" />
                      </div>
                      <h3 className="text-lg sm:text-xl font-bold text-gray-900">Description</h3>
                    </div>
                    <p className="text-gray-900 leading-relaxed">{video.description}</p>
                    
                    {/* Action Buttons */}
                    <div className="flex items-center space-x-4 mt-6">
                      <Button
                        variant="outline"
                        className="border-gray-300 text-gray-900 hover:bg-gray-100 backdrop-blur-sm"
                        onClick={handleDownload}
                      >
                        <Download className="w-3 h-3 sm:w-4 sm:h-4 mr-2" />
                        {isYouTube ? 'Open Video' : 'Download'}
                      </Button>
                      <Button
                        variant="outline"
                        className="border-gray-300 text-gray-900 hover:bg-gray-100 backdrop-blur-sm"
                        onClick={handleShare}
                      >
                        <Share2 className="w-3 h-3 sm:w-4 sm:h-4 mr-2" />
                        Share
                      </Button>
                    </div>
                  </motion.div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
};

export default VideoModal;

