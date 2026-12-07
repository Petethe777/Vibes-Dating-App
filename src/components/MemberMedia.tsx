import { useState } from 'react';

interface MemberMediaProps {
  src?: string;
  alt: string;
  initials: string;
  accentColor?: string;
  subtitle?: string;
  className?: string;
}

export function MemberMedia({
  src,
  alt,
  initials,
  accentColor = '#E85D75',
  subtitle,
  className = '',
}: MemberMediaProps) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col items-center justify-center relative overflow-hidden select-none ${className}`}
      style={{
        background: `radial-gradient(circle at 25% 20%, ${accentColor}38, transparent 60%), linear-gradient(155deg, #18181D 0%, #0D0D11 100%)`,
      }}
    >
      <div className="w-20 h-20 rounded-full border border-white/15 flex items-center justify-center bg-white/5 mb-3">
        <span className="font-display text-2xl font-semibold text-white tracking-tight">{initials}</span>
      </div>
      {subtitle && <span className="text-xs text-zinc-400 px-4 text-center">{subtitle}</span>}
    </div>
  );
}
