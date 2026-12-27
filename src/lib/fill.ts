import type { Assignment, FillClipboard, LeaveRecord, Position } from '../types';

/** 一次粘贴的目标格 */
export interface FillTarget {
  positionId: string;
  date: string;
}

/** 根据剪贴板模板生成要写入的班次（只带模板里有的时间段与提前标记） */
export function buildFillAssignment(clipboard: FillClipboard): Assignment {
  const assignment: Assignment = { employeeId: clipboard.employeeId };
  if (clipboard.time) assignment.time = clipboard.time;
  if (clipboard.early) assignment.early = true;
  return assignment;
}

/** 整行目标：某个岗位在周一至周日的全部格子 */
export function getFillRowTargets(positionId: string, dates: string[]): FillTarget[] {
  return dates.map((date) => ({ positionId, date }));
}

/** 整列目标：某一天的全部岗位格子（按岗位显示顺序） */
export function getFillColumnTargets(positions: Position[], date: string): FillTarget[] {
  return positions.map((position) => ({ positionId: position.id, date }));
}

/** 该员工在这一天是否已登记请假 */
export function isEmployeeOnLeave(
  leaves: LeaveRecord[],
  employeeId: string,
  date: string,
): boolean {
  return leaves.some((leave) => leave.employeeId === employeeId && leave.date === date);
}

/**
 * 从填充目标里剔除「模板员工当天已请假」的格子（请假当天不排班）。
 * 返回可写入的目标与因请假跳过的天数。
 */
export function splitFillTargetsByLeave(
  targets: FillTarget[],
  leaves: LeaveRecord[],
  employeeId: string,
): { eligible: FillTarget[]; skipped: FillTarget[] } {
  const eligible: FillTarget[] = [];
  const skipped: FillTarget[] = [];
  for (const target of targets) {
    if (isEmployeeOnLeave(leaves, employeeId, target.date)) skipped.push(target);
    else eligible.push(target);
  }
  return { eligible, skipped };
}
