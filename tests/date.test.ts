import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatDateChip,
  formatMonthDayCN,
  formatShortMonthDay,
  formatWeekRange,
  fromISODate,
  getISOWeekInfo,
  getMonthForWeek,
  getWeekDates,
  isDateInMonth,
  isValidISODate,
  shiftMonth,
  startOfWeek,
  toISODate,
  weekdayOfISO,
} from '../src/lib/date';

describe('日期工具', () => {
  it('以周一为一周的开始', () => {
    expect(toISODate(startOfWeek(fromISODate('2026-12-14')))).toBe('2026-12-14'); // 周一
    expect(toISODate(startOfWeek(fromISODate('2026-12-20')))).toBe('2026-12-14'); // 周日归属本周
    expect(toISODate(startOfWeek(fromISODate('2026-12-21')))).toBe('2026-12-21');
    expect(toISODate(startOfWeek(fromISODate('2027-01-03')))).toBe('2026-12-28'); // 跨年
  });

  it('生成一周 7 天并正确跨月', () => {
    expect(getWeekDates(fromISODate('2026-12-28'))).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('格式化周范围', () => {
    expect(formatWeekRange(fromISODate('2026-12-14'))).toBe('12月14日 – 12月20日');
    expect(formatWeekRange(fromISODate('2026-12-28'))).toBe('2026年12月28日 – 2027年1月3日');
    expect(formatWeekRange(fromISODate('2026-03-30'))).toBe('3月30日 – 4月5日');
  });

  it('计算 ISO 周数', () => {
    expect(getISOWeekInfo(fromISODate('2026-12-14'))).toEqual({ year: 2026, week: 51 });
    expect(getISOWeekInfo(fromISODate('2026-12-28'))).toEqual({ year: 2026, week: 53 });
    expect(getISOWeekInfo(fromISODate('2027-01-04'))).toEqual({ year: 2027, week: 1 });
  });

  it('切换周时推断统计月份：包含今天取本月，否则取周四所在月', () => {
    const today = fromISODate('2026-12-26');
    expect(getMonthForWeek(fromISODate('2026-12-21'), today)).toEqual({ year: 2026, month: 12 });
    expect(getMonthForWeek(fromISODate('2026-12-28'), today)).toEqual({ year: 2026, month: 12 });
    expect(getMonthForWeek(fromISODate('2027-01-04'), today)).toEqual({ year: 2027, month: 1 });
    expect(getMonthForWeek(fromISODate('2026-11-30'), today)).toEqual({ year: 2026, month: 12 });
  });

  it('月份加减与日期归属判断', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(isDateInMonth('2026-12-14', 2026, 12)).toBe(true);
    expect(isDateInMonth('2027-01-01', 2026, 12)).toBe(false);
  });

  it('校验 ISO 日期并处理非法日期', () => {
    expect(isValidISODate('2026-12-14')).toBe(true);
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('2026-1-1')).toBe(false);
  });

  it('格式化中文日期与星期', () => {
    expect(weekdayOfISO('2026-12-14')).toBe('周一');
    expect(weekdayOfISO('2026-12-20')).toBe('周日');
    expect(formatMonthDayCN('2026-12-14')).toBe('12月14日');
    expect(formatShortMonthDay('2026-12-14')).toBe('12/14');
    expect(formatDateChip(new Date(2026, 11, 26))).toBe('2026年12月26日 周六');
    expect(toISODate(addDays(fromISODate('2026-12-31'), 1))).toBe('2027-01-01');
  });
});
