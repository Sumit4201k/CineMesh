import React, { useRef, useState, useEffect } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Sparkles,
  Radio,
  Users,
  RotateCcw,
  RotateCw,
  Lock,
  MessageSquare,
  Bell,
  BellOff,
  Mic,
  MicOff,
  ShieldCheck,
} from 'lucide-react';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { formatTime } from '../utils/formatTime';

/**
 * @file CinemaPlayer.jsx
 * @description Advanced Cinema Video Player with:
 * - Android / Mobile Autoplay Policy Unlock Banner ("Tap to Enable Sound")
 * - Auto-recovery on stalled video & tab visibility change
 * - Safe Jitter Buffer Options (0.5s, 1.0s, 2.0s; 3.5s removed)
 * - Dual Audio Tracks: Movie Audio (Stereo 256kbps) + Voice Call Mic (AEC Mono)
 */
export function CinemaPlayer({
  mediaStream,
  isHost,
  localVideoRef,
  peerCount = 0,
  roomTitle = 'CineMesh Lounge',
  onHostSeek,
  coopControlEnabled = true,
  onTriggerSync,
  syncToast,
  floatingChatMessages = [],
  isVoiceActive = false,
  isMicMuted = true,
  onToggleVoice,
  remoteVoiceStreams = new Map(),
  bufferDelay = 2.0,
  onUpdateBufferDelay,
}) {
  const remoteVideoRef = useRef(null);
  const containerRef = useRef(null);
  const voiceAudiosRef = useRef(new Map());
  const [isPlaying, setIsPlaying] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showChatPopups, setShowChatPopups] = useState(true);
  const [showBufferMenu, setShowBufferMenu] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const controlsTimeoutRef = useRef(null);

  // Time & Seeking states
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);

  // Mount incoming remote stream for viewers with autoplay block detection
  useEffect(() => {
    if (!isHost && remoteVideoRef.current && mediaStream) {
      const videoEl = remoteVideoRef.current;
      videoEl.srcObject = mediaStream;
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          console.warn('Autoplay waiting for user gesture:', err);
          setAudioBlocked(true);
        });
      }
    }
  }, [mediaStream, isHost]);

  // Handle remote voice chat audio elements & detect mobile autoplay blocks
  useEffect(() => {
    // Clean up disconnected peers
    voiceAudiosRef.current.forEach((audioEl, socketId) => {
      if (!remoteVoiceStreams.has(socketId)) {
        audioEl.pause();
        audioEl.srcObject = null;
        voiceAudiosRef.current.delete(socketId);
      }
    });

    remoteVoiceStreams.forEach((stream, socketId) => {
      let audioEl = voiceAudiosRef.current.get(socketId);
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        voiceAudiosRef.current.set(socketId, audioEl);
      }
      if (audioEl.srcObject !== stream) {
        audioEl.srcObject = stream;
        const playPromise = audioEl.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            setAudioBlocked(true);
          });
        }
      }
    });
  }, [remoteVoiceStreams]);

  // Tab visibility & stalled video auto-recovery for viewers
  useEffect(() => {
    if (isHost) return;
    const videoEl = remoteVideoRef.current;
    if (!videoEl) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && videoEl.srcObject && videoEl.paused) {
        videoEl.play().catch(() => {});
      }
    };

    const handleWaiting = () => {
      setTimeout(() => {
        if (videoEl.srcObject && videoEl.paused) {
          videoEl.play().catch(() => {});
        }
      }, 1500);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    videoEl.addEventListener('waiting', handleWaiting);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      videoEl.removeEventListener('waiting', handleWaiting);
    };
  }, [isHost, mediaStream]);

  // Unlock all video & voice audio elements on user tap (Android/iOS fix)
  const handleEnableSound = async () => {
    try {
      if (remoteVideoRef.current && remoteVideoRef.current.srcObject) {
        remoteVideoRef.current.muted = false;
        await remoteVideoRef.current.play();
      }
      for (const audioEl of voiceAudiosRef.current.values()) {
        audioEl.muted = false;
        await audioEl.play().catch(() => {});
      }
      setIsMuted(false);
      setAudioBlocked(false);
    } catch (err) {
      console.warn('Could not unlock sound:', err);
    }
  };

  // Track time updates for local video playback (Host Mode)
  useEffect(() => {
    const video = localVideoRef?.current;
    if (!video || !isHost) return;

    const onTimeUpdate = () => {
      if (!isSeeking) {
        setCurrentTime(video.currentTime);
      }
    };

    const onLoadedMetadata = () => {
      setDuration(video.duration || 0);
    };

    const onPlayStateChange = () => {
      setIsPlaying(!video.paused);
    };

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('durationchange', onLoadedMetadata);
    video.addEventListener('play', onPlayStateChange);
    video.addEventListener('pause', onPlayStateChange);

    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('durationchange', onLoadedMetadata);
      video.removeEventListener('play', onPlayStateChange);
      video.removeEventListener('pause', onPlayStateChange);
    };
  }, [isHost, localVideoRef, isSeeking]);

  // Fullscreen event listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      const activeFs = !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      );
      setIsFullscreen(activeFs);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        skipTime(-10);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        skipTime(10);
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        toggleMute();
      } else if (e.code === 'KeyV' && onToggleVoice) {
        e.preventDefault();
        onToggleVoice();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, isMuted, volume, isHost, coopControlEnabled, isVoiceActive, isMicMuted]);

  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3500);
  };

  const togglePlay = () => {
    if (isHost) {
      const video = localVideoRef?.current;
      if (video) {
        if (video.paused) {
          video.play().catch(() => {});
          setIsPlaying(true);
          if (onTriggerSync) onTriggerSync('play');
        } else {
          video.pause();
          setIsPlaying(false);
          if (onTriggerSync) onTriggerSync('pause');
        }
      }
    } else {
      if (coopControlEnabled) {
        const nextAction = isPlaying ? 'pause' : 'play';
        setIsPlaying(!isPlaying);
        if (onTriggerSync) onTriggerSync(nextAction);
      }
    }
  };

  const skipTime = (seconds) => {
    if (!isHost && !coopControlEnabled) return;

    const video = isHost ? localVideoRef?.current : null;
    if (video && !isNaN(video.duration)) {
      const newTime = Math.min(Math.max(0, video.currentTime + seconds), video.duration);
      video.currentTime = newTime;
      setCurrentTime(newTime);
      if (onHostSeek) onHostSeek(newTime);
      if (onTriggerSync) onTriggerSync('seek', newTime);
    }
  };

  const handleSeekChange = (e) => {
    if (!isHost && !coopControlEnabled) return;
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
  };

  const handleSeekCommit = (e) => {
    if (!isHost && !coopControlEnabled) return;
    const newTime = parseFloat(e.target.value);
    const video = isHost ? localVideoRef?.current : null;
    if (video) {
      video.currentTime = newTime;
      setCurrentTime(newTime);
      if (onHostSeek) onHostSeek(newTime);
      if (onTriggerSync) onTriggerSync('seek', newTime);
    }
    setIsSeeking(false);
  };

  const toggleMute = () => {
    const video = isHost ? localVideoRef?.current : remoteVideoRef.current;
    if (video) {
      video.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const handleVolumeChange = (e) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    const video = isHost ? localVideoRef?.current : remoteVideoRef.current;
    if (video) {
      video.volume = val;
      video.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const toggleFullscreen = async () => {
    const container = containerRef.current;
    const video = isHost ? localVideoRef?.current : remoteVideoRef.current;

    const isCurrentlyFullscreen = !!(
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      (video && video.webkitDisplayingFullscreen)
    );

    if (isCurrentlyFullscreen) {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
      setIsFullscreen(false);
    } else {
      try {
        if (container && container.requestFullscreen) {
          await container.requestFullscreen();
          setIsFullscreen(true);
        } else if (video && typeof video.webkitEnterFullscreen === 'function') {
          video.webkitEnterFullscreen();
          setIsFullscreen(true);
        }
      } catch (err) {
        console.warn('Fullscreen trigger failed:', err);
      }
    }
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const canControlPlayback = isHost || coopControlEnabled;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onTouchStart={handleMouseMove}
      onMouseLeave={() => setShowControls(false)}
      className="relative w-full aspect-video bg-black rounded-2xl sm:rounded-3xl overflow-hidden shadow-player-stage border border-brand-border group select-none flex items-center justify-center"
    >
      {/* Video Viewport */}
      {isHost ? (
        <video
          ref={localVideoRef}
          className="w-full h-full object-contain"
          playsInline
          webkit-playsinline="true"
          muted={false}
        />
      ) : (
        <video
          ref={remoteVideoRef}
          className="w-full h-full object-contain"
          autoPlay
          playsInline
          webkit-playsinline="true"
        />
      )}

      {/* Android / Mobile Autoplay Blocked Unlock Banner */}
      {audioBlocked && !isHost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <Button
            onClick={handleEnableSound}
            variant="cyan"
            size="lg"
            icon={Volume2}
            className="shadow-cyan-glow animate-pulse"
          >
            Tap to Enable Sound
          </Button>
        </div>
      )}

      {/* Standby screen when not broadcasting */}
      {!mediaStream && !localVideoRef?.current?.srcObject && !localVideoRef?.current?.src && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-radial from-brand-card/70 to-black pointer-events-none">
          <div className="w-16 h-16 rounded-2xl bg-brand-card border border-brand-border flex items-center justify-center text-brand-cyan mb-4 shadow-cyan-glow">
            <Radio className="w-8 h-8 animate-pulse text-brand-cyan" />
          </div>
          <h3 className="font-display font-bold text-lg text-white">
            {isHost ? 'Cinema Stage Ready' : 'Connecting to Stream...'}
          </h3>
          <p className="text-xs text-neutral-400 mt-1 max-w-sm">
            {isHost
              ? 'Choose "Screen & System Audio" or select a local movie file (.mp4 / .mkv) below to begin.'
              : 'Waiting for host broadcast to commence. Audio will stream in 256kbps stereo.'}
          </p>
        </div>
      )}

      {/* Sync Notification Toast Overlay */}
      {syncToast && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none animate-bounce">
          <div className={`px-4 py-2 rounded-xl border backdrop-blur-md font-mono text-xs font-semibold shadow-lg flex items-center gap-2 ${
            syncToast.type === 'error'
              ? 'bg-red-500/20 border-red-500/40 text-red-300'
              : syncToast.type === 'voice'
              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
              : 'bg-brand-canvas/90 border-brand-cyan/50 text-brand-cyan'
          }`}>
            <span>{syncToast.message}</span>
          </div>
        </div>
      )}

      {/* In-Player Floating Message Toasts */}
      {showChatPopups && floatingChatMessages.length > 0 && (
        <div className="absolute bottom-24 right-5 z-30 flex flex-col gap-2 max-w-xs pointer-events-none">
          {floatingChatMessages.map((msg) => (
            <div
              key={msg.id}
              className="bg-brand-card/95 border border-brand-border/90 px-3.5 py-2 rounded-2xl shadow-tactile-card backdrop-blur-xl animate-fade-in flex flex-col pointer-events-auto"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-brand-cyan">
                <MessageSquare className="w-3 h-3 text-brand-cyan" />
                <span className="font-bold">{msg.senderName}</span>
                <span className="text-neutral-500">{msg.timestamp}</span>
              </div>
              <p className="text-xs text-neutral-100 mt-0.5 break-words font-sans">
                {msg.message}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Top HUD Telemetry Overlay */}
      <div
        className={`absolute top-0 inset-x-0 p-4 sm:p-5 bg-gradient-to-b from-black/90 via-black/40 to-transparent flex items-center justify-between transition-opacity duration-300 pointer-events-none ${
          showControls ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <div className="flex items-center gap-2 pointer-events-auto">
          <Badge variant="live" icon={Radio}>1080p 60fps</Badge>
          <Badge variant="cyan" icon={Sparkles}>Hi-Fi Stereo 256kbps</Badge>

          {/* Jitter Buffer Badge & Quick Toggle (Safe 0.5s, 1.0s, 2.0s options) */}
          <div className="relative">
            <button
              onClick={() => setShowBufferMenu(!showBufferMenu)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono tracking-tight uppercase rounded-md border backdrop-blur-md bg-brand-card/90 text-brand-cyan border-brand-border hover:border-brand-cyan/50 transition"
              title="Adjust Network Jitter Buffer Delay"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Buffer {bufferDelay}s</span>
            </button>

            {showBufferMenu && (
              <div className="absolute top-8 left-0 z-40 bg-brand-card border border-brand-border rounded-xl p-2 shadow-2xl flex flex-col gap-1 w-40 text-xs font-mono">
                <span className="text-[10px] text-neutral-400 px-2 py-0.5">Jitter Buffer</span>
                <button
                  onClick={() => { onUpdateBufferDelay && onUpdateBufferDelay(0.5); setShowBufferMenu(false); }}
                  className={`px-2 py-1 rounded text-left ${bufferDelay === 0.5 ? 'bg-brand-purple text-white' : 'hover:bg-brand-canvas text-neutral-300'}`}
                >
                  0.5s (Ultra-Fast)
                </button>
                <button
                  onClick={() => { onUpdateBufferDelay && onUpdateBufferDelay(1.0); setShowBufferMenu(false); }}
                  className={`px-2 py-1 rounded text-left ${bufferDelay === 1.0 ? 'bg-brand-purple text-white' : 'hover:bg-brand-canvas text-neutral-300'}`}
                >
                  1.0s (Balanced)
                </button>
                <button
                  onClick={() => { onUpdateBufferDelay && onUpdateBufferDelay(2.0); setShowBufferMenu(false); }}
                  className={`px-2 py-1 rounded text-left ${bufferDelay === 2.0 ? 'bg-brand-purple text-white' : 'hover:bg-brand-canvas text-neutral-300'}`}
                >
                  2.0s (Smooth Wi-Fi)
                </button>
              </div>
            )}
          </div>

          {!canControlPlayback && (
            <Badge variant="neutral" icon={Lock} className="text-neutral-400">
              Host Controls Only
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2 font-mono text-xs pointer-events-auto">
          {/* Voice Call Mic Toggle */}
          <button
            onClick={onToggleVoice}
            className={`p-1.5 rounded-lg border transition flex items-center gap-1.5 px-2.5 ${
              isVoiceActive && !isMicMuted
                ? 'bg-emerald-600/30 border-emerald-500 text-emerald-300 shadow-sm'
                : isVoiceActive && isMicMuted
                ? 'bg-amber-600/30 border-amber-500 text-amber-300'
                : 'bg-brand-card/90 border-brand-border text-neutral-400 hover:text-brand-cyan'
            }`}
            title={
              !isVoiceActive
                ? 'Join Voice Call (Key V)'
                : isMicMuted
                ? 'Unmute Mic (Key V)'
                : 'Mute Mic (Key V)'
            }
          >
            {isVoiceActive && !isMicMuted ? (
              <Mic className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <MicOff className="w-3.5 h-3.5 text-neutral-400" />
            )}
            <span className="text-[10px] font-bold">
              {!isVoiceActive ? 'Voice Call' : isMicMuted ? 'Muted' : 'Speaking'}
            </span>
          </button>

          {/* Chat Popups Toggle */}
          <button
            onClick={() => setShowChatPopups(!showChatPopups)}
            className="p-1.5 rounded-lg bg-brand-card/90 border border-brand-border text-neutral-400 hover:text-brand-cyan transition"
            title={showChatPopups ? 'Hide Chat Popups' : 'Show Chat Popups'}
          >
            {showChatPopups ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5 text-neutral-600" />}
          </button>

          <span className="flex items-center gap-1.5 px-3 py-1 bg-brand-card/90 rounded-md border border-brand-border backdrop-blur-md text-neutral-200">
            <Users className="w-3.5 h-3.5 text-brand-cyan" />
            <span>{peerCount} {peerCount === 1 ? 'Peer' : 'Peers'}</span>
          </span>
        </div>
      </div>

      {/* Bottom Control Bar & Timeline */}
      <div
        className={`absolute bottom-0 inset-x-0 p-4 sm:p-5 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex flex-col gap-3 transition-opacity duration-300 ${
          showControls ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Timeline Scrubber Bar */}
        {duration > 0 && (
          <div className="w-full flex items-center gap-3">
            <span className="font-mono text-[11px] text-brand-cyan w-14 text-right">
              {formatTime(currentTime)}
            </span>

            <div className={`relative flex-1 flex items-center group/scrubber ${canControlPlayback ? 'cursor-pointer' : 'cursor-not-allowed opacity-75'}`}>
              <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-brand-purple to-brand-cyan transition-all duration-75"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {canControlPlayback && (
                <input
                  type="range"
                  min="0"
                  max={duration || 100}
                  step="0.5"
                  value={currentTime}
                  onMouseDown={() => setIsSeeking(true)}
                  onTouchStart={() => setIsSeeking(true)}
                  onChange={handleSeekChange}
                  onMouseUp={handleSeekCommit}
                  onTouchEnd={handleSeekCommit}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  title="Seek Timeline"
                />
              )}
            </div>

            <span className="font-mono text-[11px] text-neutral-400 w-14">
              {formatTime(duration)}
            </span>
          </div>
        )}

        {/* Playback Controls Row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Play/Pause Button */}
            <Button
              onClick={togglePlay}
              disabled={!canControlPlayback}
              variant="ghost"
              size="sm"
              className={`p-2.5 rounded-full hover:bg-white/10 text-white ${!canControlPlayback ? 'opacity-40 cursor-not-allowed' : ''}`}
              title={
                !canControlPlayback
                  ? 'Host has locked playback controls'
                  : isHost
                  ? 'Play/Pause (Space)'
                  : 'Sync Pause/Play with Room'
              }
            >
              {isPlaying ? <Pause className="w-5 h-5 text-white" /> : <Play className="w-5 h-5 text-white" />}
            </Button>

            {/* Quick -10s Replay */}
            {duration > 0 && (
              <Button
                onClick={() => skipTime(-10)}
                disabled={!canControlPlayback}
                variant="ghost"
                size="sm"
                className="p-2 rounded-xl hover:bg-white/10 text-neutral-300 hover:text-white"
                title="Replay 10s (Left Arrow)"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="font-mono text-[10px] hidden sm:inline">-10s</span>
              </Button>
            )}

            {/* Quick +10s Forward */}
            {duration > 0 && (
              <Button
                onClick={() => skipTime(10)}
                disabled={!canControlPlayback}
                variant="ghost"
                size="sm"
                className="p-2 rounded-xl hover:bg-white/10 text-neutral-300 hover:text-white"
                title="Skip 10s (Right Arrow)"
              >
                <RotateCw className="w-4 h-4" />
                <span className="font-mono text-[10px] hidden sm:inline">+10s</span>
              </Button>
            )}

            {/* Volume Control */}
            <div className="flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-xl border border-brand-border ml-1">
              <button onClick={toggleMute} className="text-neutral-400 hover:text-white transition" title="Mute (M)">
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-red-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-brand-cyan" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-16 sm:w-24 h-1.5 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-brand-cyan"
                title="Volume"
              />
            </div>
          </div>

          {/* Right Side: Fullscreen */}
          <div className="flex items-center gap-2">
            <Button
              onClick={toggleFullscreen}
              variant="ghost"
              size="sm"
              className="p-2.5 rounded-xl hover:bg-white/10 text-white"
              title={isFullscreen ? 'Exit Fullscreen (F)' : 'Enter Fullscreen (F)'}
            >
              {isFullscreen ? (
                <Minimize className="w-5 h-5 text-white" />
              ) : (
                <Maximize className="w-5 h-5 text-white" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
