import { describe, expect, it } from 'vitest';
import type { Assignment, ScheduleStore } from '../src/types';
import {
  cellKey,
  clearWeekAssignments,
  countAssignmentsForEmployee,
  countAssignmentsForPosition,
  countAssignmentsInWeek,
  copyScheduleToNextWeek,
  dropAssignmentsOnLeave,
  getAssignedCountsForDate,
  getAssignment,
  moveOrSwapAssignments,
  parseCellKey,
  purgeEmployeeFromSchedules,
  purgePositionFromSchedules,
  removeAssignment,
  removeAssignmentsOnDate,
  setAssignment,
  setAssignmentEarly,
  updateAssignmentTime,
} from '../src/lib/schedule';

const WEEK = '2026-12-14';
const D14 = '2026-12-14';
const D15 = '2026-12-15';
const a = (employeeId: string, time?: string): Assignment =>
  time ? { employeeId, time } : { employeeId };

function base(): ScheduleStore {
  let schedules: ScheduleStore = {};
  schedules = setAssignment(schedules, WEEK, 'p1', D14, a('e1'));
  schedules = setAssignment(schedules, WEEK, 'p2', D14, a('e2'));
  schedules = setAssignment(schedules, WEEK, 'p1', D15, a('e3'));
  return schedules;
}

describe('排班基础操作', () => {
  it('cellKey 可正确解析，岗位 id 中带分隔符也能解析', () => {
    expect(cellKey('p1', D14)).toBe('p1|2026-12-14');
    expect(parseCellKey('p1|2026-12-14')).toEqual({ positionId: 'p1', date: D14 });
    expect(parseCellKey('dept|pos|2026-12-14')).toEqual({ positionId: 'dept|pos', date: D14 });
  });

  it('新增、读取、修改时间段与移除班次', () => {
    let schedules = base();
    expect(getAssignment(schedules, WEEK, 'p1', D14)).toEqual({ employeeId: 'e1' });

    schedules = updateAssignmentTime(schedules, WEEK, 'p1', D14, '6:30-10:30');
    expect(getAssignment(schedules, WEEK, 'p1', D14)).toEqual({
      employeeId: 'e1',
      time: '6:30-10:30',
    });

    schedules = updateAssignmentTime(schedules, WEEK, 'p1', D14, undefined);
    expect(getAssignment(schedules, WEEK, 'p1', D14)).toEqual({ employeeId: 'e1' });

    schedules = removeAssignment(schedules, WEEK, 'p1', D14);
    expect(getAssignment(schedules, WEEK, 'p1', D14)).toBeUndefined();
    expect(countAssignmentsInWeek(schedules, WEEK)).toBe(2);
  });

  it('空周会被清理；清空本周不影响其他周', () => {
    let schedules = setAssignment({}, WEEK, 'p1', D14, a('e1'));
    schedules[ '2026-12-21' ] = { [cellKey('p1', '2026-12-21')]: a('e9') };
    expect(clearWeekAssignments(schedules, WEEK)).toEqual({
      '2026-12-21': { [cellKey('p1', '2026-12-21')]: a('e9') },
    });
    const removed = removeAssignment(schedules, WEEK, 'p1', D14);
    expect(removed[WEEK]).toBeUndefined();
    expect(removed['2026-12-21']).toBeDefined();
  });
});

describe('员工在排班表内移动与交换', () => {
  it('拖到空位：移动', () => {
    const next = moveOrSwapAssignments(base(), WEEK, 'p1', D14, 'p2', D15);
    expect(getAssignment(next, WEEK, 'p1', D14)).toBeUndefined();
    expect(getAssignment(next, WEEK, 'p2', D15)).toEqual({ employeeId: 'e1' });
    expect(getAssignment(next, WEEK, 'p1', D15)).toEqual({ employeeId: 'e3' });
    expect(countAssignmentsInWeek(next, WEEK)).toBe(3);
  });

  it('拖到已有员工的格子：交换', () => {
    const next = moveOrSwapAssignments(base(), WEEK, 'p1', D14, 'p2', D14);
    expect(getAssignment(next, WEEK, 'p1', D14)).toEqual({ employeeId: 'e2' });
    expect(getAssignment(next, WEEK, 'p2', D14)).toEqual({ employeeId: 'e1' });
  });

  it('交换时保留各自的时间段', () => {
    let schedules = base();
    schedules = updateAssignmentTime(schedules, WEEK, 'p1', D14, '6:30-10:30');
    const next = moveOrSwapAssignments(schedules, WEEK, 'p1', D14, 'p2', D14);
    expect(getAssignment(next, WEEK, 'p2', D14)).toEqual({
      employeeId: 'e1',
      time: '6:30-10:30',
    });
    expect(getAssignment(next, WEEK, 'p1', D14)).toEqual({ employeeId: 'e2' });
  });

  it('拖到同一员工所在格：合并为一份', () => {
    let schedules = base();
    schedules = setAssignment(schedules, WEEK, 'p2', D15, a('e1'));
    const next = moveOrSwapAssignments(schedules, WEEK, 'p1', D14, 'p2', D15);
    expect(getAssignment(next, WEEK, 'p1', D14)).toBeUndefined();
    expect(getAssignment(next, WEEK, 'p2', D15)).toEqual({ employeeId: 'e1' });
    expect(countAssignmentsInWeek(next, WEEK)).toBe(3);
  });

  it('拖到自身或来源为空时不改变', () => {
    const schedules = base();
    expect(moveOrSwapAssignments(schedules, WEEK, 'p1', D14, 'p1', D14)).toBe(schedules);
    expect(moveOrSwapAssignments(schedules, WEEK, 'p9', D14, 'p1', D15)).toBe(schedules);
    expect(moveOrSwapAssignments(schedules, '2030-01-07', 'p1', D14, 'p1', D15)).toBe(schedules);
  });
});

describe('清理与统计辅助', () => {
  it('删除员工 / 岗位时清理所有周的引用', () => {
    let schedules = base();
    schedules = setAssignment(schedules, '2026-12-21', 'p2', '2026-12-21', a('e1'));
    const withoutE1 = purgeEmployeeFromSchedules(schedules, 'e1');
    expect(countAssignmentsForEmployee(withoutE1, 'e1')).toBe(0);
    expect(countAssignmentsForEmployee(withoutE1, 'e2')).toBe(1);
    expect(countAssignmentsForPosition(withoutE1, 'p2')).toBe(1);

    const withoutP1 = purgePositionFromSchedules(schedules, 'p1');
    expect(countAssignmentsForPosition(withoutP1, 'p1')).toBe(0);
    expect(countAssignmentsForEmployee(withoutP1, 'e1')).toBe(1);
    expect(countAssignmentsInWeek(withoutP1, WEEK)).toBe(1);
  });

  it('登记请假时移除当天该员工的全部排班', () => {
    let schedules = base();
    schedules = setAssignment(schedules, WEEK, 'p2', D15, a('e1'));
    const result = removeAssignmentsOnDate(schedules, D14, new Set(['e1']));
    expect(result.removed).toBe(1);
    expect(getAssignment(result.schedules, WEEK, 'p1', D14)).toBeUndefined();
    expect(getAssignment(result.schedules, WEEK, 'p2', D14)).toEqual({ employeeId: 'e2' });
    expect(getAssignment(result.schedules, WEEK, 'p1', D15)).toEqual({ employeeId: 'e3' });
    expect(getAssignment(result.schedules, WEEK, 'p2', D15)).toEqual({ employeeId: 'e1' });

    const none = removeAssignmentsOnDate(schedules, D14, new Set(['nobody']));
    expect(none.removed).toBe(0);
    expect(none.schedules).toBe(schedules);
  });

  it('统计某天各员工的排班数', () => {
    const counts = getAssignedCountsForDate(base(), D14);
    expect(counts.get('e1')).toBe(1);
    expect(counts.get('e2')).toBe(1);
    expect(counts.get('e3')).toBeUndefined();
  });

  it('沿用上周：整体平移到下一周，保留时间段，跳过与目标日请假冲突的班次', () => {
    let schedules = base();
    schedules = updateAssignmentTime(schedules, WEEK, 'p1', D14, '6:30-10:30');
    const copied = copyScheduleToNextWeek(
      schedules[WEEK],
      new Set(['e2|2026-12-21']),
    );
    expect(copied[cellKey('p1', '2026-12-21')]).toEqual({
      employeeId: 'e1',
      time: '6:30-10:30',
    });
    expect(copied[cellKey('p1', '2026-12-22')]).toEqual({ employeeId: 'e3' });
    expect(copied[cellKey('p2', '2026-12-21')]).toBeUndefined();
    expect(Object.keys(copied)).toHaveLength(2);
    // 原周数据不被修改
    expect(schedules[WEEK][cellKey('p2', D14)]).toEqual({ employeeId: 'e2' });
  });

  it('切换班次的提前到店标记，并保留已设置的时间段', () => {
    let schedules = base();
    schedules = updateAssignmentTime(schedules, WEEK, 'p1', D14, '6:30-10:30');
    schedules = setAssignmentEarly(schedules, WEEK, 'p1', D14, true);
    expect(getAssignment(schedules, WEEK, 'p1', D14)).toEqual({
      employeeId: 'e1',
      time: '6:30-10:30',
      early: true,
    });

    // 修改时间段时不会丢掉提前标记
    schedules = updateAssignmentTime(schedules, WEEK, 'p1', D14, '7:00-11:00');
    expect(getAssignment(schedules, WEEK, 'p1', D14)).toEqual({
      employeeId: 'e1',
      time: '7:00-11:00',
      early: true,
    });

    // 再次切换关闭提前标记，时间段仍保留
    schedules = setAssignmentEarly(schedules, WEEK, 'p1', D14, false);
    expect(getAssignment(schedules, WEEK, 'p1', D14)).toEqual({
      employeeId: 'e1',
      time: '7:00-11:00',
    });
  });

  it('移动 / 交换排班时提前标记跟随员工，沿用上周时一并复制', () => {
    let schedules = base();
    schedules = setAssignmentEarly(schedules, WEEK, 'p1', D14, true);
    const moved = moveOrSwapAssignments(schedules, WEEK, 'p1', D14, 'p2', D15);
    expect(getAssignment(moved, WEEK, 'p2', D15)).toEqual({ employeeId: 'e1', early: true });
    expect(getAssignment(moved, WEEK, 'p1', D14)).toBeUndefined();

    const swapped = moveOrSwapAssignments(schedules, WEEK, 'p1', D14, 'p2', D14);
    expect(getAssignment(swapped, WEEK, 'p2', D14)).toEqual({ employeeId: 'e1', early: true });
    expect(getAssignment(swapped, WEEK, 'p1', D14)).toEqual({ employeeId: 'e2' });

    const copied = copyScheduleToNextWeek(schedules[WEEK]);
    expect(copied[cellKey('p1', '2026-12-21')]).toEqual({ employeeId: 'e1', early: true });
    expect(copied[cellKey('p2', '2026-12-21')]).toEqual({ employeeId: 'e2' });
  });

  it('兜底清理与请假冲突的排班', () => {
    const next = dropAssignmentsOnLeave(base(), [
      { id: 'l1', employeeId: 'e1', date: D14 },
      { id: 'l2', employeeId: 'e3', date: D15 },
    ]);
    expect(countAssignmentsInWeek(next, WEEK)).toBe(1);
    expect(getAssignment(next, WEEK, 'p2', D14)).toEqual({ employeeId: 'e2' });
  });
});
