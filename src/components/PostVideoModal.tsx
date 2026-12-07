import { useState } from 'react';
import { Video, X } from 'lucide-react';
import { api } from '../lib/api';
import { ALL_INTERESTS } from '../lib/constants';

interface PostVideoModalProps {
  open: boolean;
  onClose: () => void;
  onPublished: (participationScore: number) => void | Promise<void>;
}

export function PostVideoModal({ open, onClose, onPublished }: PostVideoModalProps) {
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [communityName, setCommunityName] = useState('Student Life');
  const [videoUrl, setVideoUrl] = useState('');
  const [isIntroProfileVideo, setIsIntroProfileVideo] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPosting(true);
    setError('');
    try {
      const res = await api.createVideo({
        title,
        caption,
        communityName,
        videoUrl: videoUrl || undefined,
        isIntroProfileVideo,
      });
      setTitle('');
      setCaption('');
      setVideoUrl('');
      setIsIntroProfileVideo(false);
      await onPublished(res.participationScore);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish video.');
    } finally {
      setPosting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-[#121216] border border-white/10 rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Video className="w-5 h-5 text-[#E85D75]" />
            <h3 className="font-display text-xl text-white">Post a Campus Video</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close post video modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">{error}</div>
        )}

        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Video headline (e.g. Morning trail run & coffee)"
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
        />
        <textarea
          rows={3}
          required
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Tell people what you're up to or looking for..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
        />
        <select
          value={communityName}
          onChange={(e) => setCommunityName(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
        >
          {ALL_INTERESTS.map((i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>
        <input
          type="url"
          value={videoUrl}
          onChange={(e) => setVideoUrl(e.target.value)}
          placeholder="Optional HTTPS .mp4/.webm video link"
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
        />
        <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
          <input
            type="checkbox"
            checked={isIntroProfileVideo}
            onChange={(e) => setIsIntroProfileVideo(e.target.checked)}
            className="accent-[#E85D75]"
          />
          <span>Set as my primary profile intro video</span>
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-white/10 text-xs text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={posting}
            className="px-5 py-2 rounded-xl bg-[#E85D75] text-white text-xs font-semibold"
          >
            {posting ? 'Publishing...' : 'Publish Video'}
          </button>
        </div>
      </form>
    </div>
  );
}
