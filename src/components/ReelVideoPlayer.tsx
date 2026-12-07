import { useEffect, useRef, useState } from 'react';
import { Heart, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import type { SocialVideo } from '../types/vibes';

interface ReelVideoPlayerProps {
  video: SocialVideo;
  authorName: string;
  isActive: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onDoubleTapLike?: () => void;
}

export function ReelVideoPlayer({
  video,
  authorName,
  isActive,
  muted,
  onToggleMute,
  onDoubleTapLike,
}: ReelVideoPlayerProps) {
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [heartBurst, setHeartBurst] = useState<{ x: number; y: number; key: number } | null>(null);
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const lastTapRef = useRef<number>(0);
  const tapTimerRef = useRef<number | null>(null);

  // Reset progress when reel becomes active
  useEffect(() => {
    setProgress(0);
    setPaused(false);
  }, [video.id, isActive]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  // Real <video> sync if videoUrl exists
  useEffect(() => {
    const el = nativeVideoRef.current;
    if (!el) return;
    el.muted = muted;
    if (isActive && !paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [isActive, paused, muted, video.id]);

  // Smooth kinetic playback timer for editorial portrait reels
  useEffect(() => {
    if (video.videoUrl || !isActive || paused) return;
    const durationMs = (video.durationSec || 15) * 1000;
    const stepMs = 80;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (stepMs / durationMs) * 100;
        return next >= 100 ? 0 : next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [video.videoUrl, video.durationSec, isActive, paused]);

  function handleSurfaceTap(e: React.MouseEvent<HTMLDivElement>) {
    const now = Date.now();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (now - lastTapRef.current < 260) {
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      triggerHaptic('medium');
      setHeartBurst({ x, y, key: now });
      window.setTimeout(() => setHeartBurst(null), 650);
      onDoubleTapLike?.();
      return;
    }

    lastTapRef.current = now;
    tapTimerRef.current = window.setTimeout(() => {
      setPaused((p) => !p);
      tapTimerRef.current = null;
    }, 230);
  }

  const elapsedSec = Math.floor((progress / 100) * (video.durationSec || 15));
  const formatTime = (s: number) => `0:${String(s).padStart(2, '0')}`;

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#0D0D11] select-none cursor-pointer group"
      onClick={handleSurfaceTap}
    >
      {video.videoUrl ? (
        <video
          ref={nativeVideoRef}
          src={video.videoUrl}
          loop
          playsInline
          muted={muted}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (el.duration) setProgress((el.currentTime / el.duration) * 100);
          }}
          className="w-full h-full object-cover"
        />
      ) : video.coverImageUrl && !imgFailed ? (
        <img
          src={video.coverImageUrl}
          alt={`${authorName} — ${video.title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover will-change-transform transition-transform duration-300"
          style={{
            transform: isActive && !paused ? `scale(${1.02 + (progress / 100) * 0.08})` : 'scale(1.02)',
            transition: 'transform 180ms linear',
          }}
        />
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-center p-8 text-center"
          style={{
            background: `radial-gradient(circle at 30% 25%, ${video.accentColor}44, transparent 60%), linear-gradient(160deg, #17171D 0%, #09090B 100%)`,
          }}
        >
          <div className="w-24 h-24 rounded-full border border-white/15 bg-white/5 flex items-center justify-center mb-4">
            <span className="font-display text-3xl text-white">{authorName.slice(0, 2).toUpperCase()}</span>
          </div>
          <div className="font-display text-2xl text-white max-w-xs">{video.title}</div>
        </div>
      )}

      {/* Measured top & bottom dark scrims for guaranteed legibility */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-transparent" />

      {/* Double-Tap Native Heart Burst */}
      {heartBurst && (
        <div
          key={heartBurst.key}
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 animate-ping"
          style={{ left: heartBurst.x, top: heartBurst.y }}
        >
          <Heart className="w-16 h-16 text-[#E85D75] fill-current drop-shadow-lg" />
        </div>
      )}

      {/* Center Play/Pause indicator */}
      {paused && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-black/65 backdrop-blur-md border border-white/15 flex items-center justify-center text-white">
            <Play className="w-7 h-7 fill-current ml-0.5" />
          </div>
        </div>
      )}

      {/* Top right sound + playback badge */}
      <div
        className="absolute top-14 sm:top-16 right-4 z-20 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setPaused((p) => !p);
          }}
          aria-label={paused ? 'Play video' : 'Pause video'}
          className="min-h-[44px] min-w-[44px] rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black/70 active:scale-95 transition-transform"
        >
          {paused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          className="min-h-[44px] min-w-[44px] rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-black/70 active:scale-95 transition-transform"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Bottom scrub progress bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
        <div className="px-4 pb-1 flex items-center justify-between text-[10px] font-mono-num text-zinc-400">
          <span>{formatTime(elapsedSec)}</span>
          <span>{formatTime(video.durationSec || 15)}</span>
        </div>
        <div className="w-full h-1 bg-white/15">
          <div
            className="h-full bg-[#E85D75] transition-all duration-100"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
