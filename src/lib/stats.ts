import type {
  Assignment,
  Employee,
  LeaveRecord,
  Position,
  ScheduleStore,
} from '../types';
import { isDateInMonth } from './date';
import { parseCellKey } from './schedule';
import { parseTimeRange } from './time';

/** 四舍五入到两位小数，避免 0.1 + 0.2 之类的浮点误差 */
export function roundHours(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** 工时展示：整数不带小数，小数最多保留两位并去掉末尾 0 */
export function formatHours(value: number): string {
  const rounded = roundHours(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/** 某个班次的实际工时：优先按设置的具体时间段计算，否则使用岗位默认工时 */
export function getAssignmentHours(assignment: Assignment, position: Position): number {
  if (assignment.time) {
    const parsed = parseTimeRange(assignment.time);
    if (parsed) return parsed.hours;
  }
  return position.hours;
}

export interface PositionMonthStat {
  positionId: string;
  /** 天数 = 该岗位上的班次数（每个岗位每天最多一个班次） */
  days: number;
  /** 工时 = 各班次实际工时之和 */
  hours: number;
}

/** 按「部门 + 岗位名称」合并 A/B 行后的天数统计（同一天只算一次） */
export interface PositionGroupMonthStat {
  days: number;
  morningDays: number;
  afternoonDays: number;
}

export interface EmployeeMonthStats {
  employeeId: string;
  /** 工作天数：按实际出勤日期去重 */
  workDays: number;
  /** 上午班天数：A 组岗位上出勤的日期去重 */
  morningDays: number;
  /** 下午班天数：B 组岗位上出勤的日期去重 */
  afternoonDays: number;
  /** 请假天数：当月请假记录数（按日期去重） */
  leaveDays: number;
  leaveDates: string[];
  totalShifts: number;
  totalHours: number;
  byPosition: Record<string, PositionMonthStat>;
  /** 岗位组（key 为 `${department}||${positionName}`）的天数统计 */
  positionGroups: Record<string, PositionGroupMonthStat>;
}

interface InternalGroupStats {
  all: Set<string>;
  morning: Set<string>;
  afternoon: Set<string>;
}

interface InternalStats {
  workDates: Set<string>;
  morningDates: Set<string>;
  afternoonDates: Set<string>;
  leaveDates: Set<string>;
  totalShifts: number;
  totalHours: number;
  byPosition: Record<string, { days: number; hours: number }>;
  positionGroups: Record<string, InternalGroupStats>;
}

/** 岗位组 key：同一部门下同名岗位的 A/B 两行归为一组 */
export function positionGroupKey(position: Pick<Position, 'department' | 'name'>): string {
  return `${position.department}||${position.name}`;
}

/**
 * 计算某个月每位员工的统计。
 * - 工作天数按日期去重：同一天上 A、B 两个班次只算 1 个工作日
 * - 上午班 / 下午班天数按日期去重，分别对应 A 组、B 组岗位
 * - 岗位天数 / 工时按该岗位上的班次数和实际工时汇总
 */
export function computeMonthlyStats(
  employees: Employee[],
  positions: Position[],
  schedules: ScheduleStore,
  leaves: LeaveRecord[],
  year: number,
  month: number,
): Record<string, EmployeeMonthStats> {
  const internal: Record<string, InternalStats> = {};
  for (const employee of employees) {
    internal[employee.id] = {
      workDates: new Set(),
      morningDates: new Set(),
      afternoonDates: new Set(),
      leaveDates: new Set(),
      totalShifts: 0,
      totalHours: 0,
      byPosition: {},
      positionGroups: {},
    };
  }

  const positionById = new Map(positions.map((position) => [position.id, position]));

  for (const week of Object.values(schedules)) {
    for (const [key, assignment] of Object.entries(week)) {
      const { positionId, date } = parseCellKey(key);
      const stats = internal[assignment.employeeId];
      if (!stats) continue;
      if (!isDateInMonth(date, year, month)) continue;
      const position = positionById.get(positionId);
      if (!position) continue;

      stats.workDates.add(date);
      if (position.group === 'A') stats.morningDates.add(date);
      else stats.afternoonDates.add(date);

      const hours = getAssignmentHours(assignment, position);
      stats.totalShifts += 1;
      stats.totalHours += hours;

      const positionStat = stats.byPosition[positionId] ?? { days: 0, hours: 0 };
      positionStat.days += 1;
      positionStat.hours += hours;
      stats.byPosition[positionId] = positionStat;

      const groupKey = positionGroupKey(position);
      const groupStat: InternalGroupStats = stats.positionGroups[groupKey] ?? {
        all: new Set<string>(),
        morning: new Set<string>(),
        afternoon: new Set<string>(),
      };
      groupStat.all.add(date);
      if (position.group === 'A') groupStat.morning.add(date);
      else groupStat.afternoon.add(date);
      stats.positionGroups[groupKey] = groupStat;
    }
  }

  for (const leave of leaves) {
    const stats = internal[leave.employeeId];
    if (!stats) continue;
    if (!isDateInMonth(leave.date, year, month)) continue;
    stats.leaveDates.add(leave.date);
  }

  const result: Record<string, EmployeeMonthStats> = {};
  for (const employee of employees) {
    const stats = internal[employee.id];
    const byPosition: Record<string, PositionMonthStat> = {};
    for (const [positionId, value] of Object.entries(stats.byPosition)) {
      byPosition[positionId] = {
        positionId,
        days: value.days,
        hours: roundHours(value.hours),
      };
    }
    const groups: Record<string, PositionGroupMonthStat> = {};
    for (const [key, value] of Object.entries(stats.positionGroups)) {
      groups[key] = {
        days: value.all.size,
        morningDays: value.morning.size,
        afternoonDays: value.afternoon.size,
      };
    }
    result[employee.id] = {
      employeeId: employee.id,
      workDays: stats.workDates.size,
      morningDays: stats.morningDates.size,
      afternoonDays: stats.afternoonDates.size,
      leaveDays: stats.leaveDates.size,
      leaveDates: [...stats.leaveDates].sort(),
      totalShifts: stats.totalShifts,
      totalHours: roundHours(stats.totalHours),
      byPosition,
      positionGroups: groups,
    };
  }
  return result;
}

/** 汇总一组员工某月的班次、工时和请假天数 */
export function summarizeStats(list: EmployeeMonthStats[]): {
  totalShifts: number;
  totalHours: number;
  leaveDays: number;
} {
  let totalShifts = 0;
  let totalHours = 0;
  let leaveDays = 0;
  for (const item of list) {
    totalShifts += item.totalShifts;
    totalHours += item.totalHours;
    leaveDays += item.leaveDays;
  }
  return { totalShifts, totalHours: roundHours(totalHours), leaveDays };
}
