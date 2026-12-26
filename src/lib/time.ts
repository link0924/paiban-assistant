export interface ParsedTimeRange {
  /** 规范化后的文本，如 9-14 → 9:00-14:00 */
  text: string;
  /** 时长（小时），如 4.5 */
  hours: number;
}

const TIME_RANGE_RE =
  /^\s*(\d{1,2})(?:[:：](\d{1,2}))?\s*(?:[-–—~～至到])\s*(\d{1,2})(?:[:：](\d{1,2}))?\s*$/;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** 将分钟数格式化为 6:30 或 17:00 */
export function formatClock(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${pad2(minutes)}`;
}

/**
 * 解析班次时间段，支持 6:30-10:30、9-14、17：00~20：00 等写法（全角/半角冒号与常见分隔符均可）。
 * 结束时间必须晚于开始时间；非法或跨天时间段返回 null。
 */
export function parseTimeRange(input: string): ParsedTimeRange | null {
  const match = TIME_RANGE_RE.exec(input);
  if (!match) return null;
  const startHour = Number(match[1]);
  const startMinute = Number(match[2] ?? 0);
  const endHour = Number(match[3]);
  const endMinute = Number(match[4] ?? 0);

  if (startHour > 24 || endHour > 24) return null;
  if (startMinute > 59 || endMinute > 59) return null;
  if (startHour === 24 && startMinute > 0) return null;
  if (endHour === 24 && endMinute > 0) return null;

  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  if (end <= start) return null;

  const hours = Math.round(((end - start) / 60) * 100) / 100;
  return {
    text: `${formatClock(start)}-${formatClock(end)}`,
    hours,
  };
}
