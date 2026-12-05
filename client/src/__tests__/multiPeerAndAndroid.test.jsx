import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CinemaPlayer } from '../components/CinemaPlayer';
import { useWebRTC } from '../hooks/useWebRTC';
import React from 'react';

// Mock socketService
const mockSocketHandlers = {};
const mockSocket = {
  id: 'socket-user-1',
  emit: vi.fn(),
  on: vi.fn((event, cb) => {
    mockSocketHandlers[event] = cb;
  }),
  off: vi.fn((event) => {
    delete mockSocketHandlers[event];
  }),
};

vi.mock('../services/socketService', () => ({
  getSocket: () => mockSocket,
}));

describe('Android Audio & Multi-Peer Stability Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockSocketHandlers).forEach((k) => delete mockSocketHandlers[k]);
  });

  it('removes 3.5s jitter buffer option and only exposes safe 0.5s, 1.0s, 2.0s options', () => {
    render(<CinemaPlayer isHost={false} peerCount={2} bufferDelay={2.0} />);

    const bufferBtn = screen.getByTitle(/adjust network jitter buffer delay/i);
    fireEvent.click(bufferBtn);

    expect(screen.getByText(/0\.5s/i)).toBeInTheDocument();
    expect(screen.getByText(/1\.0s/i)).toBeInTheDocument();
    expect(screen.getByText(/2\.0s/i)).toBeInTheDocument();
    expect(screen.queryByText(/3\.5s/i)).not.toBeInTheDocument();
  });

  it('shows "Tap to Enable Sound" prompt when Android/mobile autoplay blocks unmuted playback, and unlocks on tap', async () => {
    // Mock HTMLMediaElement.prototype.play to reject once (Android Chrome Autoplay block)
    const playMock = vi.fn()
      .mockRejectedValueOnce(new DOMException('play() failed because the user didn\'t interact', 'NotAllowedError'))
      .mockResolvedValue(undefined);

    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = playMock;

    const fakeStream = { getVideoTracks: () => [{ kind: 'video' }], getAudioTracks: () => [{ kind: 'audio' }] };

    render(<CinemaPlayer mediaStream={fakeStream} isHost={false} peerCount={1} />);

    const enableBtn = await screen.findByRole('button', { name: /tap to enable sound/i });
    expect(enableBtn).toBeInTheDocument();

    fireEvent.click(enableBtn);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /tap to enable sound/i })).not.toBeInTheDocument();
    });

    HTMLMediaElement.prototype.play = originalPlay;
  });

  it('does NOT tear down peer connections or re-join room when bufferDelay is updated', async () => {
    const closeSpy = vi.fn();
    const mockPc = {
      addTrack: vi.fn(),
      getSenders: vi.fn(() => []),
      getReceivers: vi.fn(() => [{ track: { kind: 'video' }, playoutDelayHint: 0 }]),
      createOffer: vi.fn(async () => ({ sdp: 'v=0\r\nm=audio 9\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10' })),
      setLocalDescription: vi.fn(async () => {}),
      close: closeSpy,
      signalingState: 'stable',
    };

    globalThis.RTCPeerConnection = vi.fn(function () { return mockPc; });
    globalThis.RTCSessionDescription = vi.fn(function (desc) { return desc; });

    let hookResult;
    function TestHarness() {
      hookResult = useWebRTC({ roomId: 'test-room', userName: 'Viewer1', isHost: false });
      return null;
    }

    render(<TestHarness />);

    expect(mockSocket.emit).toHaveBeenCalledWith('join-room', {
      roomId: 'test-room',
      userName: 'Viewer1',
      isHost: false,
    });
    expect(mockSocket.emit).toHaveBeenCalledTimes(1);

    // Update bufferDelay
    act(() => {
      hookResult.updateBufferDelay(1.0);
    });

    // Should NOT have closed peer connections or emitted join-room again!
    expect(closeSpy).not.toHaveBeenCalled();
    const joinCalls = mockSocket.emit.mock.calls.filter((c) => c[0] === 'join-room');
    expect(joinCalls).toHaveLength(1);
  });

  it('avoids duplicate addTrack calls when toggling voice call while streaming', async () => {
    const movieTrack = { id: 'movie-v1', kind: 'video', onended: null };
    const micTrack = { id: 'mic-a1', kind: 'audio', enabled: true, stop: vi.fn() };
    const senders = [{ track: movieTrack }];

    const mockPc = {
      addTrack: vi.fn((t) => senders.push({ track: t })),
      getSenders: vi.fn(() => senders),
      getReceivers: vi.fn(() => []),
      createOffer: vi.fn(async () => ({ sdp: 'v=0\r\nm=audio 9\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10' })),
      setLocalDescription: vi.fn(async () => {}),
      close: vi.fn(),
      signalingState: 'stable',
    };

    globalThis.RTCPeerConnection = vi.fn(function () { return mockPc; });
    globalThis.RTCSessionDescription = vi.fn(function (desc) { return desc; });

    Object.defineProperty(navigator, 'mediaDevices', {
      writable: true,
      value: {
        getDisplayMedia: vi.fn(async () => ({
          getTracks: () => [movieTrack],
          getVideoTracks: () => [movieTrack],
        })),
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [micTrack],
          getAudioTracks: () => [micTrack],
        })),
      },
    });

    let hookResult;
    function HostHarness() {
      hookResult = useWebRTC({ roomId: 'room-3p', userName: 'Host', isHost: true });
      return null;
    }

    render(<HostHarness />);

    // Viewer joins
    await act(async () => {
      await hookResult.startScreenShare();
      await mockSocketHandlers['user-joined']({ socketId: 'viewer-1' });
    });

    // Now Host enables Voice Call
    await act(async () => {
      await hookResult.toggleVoiceCall();
    });

    // movieTrack should NEVER be added a second time!
    const movieAddCalls = mockPc.addTrack.mock.calls.filter((c) => c[0].id === 'movie-v1');
    const micAddCalls = mockPc.addTrack.mock.calls.filter((c) => c[0].id === 'mic-a1');

    expect(movieAddCalls.length).toBeLessThanOrEqual(1);
    expect(micAddCalls.length).toBe(1);
  });
});
