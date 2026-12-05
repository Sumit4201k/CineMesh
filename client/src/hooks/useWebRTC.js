import { useState, useEffect, useRef } from 'react';
import { getSocket } from '../services/socketService';
import {
  ICE_SERVERS,
  enhanceAudioSDP,
  getDisplayMediaConstraints,
  captureLocalFileStream,
  getVoiceMicrophoneConstraints,
  applyJitterBufferDelay,
} from '../services/webrtcService';

export function useWebRTC({ roomId, userName, isHost }) {
  const [remoteStream, setRemoteStream] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [peerCount, setPeerCount] = useState(0);
  const [isStreaming, setIsStreaming] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('connecting');
  const [transcodeProgress, setTranscodeProgress] = useState(0);

  // Decentralized Co-Op State
  const [coopControlEnabled, setCoopControlEnabled] = useState(true);
  const [syncToast, setSyncToast] = useState(null);
  const [floatingChatMessages, setFloatingChatMessages] = useState([]);

  // Voice Chat (Call) State
  const [isMicMuted, setIsMicMuted] = useState(true);
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [remoteVoiceStreams, setRemoteVoiceStreams] = useState(new Map()); // socketId -> MediaStream

  // Jitter Buffer State (Option A - capped at safe 2.0s max for 60fps WebRTC)
  const [bufferDelay, setBufferDelay] = useState(2.0);
  const bufferDelayRef = useRef(2.0);

  const localVideoRef = useRef(null);
  const peerConnectionsRef = useRef(new Map()); // socketId -> RTCPeerConnection
  const currentStreamRef = useRef(null);
  const micStreamRef = useRef(null);
  const socketRef = useRef(null);

  // Keep bufferDelayRef synced without tearing down connections
  useEffect(() => {
    bufferDelayRef.current = bufferDelay;
  }, [bufferDelay]);

  // Initialize socket & WebRTC room (NEVER depends on bufferDelay!)
  useEffect(() => {
    if (!roomId || !userName) return;

    const socket = getSocket();
    socketRef.current = socket;

    socket.emit('join-room', { roomId, userName, isHost });
    setConnectionStatus('connected');

    // 1. Existing users in the room
    socket.on('all-users', async (existingUsers) => {
      setPeerCount(existingUsers.length);

      // If voice is already active, connect to existing peers deterministically
      if (micStreamRef.current) {
        for (const targetId of existingUsers) {
          if (socket.id < targetId) {
            await initiatePeerConnection(targetId, isHost ? currentStreamRef.current : null, micStreamRef.current);
          }
        }
      }
    });

    // 2. Room settings update
    socket.on('room-settings-update', (settings) => {
      if (typeof settings?.coopControlEnabled === 'boolean') {
        setCoopControlEnabled(settings.coopControlEnabled);
      }
    });

    // 3. User joined
    socket.on('user-joined', async ({ socketId }) => {
      setPeerCount((prev) => prev + 1);

      if (isHost && currentStreamRef.current) {
        await initiatePeerConnection(socketId, currentStreamRef.current, micStreamRef.current);
      } else if (micStreamRef.current) {
        await initiatePeerConnection(socketId, null, micStreamRef.current);
      }
    });

    // 4. Receive SDP Offer (with deterministic glare handling for 3+ peer mesh)
    socket.on('offer', async ({ senderSocketId, sdp }) => {
      let pc = peerConnectionsRef.current.get(senderSocketId);
      if (!pc) {
        pc = createPeerConnection(senderSocketId);
        peerConnectionsRef.current.set(senderSocketId, pc);
      }

      // Handle simultaneous offer glare cleanly
      if (pc.signalingState !== 'stable') {
        const isPolite = (socket.id || '') < senderSocketId;
        if (!isPolite) {
          return; // Ignore incoming colliding offer; our offer takes precedence
        }
        if (typeof pc.setLocalDescription === 'function') {
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
      }

      await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp }));
      const answer = await pc.createAnswer();
      const enhancedAnswerSdp = enhanceAudioSDP(answer.sdp);
      await pc.setLocalDescription(new RTCSessionDescription({ type: 'answer', sdp: enhancedAnswerSdp }));

      socket.emit('answer', {
        targetSocketId: senderSocketId,
        sdp: enhancedAnswerSdp,
      });

      applyJitterBufferDelay(pc, bufferDelayRef.current);
    });

    // 5. Receive SDP Answer
    socket.on('answer', async ({ senderSocketId, sdp }) => {
      const pc = peerConnectionsRef.current.get(senderSocketId);
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp }));
        applyJitterBufferDelay(pc, bufferDelayRef.current);
      }
    });

    // 6. Receive ICE Candidate
    socket.on('ice-candidate', async ({ senderSocketId, candidate }) => {
      const pc = peerConnectionsRef.current.get(senderSocketId);
      if (pc && candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.warn('Error adding received ice candidate', e);
        }
      }
    });

    // 7. Decentralized Playback Synchronization
    socket.on('playback-sync-broadcast', ({ action, seekTime, senderName, senderSocketId }) => {
      const isMe = senderSocketId === socket.id;
      const targetVideo = isHost ? localVideoRef.current : null;

      if (action === 'pause') {
        if (targetVideo) targetVideo.pause();
        setSyncToast({ message: `Paused by ${isMe ? 'you' : senderName}`, type: 'pause' });
      } else if (action === 'play') {
        if (targetVideo) targetVideo.play().catch(() => {});
        setSyncToast({ message: `Resumed by ${isMe ? 'you' : senderName}`, type: 'play' });
      } else if (action === 'seek' && typeof seekTime === 'number') {
        if (targetVideo) targetVideo.currentTime = seekTime;
        setSyncToast({ message: `Seeked by ${isMe ? 'you' : senderName}`, type: 'seek' });
      }

      setTimeout(() => setSyncToast(null), 3000);
    });

    // Playback sync rejection
    socket.on('playback-sync-rejected', ({ reason }) => {
      setSyncToast({ message: reason, type: 'error' });
      setTimeout(() => setSyncToast(null), 3000);
    });

    // 8. In-Player Live Chat Overlay Pop-up
    socket.on('chat-message', (msg) => {
      setFloatingChatMessages((prev) => [...prev.slice(-2), { ...msg, id: Date.now() + Math.random() }]);
    });

    // 9. User left
    socket.on('user-left', (leftSocketId) => {
      setPeerCount((prev) => Math.max(0, prev - 1));
      const pc = peerConnectionsRef.current.get(leftSocketId);
      if (pc) {
        pc.close();
        peerConnectionsRef.current.delete(leftSocketId);
      }
      setRemoteVoiceStreams((prev) => {
        const next = new Map(prev);
        next.delete(leftSocketId);
        return next;
      });
    });

    return () => {
      peerConnectionsRef.current.forEach((pc) => pc.close());
      peerConnectionsRef.current.clear();
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      socket.off('all-users');
      socket.off('room-settings-update');
      socket.off('user-joined');
      socket.off('offer');
      socket.off('answer');
      socket.off('ice-candidate');
      socket.off('playback-sync-broadcast');
      socket.off('playback-sync-rejected');
      socket.off('chat-message');
      socket.off('user-left');
    };
  }, [roomId, userName, isHost]);

  // PeerConnection Creator
  const createPeerConnection = (targetSocketId) => {
    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit('ice-candidate', {
          targetSocketId,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      const incomingStream = event.streams?.[0] || new MediaStream([event.track]);
      const hasVideo = incomingStream.getVideoTracks().length > 0 || event.track.kind === 'video';

      if (hasVideo) {
        setRemoteStream(incomingStream);
      } else {
        setRemoteVoiceStreams((prev) => new Map(prev).set(targetSocketId, incomingStream));
      }

      applyJitterBufferDelay(pc, bufferDelayRef.current);
    };

    return pc;
  };

  // Host or Peer initiates call with deduplicated tracks
  const initiatePeerConnection = async (targetSocketId, movieStream, voiceStream) => {
    let pc = peerConnectionsRef.current.get(targetSocketId);
    if (!pc) {
      pc = createPeerConnection(targetSocketId);
      peerConnectionsRef.current.set(targetSocketId, pc);
    }

    // Deduplicate: never add a track that is already attached to a sender
    const existingTrackIds = new Set(
      (typeof pc.getSenders === 'function' ? pc.getSenders() : [])
        .map((sender) => sender.track?.id)
        .filter(Boolean)
    );

    if (movieStream) {
      movieStream.getTracks().forEach((track) => {
        if (!existingTrackIds.has(track.id)) {
          pc.addTrack(track, movieStream);
          existingTrackIds.add(track.id);
        }
      });
    }

    if (voiceStream) {
      voiceStream.getTracks().forEach((track) => {
        if (!existingTrackIds.has(track.id)) {
          pc.addTrack(track, voiceStream);
          existingTrackIds.add(track.id);
        }
      });
    }

    const offer = await pc.createOffer();
    const enhancedOfferSdp = enhanceAudioSDP(offer.sdp);
    await pc.setLocalDescription(new RTCSessionDescription({ type: 'offer', sdp: enhancedOfferSdp }));

    socketRef.current.emit('offer', {
      targetSocketId,
      sdp: enhancedOfferSdp,
    });
  };

  // Start Screen Share Mode
  const startScreenShare = async () => {
    try {
      const constraints = getDisplayMediaConstraints();
      const stream = await navigator.mediaDevices.getDisplayMedia(constraints);

      currentStreamRef.current = stream;
      setLocalStream(stream);
      setIsStreaming(true);

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }

      peerConnectionsRef.current.forEach(async (pc, targetSocketId) => {
        await initiatePeerConnection(targetSocketId, stream, micStreamRef.current);
      });

      stream.getVideoTracks()[0].onended = () => {
        setIsStreaming(false);
        setLocalStream(null);
      };
    } catch (err) {
      console.error('Screen sharing cancelled or failed:', err);
    }
  };

  // Start Direct Local Movie File Mode
  const startLocalMovieFile = async (file) => {
    try {
      if (!localVideoRef.current) return;

      const { stream } = await captureLocalFileStream(
        file,
        localVideoRef.current,
        (progress) => setTranscodeProgress(progress)
      );

      currentStreamRef.current = stream;
      setLocalStream(stream);
      setIsStreaming(true);
      setTranscodeProgress(100);

      localVideoRef.current.play().catch(() => {});

      peerConnectionsRef.current.forEach(async (pc, targetSocketId) => {
        await initiatePeerConnection(targetSocketId, stream, micStreamRef.current);
      });
    } catch (err) {
      console.error('Failed to capture local movie stream:', err);
      setTranscodeProgress(0);
    }
  };

  // Toggle Voice Call Microphone (Separate Audio Track with Echo Cancellation)
  const toggleVoiceCall = async () => {
    if (!isVoiceActive) {
      try {
        const constraints = getVoiceMicrophoneConstraints();
        const micStream = await navigator.mediaDevices.getUserMedia(constraints);

        micStreamRef.current = micStream;
        setIsVoiceActive(true);
        setIsMicMuted(false);

        peerConnectionsRef.current.forEach(async (pc, targetSocketId) => {
          await initiatePeerConnection(targetSocketId, currentStreamRef.current, micStream);
        });

        setSyncToast({ message: 'Voice Call Connected (Headphones Recommended)', type: 'voice' });
        setTimeout(() => setSyncToast(null), 3500);
      } catch (err) {
        console.error('Microphone access denied:', err);
        setSyncToast({ message: 'Microphone access denied', type: 'error' });
        setTimeout(() => setSyncToast(null), 3000);
      }
    } else {
      if (micStreamRef.current) {
        const audioTrack = micStreamRef.current.getAudioTracks()[0];
        if (audioTrack) {
          audioTrack.enabled = isMicMuted;
          setIsMicMuted(!isMicMuted);
        }
      }
    }
  };

  // Update Jitter Buffer Playout Delay Hint (Option A)
  const updateBufferDelay = (delaySecs) => {
    bufferDelayRef.current = delaySecs;
    setBufferDelay(delaySecs);
    peerConnectionsRef.current.forEach((pc) => {
      applyJitterBufferDelay(pc, delaySecs);
    });
    setSyncToast({ message: `Jitter Buffer set to ${delaySecs}s`, type: 'buffer' });
    setTimeout(() => setSyncToast(null), 2500);
  };

  // Trigger Playback Synchronization
  const triggerPlaybackSync = (action, seekTime) => {
    if (socketRef.current) {
      socketRef.current.emit('request-playback-sync', {
        roomId,
        action,
        seekTime,
      });
    }
  };

  // Host toggles co-op control permission
  const toggleCoopControl = (enabled) => {
    if (isHost && socketRef.current) {
      socketRef.current.emit('toggle-coop-control', {
        roomId,
        enabled,
      });
    }
  };

  return {
    remoteStream,
    localStream,
    localVideoRef,
    peerCount,
    isStreaming,
    transcodeProgress,
    coopControlEnabled,
    syncToast,
    floatingChatMessages,
    isVoiceActive,
    isMicMuted,
    remoteVoiceStreams,
    bufferDelay,
    connectionStatus,
    socket: socketRef.current,
    startScreenShare,
    startLocalMovieFile,
    triggerPlaybackSync,
    toggleCoopControl,
    toggleVoiceCall,
    updateBufferDelay,
  };
}
