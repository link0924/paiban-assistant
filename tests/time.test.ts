import { describe, expect, it } from 'vitest';
import { formatClock, parseTimeRange } from '../src/lib/time';

describe('班次时间段解析', () => {
  it('解析并规范化常见写法', () => {
    expect(parseTimeRange('6:30-10:30')).toEqual({ text: '6:30-10:30', hours: 4 });
    expect(parseTimeRange('9-14')).toEqual({ text: '9:00-14:00', hours: 5 });
    expect(parseTimeRange('17：00~20：00')).toEqual({ text: '17:00-20:00', hours: 3 });
    expect(parseTimeRange('10:30至14:30')).toEqual({ text: '10:30-14:30', hours: 4 });
    expect(parseTimeRange(' 7 — 13 ')).toEqual({ text: '7:00-13:00', hours: 6 });
    expect(parseTimeRange('9:30-14:30')?.hours).toBe(5);
    expect(parseTimeRange('22:00-24:00')).toEqual({ text: '22:00-24:00', hours: 2 });
  });

  it('拒绝非法、相等或倒置的时间段', () => {
    expect(parseTimeRange('')).toBeNull();
    expect(parseTimeRange('abc')).toBeNull();
    expect(parseTimeRange('14:00-14:00')).toBeNull();
    expect(parseTimeRange('14:00-10:00')).toBeNull();
    expect(parseTimeRange('25:00-26:00')).toBeNull();
    expect(parseTimeRange('9:75-10:00')).toBeNull();
    expect(parseTimeRange('9:00-2:00')).toBeNull();
    expect(parseTimeRange('9点-14点')).toBeNull();
  });

  it('格式化时钟', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(390)).toBe('6:30');
    expect(formatClock(870)).toBe('14:30');
    expect(formatClock(1440)).toBe('24:00');
  });
});
