export const WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** 将本地日期格式化为 YYYY-MM-DD（不使用 UTC，避免时区偏移） */
export function toISODate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** 将 YYYY-MM-DD 解析为本地零点日期 */
export function fromISODate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function isValidISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = fromISODate(value);
  return !Number.isNaN(date.getTime()) && toISODate(date) === value;
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** 日期加减天数，返回新对象，自动处理跨月、跨年 */
export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

/** 取某天所在周的周一（周一为一周的开始） */
export function startOfWeek(date: Date): Date {
  const day = startOfDay(date);
  const weekday = day.getDay(); // 周日为 0
  const offset = weekday === 0 ? -6 : 1 - weekday;
  return addDays(day, offset);
}

/** 返回从周一开始的 7 个日期（YYYY-MM-DD） */
export function getWeekDates(weekStart: Date): string[] {
  return Array.from({ length: 7 }, (_, index) => toISODate(addDays(weekStart, index)));
}

export function weekdayOfISO(iso: string): string {
  return WEEKDAY_SHORT[fromISODate(iso).getDay()];
}

/** ISO 8601 周数（用于标题中的第几周） */
export function getISOWeekInfo(date: Date): { year: number; week: number } {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNumber = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNumber);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year: target.getUTCFullYear(), week };
}

/** 12月21日 – 12月27日；跨年时补全年份 */
export function formatWeekRange(weekStart: Date): string {
  const end = addDays(weekStart, 6);
  const startYear = weekStart.getFullYear();
  const endYear = end.getFullYear();
  const startText = `${weekStart.getMonth() + 1}月${weekStart.getDate()}日`;
  const endText = `${end.getMonth() + 1}月${end.getDate()}日`;
  if (startYear !== endYear) {
    return `${startYear}年${startText} – ${endYear}年${endText}`;
  }
  return `${startText} – ${endText}`;
}

/** 某周默认对应的统计月份：若包含今天则取今天所在月，否则取周四所在月 */
export function getMonthForWeek(weekStart: Date, today: Date): { year: number; month: number } {
  const dates = getWeekDates(weekStart);
  const todayISO = toISODate(today);
  if (dates.includes(todayISO)) {
    return { year: today.getFullYear(), month: today.getMonth() + 1 };
  }
  const thursday = addDays(weekStart, 3);
  return { year: thursday.getFullYear(), month: thursday.getMonth() + 1 };
}

export function shiftMonth(
  month: { year: number; month: number },
  delta: number,
): { year: number; month: number } {
  const next = new Date(month.year, month.month - 1 + delta, 1);
  return { year: next.getFullYear(), month: next.getMonth() + 1 };
}

export function isDateInMonth(iso: string, year: number, month: number): boolean {
  return Number(iso.slice(0, 4)) === year && Number(iso.slice(5, 7)) === month;
}

export function formatMonthLabel(month: { year: number; month: number }): string {
  return `${month.year}年${month.month}月`;
}

/** 12月14日 */
export function formatMonthDayCN(iso: string): string {
  const date = fromISODate(iso);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

/** 12/14 */
export function formatShortMonthDay(iso: string): string {
  const date = fromISODate(iso);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** 2026年12月26日 周六 */
export function formatDateChip(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_SHORT[date.getDay()]}`;
}
