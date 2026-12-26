import type {
  AppData,
  Assignment,
  Employee,
  LeaveRecord,
  Position,
  RowColorKey,
  ScheduleStore,
  ShiftGroup,
  WeekSchedule,
} from '../types';
import { ROW_COLOR_KEYS } from '../data/colors';
import { createInitialData } from '../data/seed';
import { fromISODate, getWeekDates, isValidISODate } from '../lib/date';
import { dropAssignmentsOnLeave, parseCellKey } from '../lib/schedule';
import { parseTimeRange } from '../lib/time';

export const STORAGE_KEY = 'paiban-assistant:v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isEmployee(value: unknown): value is Employee {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    (value.type === 'formal' || value.type === 'temp') &&
    typeof value.createdAt === 'number'
  );
}

function isPosition(value: unknown): value is Position {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.name) &&
    isNonEmptyString(value.department) &&
    (value.group === 'A' || value.group === 'B') &&
    typeof value.hours === 'number' &&
    Number.isFinite(value.hours) &&
    value.hours > 0 &&
    value.hours <= 24 &&
    typeof value.color === 'string' &&
    (ROW_COLOR_KEYS as string[]).includes(value.color) &&
    typeof value.createdAt === 'number'
  );
}

function isLeave(value: unknown): value is LeaveRecord {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.employeeId) &&
    isValidISODate(value.date)
  );
}

/**
 * 兼容旧版数据：早期版本把提前到店存成独立的 earlyArrivals 记录，
 * 现在改为班次上的 early 字段。这里解析出需要迁移的 `${employeeId}|${date}` 集合。
 */
function collectLegacyEarlyKeys(value: unknown, employeeIds: Set<string>): Set<string> {
  const keys = new Set<string>();
  if (!Array.isArray(value)) return keys;
  for (const item of value) {
    if (!isRecord(item)) continue;
    if (!isNonEmptyString(item.employeeId) || !isValidISODate(item.date)) continue;
    if (!employeeIds.has(item.employeeId)) continue;
    keys.add(`${item.employeeId}|${item.date}`);
  }
  return keys;
}

/**
 * 解析并清洗本地存储的数据。
 * 会丢弃引用了不存在员工/岗位的排班、时间格式无效的时间段、以及请假当天的排班。
 */
export function parseStoredData(raw: string): AppData | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== 1) return null;
  if (!Array.isArray(parsed.employees) || !Array.isArray(parsed.positions)) return null;
  if (!isRecord(parsed.schedules)) return null;

  const employeeIds = new Set<string>();
  const employees: Employee[] = [];
  for (const item of parsed.employees) {
    if (!isEmployee(item) || employeeIds.has(item.id)) continue;
    employeeIds.add(item.id);
    // 只保留当前需要的字段：旧版本数据里的 role 等字段会被自然丢弃
    employees.push({
      id: item.id,
      name: item.name.trim(),
      type: item.type,
      createdAt: item.createdAt,
    });
  }

  const positionIds = new Set<string>();
  const positions: Position[] = [];
  for (const item of parsed.positions) {
    if (!isPosition(item) || positionIds.has(item.id)) continue;
    positionIds.add(item.id);
    positions.push({
      ...item,
      name: item.name.trim(),
      department: item.department.trim(),
      group: item.group as ShiftGroup,
      color: item.color as RowColorKey,
    });
  }

  const departments: string[] = [];
  if (Array.isArray(parsed.departments)) {
    for (const item of parsed.departments) {
      if (isNonEmptyString(item) && !departments.includes(item.trim())) {
        departments.push(item.trim());
      }
    }
  }
  for (const position of positions) {
    if (!departments.includes(position.department)) departments.push(position.department);
  }

  const leaves: LeaveRecord[] = [];
  const leaveKeys = new Set<string>();
  if (Array.isArray(parsed.leaves)) {
    for (const item of parsed.leaves) {
      if (!isLeave(item) || !employeeIds.has(item.employeeId)) continue;
      const key = `${item.employeeId}|${item.date}`;
      if (leaveKeys.has(key)) continue;
      leaveKeys.add(key);
      leaves.push({ id: item.id, employeeId: item.employeeId, date: item.date });
    }
  }

  const legacyEarlyKeys = collectLegacyEarlyKeys(parsed.earlyArrivals, employeeIds);

  const schedules: ScheduleStore = {};
  for (const [weekKey, weekValue] of Object.entries(parsed.schedules)) {
    if (!isValidISODate(weekKey) || !isRecord(weekValue)) continue;
    const validDates = new Set(getWeekDates(fromISODate(weekKey)));
    const week: WeekSchedule = {};
    for (const [key, value] of Object.entries(weekValue)) {
      if (!isRecord(value) || !isNonEmptyString(value.employeeId)) continue;
      const { positionId, date } = parseCellKey(key);
      if (!validDates.has(date) || !positionIds.has(positionId)) continue;
      if (!employeeIds.has(value.employeeId)) continue;
      const assignment: Assignment = { employeeId: value.employeeId };
      if (isNonEmptyString(value.time)) {
        const parsedTime = parseTimeRange(value.time);
        if (parsedTime) assignment.time = parsedTime.text;
      }
      if (
        value.early === true ||
        legacyEarlyKeys.has(`${assignment.employeeId}|${date}`)
      ) {
        assignment.early = true;
      }
      week[key] = assignment;
    }
    if (Object.keys(week).length > 0) schedules[weekKey] = week;
  }

  // 先清理请假当天的排班（包括其中的提前到店标记）
  return {
    version: 1,
    employees,
    positions,
    departments,
    schedules: dropAssignmentsOnLeave(schedules, leaves),
    leaves,
  };
}

export function loadAppData(): AppData {
  if (typeof localStorage === 'undefined') return createInitialData();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialData();
    return parseStoredData(raw) ?? createInitialData();
  } catch {
    return createInitialData();
  }
}

export function saveAppData(data: AppData): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
