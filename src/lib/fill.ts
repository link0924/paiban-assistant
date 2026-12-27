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

/**
 * 矩形框选目标：按显示顺序的岗位列表 + 一周日期，取 [top..bottom] 行 × [left..right] 列的全部格子。
 * 行号按岗位在排班表中的显示顺序（0 开始），列号按周一至周日（0 开始）。
 */
export function getFillRectTargets(
  orderedPositions: Position[],
  dates: string[],
  start: { row: number; col: number },
  end: { row: number; col: number },
): FillTarget[] {
  const top = Math.min(start.row, end.row);
  const bottom = Math.max(start.row, end.row);
  const left = Math.min(start.col, end.col);
  const right = Math.max(start.col, end.col);
  const targets: FillTarget[] = [];
  for (let row = top; row <= bottom; row += 1) {
    const position = orderedPositions[row];
    if (!position) continue;
    for (let col = left; col <= right; col += 1) {
      const date = dates[col];
      if (!date) continue;
      targets.push({ positionId: position.id, date });
    }
  }
  return targets;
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
 * 返回可写入的目标与因请假跳过的格子。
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
