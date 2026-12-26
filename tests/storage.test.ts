import { describe, expect, it } from 'vitest';
import { parseStoredData } from '../src/lib/storage';
import { cellKey, getAssignment } from '../src/lib/schedule';

function validData() {
  return {
    version: 1,
    employees: [
      { id: 'e1', name: ' 张三 ', role: ' 收银员 ', type: 'formal', createdAt: 1 },
      { id: 'e2', name: '李四', role: '理货员', type: 'temp', createdAt: 2 },
    ],
    positions: [
      { id: 'p1', name: '收银岗', department: '前厅', group: 'A', hours: 6, color: 'emerald', createdAt: 1 },
      { id: 'p2', name: '打包岗', department: '前厅', group: 'B', hours: 4, color: 'amber', createdAt: 2 },
    ],
    departments: ['前厅'],
    schedules: {
      '2026-12-14': {
        [cellKey('p1', '2026-12-14')]: { employeeId: 'e1', time: '9-14' },
        [cellKey('p2', '2026-12-14')]: { employeeId: 'e2', time: 'bad time' },
        [cellKey('p1', '2026-12-15')]: { employeeId: 'ghost' }, // 不存在的员工
        [cellKey('missing-pos', '2026-12-16')]: { employeeId: 'e1' }, // 不存在的岗位
        [cellKey('p1', '2026-12-21')]: { employeeId: 'e1' }, // 不属于 12-14 这一周的日期
      },
      '2026-12-21': {
        [cellKey('p1', '2026-12-21')]: { employeeId: 'e2' },
      },
    },
    leaves: [
      { id: 'l1', employeeId: 'e2', date: '2026-12-21' },
      { id: 'l2', employeeId: 'e2', date: '2026-12-21' },
      { id: 'l3', employeeId: 'ghost', date: '2026-12-22' },
      { id: 'l4', employeeId: 'e1', date: 'bad-date' },
    ],
  };
}

describe('本地数据解析与清洗', () => {
  it('清洗未知引用、非法日期、无效时间段，并去重请假', () => {
    const parsed = parseStoredData(JSON.stringify(validData()));
    expect(parsed).not.toBeNull();
    if (!parsed) return;

    expect(parsed.employees[0]).toEqual({ id: 'e1', name: '张三', type: 'formal', createdAt: 1 });
    // 旧版本数据里的 role 字段会被丢弃，不再进入员工对象
    expect('role' in parsed.employees[0]).toBe(false);
    expect(parsed.departments).toEqual(['前厅']);

    const week = parsed.schedules['2026-12-14'];
    expect(Object.keys(week)).toHaveLength(2);
    expect(week[cellKey('p1', '2026-12-14')]).toEqual({ employeeId: 'e1', time: '9:00-14:00' });
    // 非法的自定义时间被移除，排班保留并使用默认工时
    expect(week[cellKey('p2', '2026-12-14')]).toEqual({ employeeId: 'e2' });
    expect(getAssignment(parsed.schedules, '2026-12-14', 'p1', '2026-12-14')?.time).toBe('9:00-14:00');
    expect(getAssignment(parsed.schedules, '2026-12-14', 'p1', '2026-12-21')).toBeUndefined();
    expect(getAssignment(parsed.schedules, '2026-12-14', 'missing-pos', '2026-12-16')).toBeUndefined();

    // 请假当天的排班被移除；重复及无效请假被清理
    expect(getAssignment(parsed.schedules, '2026-12-21', 'p1', '2026-12-21')).toBeUndefined();
    expect(parsed.leaves).toEqual([{ id: 'l1', employeeId: 'e2', date: '2026-12-21' }]);
  });

  it('非法 JSON、版本不符或结构缺失时返回 null', () => {
    expect(parseStoredData('{')).toBeNull();
    expect(parseStoredData(JSON.stringify({ version: 2 }))).toBeNull();
    expect(parseStoredData(JSON.stringify({ version: 1, employees: [], positions: [] }))).toBeNull();
    expect(parseStoredData(JSON.stringify({ version: 1, employees: [], positions: [], schedules: [] }))).toBeNull();
  });

  it('旧版独立 earlyArrivals 记录迁移为班次的 early 标记，并清理请假当天与无排班记录', () => {
    const parsed = parseStoredData(
      JSON.stringify({
        version: 1,
        employees: [
          { id: 'e1', name: '张三', type: 'formal', createdAt: 1 },
          { id: 'e2', name: '李四', type: 'temp', createdAt: 2 },
        ],
        positions: [
          { id: 'p1', name: '收银岗', department: '前厅', group: 'A', hours: 6, color: 'emerald', createdAt: 1 },
        ],
        departments: ['前厅'],
        schedules: {
          '2026-12-14': {
            [cellKey('p1', '2026-12-14')]: { employeeId: 'e1' }, // 旧数据：通过 earlyArrivals 标提前
            [cellKey('p1', '2026-12-15')]: { employeeId: 'e2' }, // 当天请假，排班被清理
            [cellKey('p1', '2026-12-16')]: { employeeId: 'e1', early: true }, // 新数据：直接带 early
            [cellKey('p1', '2026-12-17')]: { employeeId: 'e1' },
          },
        },
        leaves: [{ id: 'l1', employeeId: 'e2', date: '2026-12-15' }],
        earlyArrivals: [
          { id: 'ea1', employeeId: 'e1', date: '2026-12-14' }, // 迁移到对应班次
          { id: 'ea2', employeeId: 'e1', date: '2026-12-15' }, // 当天无 e1 排班
          { id: 'ea3', employeeId: 'e2', date: '2026-12-15' }, // 当天请假
          { id: 'ea4', employeeId: 'e1', date: '2026-12-14' }, // 重复
          { id: 'ea5', employeeId: 'ghost', date: '2026-12-14' }, // 员工不存在
          { id: 'ea6', employeeId: 'e1', date: 'bad-date' }, // 日期非法
        ],
      }),
    );
    expect(parsed).not.toBeNull();
    if (!parsed) return;

    expect('earlyArrivals' in parsed).toBe(false);
    const week = parsed.schedules['2026-12-14'];
    expect(week[cellKey('p1', '2026-12-14')]).toEqual({ employeeId: 'e1', early: true });
    expect(week[cellKey('p1', '2026-12-16')]).toEqual({ employeeId: 'e1', early: true });
    expect(week[cellKey('p1', '2026-12-17')]).toEqual({ employeeId: 'e1' });
    expect(week[cellKey('p1', '2026-12-15')]).toBeUndefined();
  });

  it('允许合法的空工作区，并补齐部门列表', () => {
    const parsed = parseStoredData(
      JSON.stringify({
        version: 1,
        employees: [],
        positions: [{ id: 'p1', name: '值班', department: '新部门', group: 'A', hours: 8, color: 'emerald', createdAt: 1 }],
        schedules: {},
      }),
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.employees).toEqual([]);
    expect(parsed?.departments).toEqual(['新部门']);
    expect(parsed?.leaves).toEqual([]);
  });
});
