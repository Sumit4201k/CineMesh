import { describe, it, expect } from 'vitest';
import { formatTime } from '../utils/formatTime';

describe('formatTime utility', () => {
  it('formats seconds into MM:SS correctly', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(45)).toBe('00:45');
    expect(formatTime(65)).toBe('01:05');
    expect(formatTime(599)).toBe('09:59');
  });

  it('formats hours into HH:MM:SS when duration exceeds 1 hour', () => {
    expect(formatTime(3600)).toBe('01:00:00');
    expect(formatTime(3665)).toBe('01:01:05');
    expect(formatTime(7325)).toBe('02:02:05');
  });

  it('handles negative or invalid values gracefully', () => {
    expect(formatTime(-10)).toBe('00:00');
    expect(formatTime(NaN)).toBe('00:00');
    expect(formatTime(null)).toBe('00:00');
  });
});
