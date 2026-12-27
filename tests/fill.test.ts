import { describe, expect, it } from 'vitest';
import { SEED_POSITIONS } from '../src/data/seed';
import {
  buildFillAssignment,
  getFillRectTargets,
  getFillRowTargets,
  isEmployeeOnLeave,
  splitFillTargetsByLeave,
} from '../src/lib/fill';
import { fromISODate, getWeekDates } from '../src/lib/date';
import type { FillClipboard, LeaveRecord } from '../src/types';

const WEEK_DATES = getWeekDates(fromISODate('2026-12-14')); // 2026-12-14 周一 ~ 12-20 周日

describe('复制填充', () => {
  it('从班次复制时带上时间段和提前到店标记，从员工复制时只带姓名', () => {
    const fromCard: FillClipboard = {
      employeeId: 'e1',
      time: '6:30-10:30',
      early: true,
      from: 'card',
      anchor: { positionId: 'pos-zhiban-A', date: '2026-12-14' },
    };
    expect(buildFillAssignment(fromCard)).toEqual({
      employeeId: 'e1',
      time: '6:30-10:30',
      early: true,
    });

    const fromPool: FillClipboard = {
      employeeId: 'e2',
      from: 'pool',
      anchor: null,
    };
    expect(buildFillAssignment(fromPool)).toEqual({ employeeId: 'e2' });

    const noEarly: FillClipboard = {
      employeeId: 'e3',
      time: '9:00-14:00',
      early: false,
      from: 'card',
      anchor: null,
    };
    expect(buildFillAssignment(noEarly)).toEqual({ employeeId: 'e3', time: '9:00-14:00' });
  });

  it('整行目标覆盖周一至周日', () => {
    const row = getFillRowTargets('pos-zhiban-A', WEEK_DATES);
    expect(row).toHaveLength(7);
    expect(row[0]).toEqual({ positionId: 'pos-zhiban-A', date: '2026-12-14' });
    expect(row[6]).toEqual({ positionId: 'pos-zhiban-A', date: '2026-12-20' });
  });

  it('矩形框选按显示顺序取行列范围，正拖 / 反拖结果一致', () => {
    // 管理组 2 个岗位 + 前厅第 1 个岗位（打包岗A），周一至周三
    const forward = getFillRectTargets(
      SEED_POSITIONS,
      WEEK_DATES,
      { row: 0, col: 0 },
      { row: 2, col: 2 },
    );
    expect(forward).toHaveLength(9);
    expect(forward.map((t) => `${t.positionId}@${t.date}`)).toEqual([
      `pos-zhiban-A@${WEEK_DATES[0]}`,
      `pos-zhiban-A@${WEEK_DATES[1]}`,
      `pos-zhiban-A@${WEEK_DATES[2]}`,
      `pos-zhiban-B@${WEEK_DATES[0]}`,
      `pos-zhiban-B@${WEEK_DATES[1]}`,
      `pos-zhiban-B@${WEEK_DATES[2]}`,
      `pos-dabao-A@${WEEK_DATES[0]}`,
      `pos-dabao-A@${WEEK_DATES[1]}`,
      `pos-dabao-A@${WEEK_DATES[2]}`,
    ]);

    // 从右下往左上反向拖动，结果与正拖一致
    const backward = getFillRectTargets(
      SEED_POSITIONS,
      WEEK_DATES,
      { row: 2, col: 2 },
      { row: 0, col: 0 },
    );
    expect(backward).toEqual(forward);

    // 单格（同一格拖动不足时由调用方按轻点处理，这里验证函数本身）
    expect(getFillRectTargets(SEED_POSITIONS, WEEK_DATES, { row: 1, col: 4 }, { row: 1, col: 4 })).toEqual([
      { positionId: 'pos-zhiban-B', date: WEEK_DATES[4] },
    ]);

    // 超出范围的索引会被忽略，不会产生脏数据
    const beyond = getFillRectTargets(
      SEED_POSITIONS,
      WEEK_DATES,
      { row: SEED_POSITIONS.length - 1, col: 6 },
      { row: SEED_POSITIONS.length + 2, col: 8 },
    );
    expect(beyond).toEqual([{ positionId: SEED_POSITIONS[SEED_POSITIONS.length - 1].id, date: WEEK_DATES[6] }]);
  });

  it('整行填充会跳过模板员工已请假的日期，请假判断只看同员工同一天', () => {
    const leaves: LeaveRecord[] = [
      { id: 'l1', employeeId: 'e1', date: '2026-12-17' }, // 周四
      { id: 'l2', employeeId: 'e2', date: '2026-12-18' }, // 周五（别人的请假）
    ];
    expect(isEmployeeOnLeave(leaves, 'e1', '2026-12-17')).toBe(true);
    expect(isEmployeeOnLeave(leaves, 'e1', '2026-12-18')).toBe(false);

    const targets = getFillRowTargets('pos-zhiban-A', WEEK_DATES);
    const { eligible, skipped } = splitFillTargetsByLeave(targets, leaves, 'e1');
    expect(eligible.map((target) => target.date)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(skipped.map((target) => target.date)).toEqual(['2026-12-17']);

    // 模板员工整周都请假时没有可填格子
    const allLeave = [...targets].map((target, index) => ({
      id: `all-${index}`,
      employeeId: 'e1',
      date: target.date,
    }));
    expect(splitFillTargetsByLeave(targets, allLeave, 'e1').eligible).toHaveLength(0);
  });
});
