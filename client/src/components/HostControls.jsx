import React, { useRef, useState } from 'react';
import { Monitor, Film, CheckCircle2, HardDrive, Loader2 } from 'lucide-react';
import { Button } from './ui/Button';

/**
 * @file HostControls.jsx
 * @description Broadcaster console with support for:
 * - 1080p Screen & System Audio share
 * - Direct Local Movie File (MP4, WebM, and MKV) with client-side Wasm transcoding progress indicator
 */
export function HostControls({ onStartScreenShare, onSelectMovieFile, isStreaming, transcodeProgress }) {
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
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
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
