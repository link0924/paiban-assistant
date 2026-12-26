import { describe, expect, it } from 'vitest';
import type { Employee, LeaveRecord, Position, ScheduleStore } from '../src/types';
import { setAssignment, updateAssignmentTime } from '../src/lib/schedule';
import {
  computeMonthlyStats,
  formatHours,
  getAssignmentHours,
  roundHours,
  summarizeStats,
} from '../src/lib/stats';

const employees: Employee[] = [
  { id: 'e1', name: '陈晓雯', type: 'formal', createdAt: 1 },
  { id: 'e2', name: '李沐阳', type: 'formal', createdAt: 2 },
  { id: 'e3', name: '王梓涵', type: 'temp', createdAt: 3 },
];

const positions: Position[] = [
  { id: 'pA', name: '收银岗', department: '前厅', group: 'A', hours: 6, color: 'emerald', createdAt: 1 },
  { id: 'pB', name: '打包岗', department: '前厅', group: 'B', hours: 4, color: 'amber', createdAt: 2 },
  { id: 'pC', name: '理货岗', department: '后厨', group: 'A', hours: 5, color: 'emerald', createdAt: 3 },
];

function buildSchedules(): ScheduleStore {
  const week = '2026-12-14';
  let schedules: ScheduleStore = {};
  schedules = setAssignment(schedules, week, 'pA', '2026-12-14', { employeeId: 'e1' });
  schedules = setAssignment(schedules, week, 'pB', '2026-12-14', { employeeId: 'e1' });
  schedules = setAssignment(schedules, week, 'pA', '2026-12-15', { employeeId: 'e1' });
  schedules = updateAssignmentTime(schedules, week, 'pA', '2026-12-15', '6:30-10:30');
  schedules = setAssignment(schedules, week, 'pC', '2026-12-15', { employeeId: 'e1' });
  schedules = setAssignment(schedules, week, 'pB', '2026-12-15', { employeeId: 'e2' });
  schedules = setAssignment(schedules, week, 'pA', '2026-12-16', { employeeId: 'e3' });
  // 下个月，不应计入 12 月
  schedules = setAssignment(schedules, '2027-01-04', 'pA', '2027-01-04', { employeeId: 'e1' });
  return schedules;
}

const leaves: LeaveRecord[] = [
  { id: 'l1', employeeId: 'e2', date: '2026-12-21' },
  { id: 'l2', employeeId: 'e1', date: '2026-12-22' },
  { id: 'l3', employeeId: 'e2', date: '2027-01-05' },
];

describe('工时计算与格式化', () => {
  it('优先按班次时间段计算工时，否则使用岗位默认工时', () => {
    expect(getAssignmentHours({ employeeId: 'e1' }, positions[0])).toBe(6);
    expect(getAssignmentHours({ employeeId: 'e1', time: '6:30-10:30' }, positions[0])).toBe(4);
    expect(getAssignmentHours({ employeeId: 'e1', time: '9:00-14:00' }, positions[0])).toBe(5);
    // 无法解析的时间段回退到默认工时
    expect(getAssignmentHours({ employeeId: 'e1', time: 'bad' }, positions[0])).toBe(6);
  });

  it('工时展示会去掉多余小数', () => {
    expect(formatHours(4)).toBe('4');
    expect(formatHours(4.5)).toBe('4.5');
    expect(formatHours(4.25)).toBe('4.25');
    expect(formatHours(4.333)).toBe('4.33');
    expect(formatHours(0.1 + 0.2)).toBe('0.3');
    expect(roundHours(1.005)).toBe(1.01);
  });
});

describe('月度统计', () => {
  const stats = computeMonthlyStats(employees, positions, buildSchedules(), leaves, 2026, 12);

  it('工作天数按日期去重，上午 / 下午班分别对应 A / B 组', () => {
    const e1 = stats.e1;
    expect(e1.workDays).toBe(2); // 14、15 号，各有两个班次
    expect(e1.morningDays).toBe(2); // 14、15 号均有 A 组岗位
    expect(e1.afternoonDays).toBe(1); // 仅 14 号有 B 组岗位
    expect(e1.totalShifts).toBe(4);
    expect(e1.totalHours).toBe(19); // 6 + 4 + 4 + 5
    expect(e1.leaveDays).toBe(1);
    expect(e1.leaveDates).toEqual(['2026-12-22']);
    expect(e1.byPosition.pA).toEqual({ positionId: 'pA', days: 2, hours: 10 });
    expect(e1.byPosition.pB).toEqual({ positionId: 'pB', days: 1, hours: 4 });
    expect(e1.byPosition.pC).toEqual({ positionId: 'pC', days: 1, hours: 5 });
  });

  it('下个月的排班与请假不计入本月', () => {
    const e2 = stats.e2;
    expect(e2.workDays).toBe(1);
    expect(e2.morningDays).toBe(0);
    expect(e2.afternoonDays).toBe(1);
    expect(e2.totalHours).toBe(4);
    expect(e2.leaveDays).toBe(1);
    expect(e2.leaveDates).toEqual(['2026-12-21']);
    expect(e2.byPosition.pB).toEqual({ positionId: 'pB', days: 1, hours: 4 });
  });

  it('零时工与其他员工一样有完整统计（由界面按范围筛选）', () => {
    expect(stats.e3.workDays).toBe(1);
    expect(stats.e3.morningDays).toBe(1);
    expect(stats.e3.totalHours).toBe(6);
    expect(stats.e3.leaveDays).toBe(0);
  });

  it('按「部门 + 岗位名称」合并 A/B 行并分别统计全部 / 上午 / 下午天数', () => {
    expect(stats.e1.positionGroups['前厅||收银岗']).toEqual({
      days: 2,
      morningDays: 2,
      afternoonDays: 0,
    });
    expect(stats.e1.positionGroups['前厅||打包岗']).toEqual({
      days: 1,
      morningDays: 0,
      afternoonDays: 1,
    });
    expect(stats.e1.positionGroups['后厨||理货岗']).toEqual({
      days: 1,
      morningDays: 1,
      afternoonDays: 0,
    });
    expect(stats.e2.positionGroups['前厅||收银岗']).toBeUndefined();
  });

  it('同一天同一岗位组的上午 + 下午班只计 1 天', () => {
    const dualPositions: Position[] = [
      { id: 'pA', name: '收银岗', department: '前厅', group: 'A', hours: 6, color: 'emerald', createdAt: 1 },
      { id: 'pB', name: '收银岗', department: '前厅', group: 'B', hours: 4, color: 'amber', createdAt: 2 },
    ];
    let schedules: ScheduleStore = {};
    schedules = setAssignment(schedules, '2026-12-14', 'pA', '2026-12-14', { employeeId: 'e1' });
    schedules = setAssignment(schedules, '2026-12-14', 'pB', '2026-12-14', { employeeId: 'e1' });
    const result = computeMonthlyStats(employees, dualPositions, schedules, [], 2026, 12);
    expect(result.e1.positionGroups['前厅||收银岗']).toEqual({
      days: 1,
      morningDays: 1,
      afternoonDays: 1,
    });
  });

  it('汇总所选员工', () => {
    const summary = summarizeStats([stats.e1, stats.e2]);
    expect(summary).toEqual({ totalShifts: 5, totalHours: 23, leaveDays: 2 });
    expect(summarizeStats([])).toEqual({ totalShifts: 0, totalHours: 0, leaveDays: 0 });
  });

  it('没有记录的月份全部为零', () => {
    const empty = computeMonthlyStats(employees, positions, {}, [], 2026, 11);
    expect(empty.e1.workDays).toBe(0);
    expect(empty.e1.leaveDays).toBe(0);
    expect(empty.e1.leaveDates).toEqual([]);
    expect(empty.e1.byPosition).toEqual({});
  });

  it('设置了具体时间段时，按实际时间段计算工时', () => {
    const schedules = setAssignment({}, '2026-12-14', 'pA', '2026-12-14', {
      employeeId: 'e1',
      time: '6:30-10:30',
    });
    const result = computeMonthlyStats(employees, positions, schedules, [], 2026, 12);
    expect(result.e1.totalHours).toBe(4);
    expect(result.e1.byPosition.pA).toEqual({ positionId: 'pA', days: 1, hours: 4 });
  });
});
