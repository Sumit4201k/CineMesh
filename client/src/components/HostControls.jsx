import React, { useRef, useState } from 'react';
import { Monitor, Film, CheckCircle2, HardDrive, Loader2, Users2, ShieldAlert } from 'lucide-react';
import { Button } from './ui/Button';

/**
 * @file HostControls.jsx
 * @description Broadcaster console with:
 * - Decentralized Co-Op Permission Toggle (Allow/Disallow Viewers to Pause/Play)
 * - 1080p Screen & System Audio share
 * - Direct Local Movie File (MP4, WebM, and MKV) with Wasm remuxing
 */
export function HostControls({
  onStartScreenShare,
  onSelectMovieFile,
  isStreaming,
  transcodeProgress,
  coopControlEnabled = true,
  onToggleCoopControl,
}) {
  const fileInputRef = useRef(null);
  const [selectedFileName, setSelectedFileName] = useState('');

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFileName(file.name);
      onSelectMovieFile(file);
    }
  };

  return (
    <div className="bg-brand-card/90 border border-brand-border rounded-2xl sm:rounded-3xl p-5 sm:p-6 shadow-tactile-card backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display font-bold text-lg text-white">
              Broadcaster Console
            </h2>
            {isStreaming && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand-cyan/10 border border-brand-cyan/40 text-[11px] font-mono font-semibold text-brand-cyan">
                <CheckCircle2 className="w-3.5 h-3.5" /> Streaming Active
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-400 mt-1">
            Choose a stream source. Media streams directly peer-to-peer at 1080p60 with zero cloud compression.
          </p>
        </div>

        {/* Co-op Playback Permission Switch */}
        <div className="flex items-center gap-2.5 bg-brand-canvas px-3.5 py-2 rounded-xl border border-brand-border">
          <Users2 className={`w-4 h-4 ${coopControlEnabled ? 'text-brand-cyan' : 'text-neutral-500'}`} />
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-neutral-200">
              Co-Op Playback
            </span>
            <span className="text-[10px] text-neutral-400">
              {coopControlEnabled ? 'Viewers can pause/play' : 'Host controls only'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onToggleCoopControl && onToggleCoopControl(!coopControlEnabled)}
            className={`ml-2 relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              coopControlEnabled ? 'bg-brand-purple' : 'bg-neutral-800'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                coopControlEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* MKV Wasm Remuxing Progress Bar */}
      {typeof transcodeProgress === 'number' && transcodeProgress > 0 && transcodeProgress < 100 && (
        <div className="mb-4 p-4 rounded-xl bg-brand-canvas border border-brand-purple/50 animate-pulse">
          <div className="flex items-center justify-between text-xs font-mono mb-2">
            <span className="flex items-center gap-2 text-brand-cyan">
              <Loader2 className="w-4 h-4 animate-spin" /> Remuxing MKV in Browser...
            </span>
            <span className="text-purple-300 font-bold">{transcodeProgress}%</span>
          </div>
          <div className="w-full h-2 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-brand-purple to-brand-cyan transition-all duration-150"
              style={{ width: `${transcodeProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Mode 1: High-Performance Screen Share */}
        <div className="p-5 rounded-2xl bg-brand-canvas/80 border border-brand-border hover:border-brand-borderLight transition-all flex flex-col justify-between group">
          <div>
            <div className="flex items-center gap-2 text-brand-purpleLight font-semibold text-sm mb-1.5 font-display">
              <Monitor className="w-4 h-4 text-brand-cyan" />
              <span>Source A: Screen & System Audio</span>
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Capture your entire display, application, or Chrome tab. Perfect for YouTube, anime, or gaming. Check <strong className="text-neutral-200">"Share system audio"</strong> when prompted.
            </p>
          </div>

          <Button
            onClick={onStartScreenShare}
            variant="primary"
            size="md"
            icon={Monitor}
            className="mt-5 w-full font-bold"
          >
            {isStreaming ? 'Switch to Screen Share' : 'Start Screen Share'}
          </Button>
        </div>

        {/* Mode 2: Direct Local Movie Player (MP4 / MKV / WebM) */}
        <div className="p-5 rounded-2xl bg-brand-canvas/80 border border-brand-border hover:border-brand-borderLight transition-all flex flex-col justify-between group">
          <div>
            <div className="flex items-center gap-2 text-brand-cyan font-semibold text-sm mb-1.5 font-display">
              <HardDrive className="w-4 h-4 text-brand-cyan" />
              <span>Source B: Local Film File (MP4 / MKV / WebM)</span>
            </div>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Plays files straight from your disk into WebRTC. Includes interactive seeking, timeline scrubbing, and ±10s skip controls with zero upload lag.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/ogg,video/mkv,video/x-matroska,.mkv"
            onChange={handleFileChange}
            className="hidden"
          />

          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="cyan"
            size="md"
            icon={Film}
            className="mt-5 w-full font-bold"
          >
            {selectedFileName
              ? `Change File (${selectedFileName.slice(0, 15)}...)`
              : 'Select Movie File (MP4 / MKV)'}
          </Button>
        </div>
      </div>
    </div>
  );
}
