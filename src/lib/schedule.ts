import type {
  Assignment,
  LeaveRecord,
  Position,
  ScheduleStore,
  WeekSchedule,
} from '../types';
import { addDays, fromISODate, toISODate } from './date';

/** 班次单元格键：`${positionId}|${dateISO}` */
export function cellKey(positionId: string, date: string): string {
  return `${positionId}|${date}`;
}

export function parseCellKey(key: string): { positionId: string; date: string } {
  const index = key.lastIndexOf('|');
  return { positionId: key.slice(0, index), date: key.slice(index + 1) };
}

export function getAssignment(
  schedules: ScheduleStore,
  weekKey: string,
  positionId: string,
  date: string,
): Assignment | undefined {
  return schedules[weekKey]?.[cellKey(positionId, date)];
}

const EMPTY_WEEK: WeekSchedule = {};

/** 设置某个班次，返回新的排班数据；若该周为空则清理掉空周 */
export function setAssignment(
  schedules: ScheduleStore,
  weekKey: string,
  positionId: string,
  date: string,
  assignment: Assignment,
): ScheduleStore {
  return {
    ...schedules,
    [weekKey]: {
      ...(schedules[weekKey] ?? EMPTY_WEEK),
      [cellKey(positionId, date)]: assignment,
    },
  };
}

/** 修改某个班次的时间段；time 为 undefined 表示恢复默认工时 */
export function updateAssignmentTime(
  schedules: ScheduleStore,
  weekKey: string,
  positionId: string,
  date: string,
  time: string | undefined,
): ScheduleStore {
  const week = schedules[weekKey];
  const key = cellKey(positionId, date);
  const current = week?.[key];
  if (!week || !current) return schedules;

  const next: Assignment = { employeeId: current.employeeId };
  if (current.early) next.early = true;
  if (time) next.time = time;
  if (current.time === next.time) return schedules;

  return {
    ...schedules,
    [weekKey]: { ...week, [key]: next },
  };
}

/** 切换某个班次的「提前到店」标记（员工名字变白） */
export function setAssignmentEarly(
  schedules: ScheduleStore,
  weekKey: string,
  positionId: string,
  date: string,
  early: boolean,
): ScheduleStore {
  const week = schedules[weekKey];
  const key = cellKey(positionId, date);
  const current = week?.[key];
  if (!week || !current) return schedules;
  if (Boolean(current.early) === early) return schedules;

  const next: Assignment = { employeeId: current.employeeId };
  if (current.time) next.time = current.time;
  if (early) next.early = true;
  return { ...schedules, [weekKey]: { ...week, [key]: next } };
}

/** 移除某个班次，返回新的排班数据 */
export function removeAssignment(
  schedules: ScheduleStore,
  weekKey: string,
  positionId: string,
  date: string,
): ScheduleStore {
  const week = schedules[weekKey];
  const key = cellKey(positionId, date);
  if (!week || !week[key]) return schedules;
  const nextWeek = { ...week };
  delete nextWeek[key];
  const nextSchedules = { ...schedules };
  if (Object.keys(nextWeek).length === 0) {
    delete nextSchedules[weekKey];
  } else {
    nextSchedules[weekKey] = nextWeek;
  }
  return nextSchedules;
}

/**
 * 把某个班次移动到目标格：
 * - 目标为空：直接移动
 * - 目标已有人：两人交换
 * - 目标是同一员工：去掉来源格，合并为一份
 */
export function moveOrSwapAssignments(
  schedules: ScheduleStore,
  weekKey: string,
  fromPositionId: string,
  fromDate: string,
  toPositionId: string,
  toDate: string,
): ScheduleStore {
  const week = schedules[weekKey];
  if (!week) return schedules;
  const fromKey = cellKey(fromPositionId, fromDate);
  const toKey = cellKey(toPositionId, toDate);
  if (fromKey === toKey) return schedules;
  const source = week[fromKey];
  if (!source) return schedules;

  const nextWeek: WeekSchedule = { ...week };
  const target = week[toKey];
  if (target && target.employeeId !== source.employeeId) {
    nextWeek[fromKey] = target;
    nextWeek[toKey] = source;
  } else {
    delete nextWeek[fromKey];
    nextWeek[toKey] = target ?? source;
  }
  return { ...schedules, [weekKey]: nextWeek };
}

/**
 * 把某一周的排班整体平移到下一周（日期 +7 天），用于「沿用上周」。
 * blockedKeys 为 `${employeeId}|${目标日期}` 的集合，命中的班次（目标日请假）会被跳过。
 */
export function copyScheduleToNextWeek(
  week: WeekSchedule,
  blockedKeys?: Set<string>,
): WeekSchedule {
  const next: WeekSchedule = {};
  for (const [key, assignment] of Object.entries(week)) {
    const { positionId, date } = parseCellKey(key);
    const targetDate = toISODate(addDays(fromISODate(date), 7));
    if (blockedKeys?.has(`${assignment.employeeId}|${targetDate}`)) continue;
    const copied: Assignment = { employeeId: assignment.employeeId };
    if (assignment.time) copied.time = assignment.time;
    if (assignment.early) copied.early = true;
    next[cellKey(positionId, targetDate)] = copied;
  }
  return next;
}

/** 清空某一周的全部排班，不影响请假登记 */
export function clearWeekAssignments(schedules: ScheduleStore, weekKey: string): ScheduleStore {
  if (!schedules[weekKey]) return schedules;
  const next = { ...schedules };
  delete next[weekKey];
  return next;
}

/** 删除员工时，清理其全部排班 */
export function purgeEmployeeFromSchedules(
  schedules: ScheduleStore,
  employeeId: string,
): ScheduleStore {
  return filterScheduleStore(schedules, (assignment) => assignment.employeeId !== employeeId);
}

/** 删除岗位时，清理该岗位的全部排班 */
export function purgePositionFromSchedules(
  schedules: ScheduleStore,
  positionId: string,
): ScheduleStore {
  return filterScheduleStore(
    schedules,
    (assignment, positionIdInKey) => {
      void assignment;
      return positionIdInKey !== positionId;
    },
  );
}

function filterScheduleStore(
  schedules: ScheduleStore,
  keep: (assignment: Assignment, positionId: string, date: string) => boolean,
): ScheduleStore {
  let changed = false;
  const next: ScheduleStore = {};
  for (const [weekKey, week] of Object.entries(schedules)) {
    const nextWeek: WeekSchedule = {};
    for (const [key, assignment] of Object.entries(week)) {
      const { positionId, date } = parseCellKey(key);
      if (keep(assignment, positionId, date)) {
        nextWeek[key] = assignment;
      } else {
        changed = true;
      }
    }
    if (Object.keys(nextWeek).length > 0) next[weekKey] = nextWeek;
  }
  return changed ? next : schedules;
}

/** 移除指定日期上、指定员工集合的全部排班（用于登记请假） */
export function removeAssignmentsOnDate(
  schedules: ScheduleStore,
  date: string,
  employeeIds: Set<string>,
): { schedules: ScheduleStore; removed: number } {
  if (employeeIds.size === 0) return { schedules, removed: 0 };
  let removed = 0;
  const next: ScheduleStore = {};
  for (const [weekKey, week] of Object.entries(schedules)) {
    const nextWeek: WeekSchedule = {};
    for (const [key, assignment] of Object.entries(week)) {
      const parsed = parseCellKey(key);
      if (parsed.date === date && employeeIds.has(assignment.employeeId)) {
        removed += 1;
      } else {
        nextWeek[key] = assignment;
      }
    }
    if (Object.keys(nextWeek).length > 0) next[weekKey] = nextWeek;
  }
  return removed > 0 ? { schedules: next, removed } : { schedules, removed: 0 };
}

/**
 * 保证「请假当天不排班」：移除与请假记录同员工同日期的排班。
 * 用于读取本地数据后的兜底清理。
 */
export function dropAssignmentsOnLeave(
  schedules: ScheduleStore,
  leaves: LeaveRecord[],
): ScheduleStore {
  if (leaves.length === 0) return schedules;
  const leaveKeys = new Set(leaves.map((leave) => `${leave.employeeId}|${leave.date}`));
  return filterScheduleStore(
    schedules,
    (assignment, _positionId, date) => !leaveKeys.has(`${assignment.employeeId}|${date}`),
  );
}

export function countAssignmentsInWeek(schedules: ScheduleStore, weekKey: string): number {
  return Object.keys(schedules[weekKey] ?? EMPTY_WEEK).length;
}

export function countAssignmentsForEmployee(schedules: ScheduleStore, employeeId: string): number {
  let count = 0;
  for (const week of Object.values(schedules)) {
    for (const assignment of Object.values(week)) {
      if (assignment.employeeId === employeeId) count += 1;
    }
  }
  return count;
}

export function countAssignmentsForPosition(schedules: ScheduleStore, positionId: string): number {
  let count = 0;
  for (const week of Object.values(schedules)) {
    for (const key of Object.keys(week)) {
      if (parseCellKey(key).positionId === positionId) count += 1;
    }
  }
  return count;
}

/** 统计某一天每个员工被排了几个班次（用于请假弹窗提示「当日有排班」） */
export function getAssignedCountsForDate(
  schedules: ScheduleStore,
  date: string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const week of Object.values(schedules)) {
    for (const [key, assignment] of Object.entries(week)) {
      if (parseCellKey(key).date !== date) continue;
      counts.set(assignment.employeeId, (counts.get(assignment.employeeId) ?? 0) + 1);
    }
  }
  return counts;
}

export function positionsForDepartment(
  positions: Position[],
  department: string,
): Position[] {
  return positions.filter((position) => position.department === department);
}
