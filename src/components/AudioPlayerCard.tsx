import React, { useRef, useState } from 'react';
import { AudioLines, FolderOpen, Pause, Play } from 'lucide-react';

interface AudioPlayerCardProps {
  assetUrl: string;
  filePath?: string;
  title?: string;
}

export function AudioPlayerCard({ assetUrl, filePath, title }: AudioPlayerCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const fmt = (sec: number) => {
    if (!Number.isFinite(sec) || sec <= 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 flex flex-col gap-2.5">
      <audio
        ref={audioRef}
        src={assetUrl}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onEnded={() => setPlaying(false)}
      />
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
            <AudioLines className="w-4 h-4 text-rose-400" />
          </div>
          <span className="text-xs font-medium text-zinc-200 truncate">
            {title || 'Audio ElevenLabs (.mp3)'}
          </span>
        </div>
        {filePath && (
          <button
            type="button"
            onClick={() => window.dopeyes.openPathInExplorer(filePath)}
            className="px-2 py-1 rounded text-[11px] flex items-center gap-1 border border-zinc-700 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-700 shrink-0"
          >
            <FolderOpen className="w-3 h-3" />
            Carpeta
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          className="w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-400 text-white flex items-center justify-center shrink-0 transition"
        >
          {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>

        <input
          type="range"
          min={0}
          max={duration || 100}
          step={0.1}
          value={currentTime}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (audioRef.current) audioRef.current.currentTime = val;
            setCurrentTime(val);
          }}
          className="flex-1 accent-rose-500 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
        />

        <span className="text-[11px] font-mono text-zinc-400 shrink-0">
          {fmt(currentTime)} / {fmt(duration)}
        </span>
      </div>
    </div>
  );
}
