import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { SEED_DEPARTMENTS, SEED_POSITIONS } from '../src/data/seed';
import { buildWeekWorkbook, getWeekExportFileName } from '../src/lib/excelExport';
import { fromISODate, getWeekDates } from '../src/lib/date';
import { cellKey } from '../src/lib/schedule';
import type { Employee, LeaveRecord, WeekSchedule } from '../src/types';

// 测试专用的匿名示例数据（与任何真实门店、真实员工无关）
const TEST_WEEK = fromISODate('2026-12-14');
const TEST_DATES = getWeekDates(TEST_WEEK);

const TEST_EMPLOYEES: Employee[] = [
  { id: 'e1', name: '张丽', type: 'formal', createdAt: 1 },
  { id: 'e2', name: '王芳', type: 'formal', createdAt: 2 },
  { id: 'e3', name: '李娜', type: 'formal', createdAt: 3 },
  { id: 'e4', name: '刘洋', type: 'formal', createdAt: 4 },
  { id: 'e5', name: '小陈', type: 'temp', createdAt: 5 },
  { id: 'e6', name: '小周', type: 'temp', createdAt: 6 },
];

const day = (index: number) => TEST_DATES[index];

// 单元格键：`${positionId}|${date}`
const cell = (positionId: string, dayIndex: number) => cellKey(positionId, day(dayIndex));

const TEST_SCHEDULE: WeekSchedule = {
  // 管理组：值班A 第 3 行、值班B 第 4 行
  [cell('pos-zhiban-A', 0)]: { employeeId: 'e5' }, // B3 小陈
  [cell('pos-zhiban-A', 1)]: { employeeId: 'e1' }, // C3 张丽
  [cell('pos-zhiban-B', 0)]: { employeeId: 'e4' }, // B4 刘洋

  // 前厅：打包岗A 第 7 行、服务岗A 第 9 行、配餐岗A 第 10 行、服务岗B 第 13 行
  [cell('pos-dabao-A', 0)]: { employeeId: 'e5' }, // B7 小陈
  [cell('pos-dabao-A', 1)]: { employeeId: 'e5' }, // C7 小陈
  [cell('pos-fuwu-A', 0)]: { employeeId: 'e6', time: '6:30-10:30', early: true }, // B9 小周（提前）
  [cell('pos-fuwu-A', 1)]: { employeeId: 'e2' }, // C9 王芳
  [cell('pos-fuwu-A', 4)]: { employeeId: 'e6', time: '9:00-14:00' }, // F9 小周（未提前）
  [cell('pos-peican-A', 0)]: { employeeId: 'e5', time: '10:30-14:30' }, // B10 小陈
  [cell('pos-peican-A', 1)]: { employeeId: 'e5', time: '11:30-12:30' }, // C10 小陈
  [cell('pos-peican-A', 6)]: { employeeId: 'e5' }, // H10 小陈
  [cell('pos-fuwu-B', 1)]: { employeeId: 'e6', time: '17:00-20:00', early: true }, // C13 小周（提前）
  [cell('pos-fuwu-B', 4)]: { employeeId: 'e2', time: '17:00-20:00' }, // F13 王芳

  // 后厨：蒸菜岗A 第 18 行、蒸菜岗B 第 21 行
  [cell('pos-zhengcai-A', 0)]: { employeeId: 'e3', time: '7:00-13:00', early: true }, // B18 李娜（提前）
  [cell('pos-zhengcai-A', 6)]: { employeeId: 'e3', time: '7:00-14:00', early: true }, // H18 李娜（提前）
  [cell('pos-zhengcai-B', 0)]: { employeeId: 'e4' }, // B21 刘洋
  [cell('pos-zhengcai-B', 4)]: { employeeId: 'e4' }, // F21 刘洋
  [cell('pos-zhengcai-B', 5)]: { employeeId: 'e1' }, // G21 张丽
  [cell('pos-zhengcai-B', 6)]: { employeeId: 'e1' }, // H21 张丽
};

const TEST_LEAVES: LeaveRecord[] = [
  { id: 'l1', employeeId: 'e1', date: day(0) }, // 周一 张丽
  { id: 'l2', employeeId: 'e2', date: day(0) }, // 周一 王芳
  { id: 'l3', employeeId: 'e3', date: day(1) }, // 周二 李娜
  { id: 'l4', employeeId: 'e4', date: day(2) }, // 周三 刘洋
  { id: 'l5', employeeId: 'e5', date: day(3) }, // 周四 小陈
];

async function buildTestWorkbook() {
  return buildWeekWorkbook({
    weekStart: TEST_WEEK,
    employees: TEST_EMPLOYEES,
    positions: SEED_POSITIONS,
    departments: SEED_DEPARTMENTS,
    weekSchedule: TEST_SCHEDULE,
    leaves: TEST_LEAVES,
  });
}

function cellFill(cell: ExcelJS.Cell): string | undefined {
  const fill = cell.fill;
  if (fill && fill.type === 'pattern') return fill.fgColor?.argb;
  return undefined;
}

function cellFontColor(cell: ExcelJS.Cell): string | undefined {
  return cell.font?.color?.argb;
}

describe('导出当周 Excel', () => {
  it('文件名包含本周起止日期', () => {
    expect(getWeekExportFileName(fromISODate('2026-12-14'))).toBe(
      '排班表_2026-12-14_至_2026-12-20.xlsx',
    );
    expect(getWeekExportFileName(fromISODate('2026-12-28'))).toBe(
      '排班表_2026-12-28_至_2027-01-03.xlsx',
    );
  });

  it('按部门重复星期 / 日期表头，并生成斜线合并单元格', async () => {
    const workbook = await buildTestWorkbook();
    const sheet = workbook.getWorksheet('排班表');
    expect(sheet).toBeDefined();
    if (!sheet) return;

    expect(sheet.views[0].showGridLines).toBe(false);
    expect(sheet.pageSetup.orientation).toBe('landscape');
    expect(sheet.pageSetup.fitToPage).toBe(true);
    expect(sheet.pageSetup.fitToWidth).toBe(1);
    expect(sheet.pageSetup.fitToHeight).toBe(1);
    expect(sheet.pageSetup.printArea).toBe('A1:H23');

    // 第一段表头：第 1–2 行
    expect(String(sheet.getCell('A1').value)).toContain('管理组');
    expect(String(sheet.getCell('A1').value)).toContain('日期');
    expect(sheet.getCell('A1').border?.diagonal?.up).toBe(true);
    expect(sheet.getCell('A1').border?.diagonal?.down).toBe(false);
    expect(sheet.getCell('B1').value).toBe('星期一');
    expect(sheet.getCell('H1').value).toBe('星期日');
    expect(sheet.getCell('B2').value).toBe(14);
    expect(sheet.getCell('H2').value).toBe(20);
    expect(sheet.getCell('B1').alignment?.horizontal).toBe('center');
    expect(cellFill(sheet.getCell('B2'))).toBe('FFD9E2F3');

    // 第二段表头紧接在管理组岗位之后（第 5–6 行）
    expect(String(sheet.getCell('A5').value)).toContain('前厅');
    expect(sheet.getCell('B5').value).toBe('星期一');
    expect(sheet.getCell('B6').value).toBe(14);
    // 第三段表头（第 14–15 行）
    expect(String(sheet.getCell('A14').value)).toContain('后厨');
    expect(sheet.getCell('B14').value).toBe('星期一');
    expect(sheet.getCell('B15').value).toBe(14);
  });

  it('岗位名称和员工名字默认黑色，提前到店的名字为白色，请假为红色', async () => {
    const workbook = await buildTestWorkbook();
    const sheet = workbook.getWorksheet('排班表');
    if (!sheet) return;

    // 岗位名称（职位）全部黑色，不论 A 组绿色底还是 B 组黄色底
    expect(sheet.getCell('A3').value).toBe('值班A');
    expect(cellFill(sheet.getCell('A3'))).toBe('FF4FAE67');
    expect(cellFontColor(sheet.getCell('A3'))).toBe('FF1F1F1F');
    expect(sheet.getCell('A4').value).toBe('值班B');
    expect(cellFill(sheet.getCell('A4'))).toBe('FFFFF04D');
    expect(cellFontColor(sheet.getCell('A4'))).toBe('FF1F1F1F');
    expect(cellFontColor(sheet.getCell('A9'))).toBe('FF1F1F1F'); // 服务岗A
    expect(cellFontColor(sheet.getCell('A18'))).toBe('FF1F1F1F'); // 蒸菜岗A

    // 普通员工名字默认黑色（A 组绿底、B 组黄底都一样）
    expect(sheet.getCell('B3').value).toBe('小陈');
    expect(sheet.getCell('C3').value).toBe('张丽');
    expect(cellFill(sheet.getCell('B3'))).toBe('FF4FAE67');
    expect(cellFontColor(sheet.getCell('B3'))).toBe('FF1F1F1F');
    expect(sheet.getCell('B4').value).toBe('刘洋');
    expect(cellFill(sheet.getCell('B4'))).toBe('FFFFF04D');
    expect(cellFontColor(sheet.getCell('B4'))).toBe('FF1F1F1F');
    expect(cellFontColor(sheet.getCell('B7'))).toBe('FF1F1F1F'); // 小陈
    expect(sheet.getCell('B9').value).toBe('小周6:30-10:30');

    // 提前到店（白色）：小周周一 6:30 班、李娜每天 7:00 班；同一行其他人仍是黑色
    expect(cellFontColor(sheet.getCell('B9'))).toBe('FFFFFFFF');
    expect(sheet.getCell('C9').value).toBe('王芳');
    expect(cellFontColor(sheet.getCell('C9'))).toBe('FF1F1F1F');
    expect(sheet.getCell('B18').value).toBe('李娜7:00-13:00');
    expect(cellFontColor(sheet.getCell('B18'))).toBe('FFFFFFFF');
    expect(sheet.getCell('H18').value).toBe('李娜7:00-14:00');
    expect(cellFontColor(sheet.getCell('H18'))).toBe('FFFFFFFF');
    // 小周周五 9:00 的班次没有标记提前，仍为黑色
    expect(sheet.getCell('F9').value).toBe('小周9:00-14:00');
    expect(cellFontColor(sheet.getCell('F9'))).toBe('FF1F1F1F');

    // 前厅：打包岗A 第 7 行，服务岗A 第 9 行，配餐岗A 第 10 行，服务岗B 第 13 行
    expect(sheet.getCell('A7').value).toBe('打包岗A');
    expect(sheet.getCell('B7').value).toBe('小陈');
    expect(sheet.getCell('C7').value).toBe('小陈');
    expect(sheet.getCell('A9').value).toBe('服务岗A');
    expect(sheet.getCell('B9').value).toBe('小周6:30-10:30');
    expect(sheet.getCell('F9').value).toBe('小周9:00-14:00');
    expect(sheet.getCell('B10').value).toBe('小陈10:30-14:30');
    expect(sheet.getCell('C10').value).toBe('小陈11:30-12:30');
    expect(sheet.getCell('H10').value).toBe('小陈');

    // 空班次：保留淡蓝底，不写值
    expect(sheet.getCell('D10').value).toBeNull();
    expect(cellFill(sheet.getCell('D10'))).toBe('FFD9E2F3');
    expect(cellFill(sheet.getCell('E10'))).toBe('FFD9E2F3');
    expect(cellFill(sheet.getCell('B13'))).toBe('FFD9E2F3');
    expect(sheet.getCell('B13').value).toBeNull();
    expect(sheet.getCell('C13').value).toBe('小周17:00-20:00');
    expect(cellFontColor(sheet.getCell('C13'))).toBe('FFFFFFFF');
    expect(sheet.getCell('F13').value).toBe('王芳17:00-20:00');
    expect(cellFontColor(sheet.getCell('F13'))).toBe('FF1F1F1F');

    // 后厨：蒸菜岗B 第 21 行
    expect(sheet.getCell('A21').value).toBe('蒸菜岗B');
    expect(cellFill(sheet.getCell('A21'))).toBe('FFFFF04D');
    expect(sheet.getCell('B21').value).toBe('刘洋');
    expect(sheet.getCell('F21').value).toBe('刘洋'); // 周五
    expect(sheet.getCell('G21').value).toBe('张丽'); // 周六
    expect(sheet.getCell('H21').value).toBe('张丽'); // 周日
  });

  it('底部空一行后以红字输出每天请假员工（姓名R，多人换行）', async () => {
    const workbook = await buildTestWorkbook();
    const sheet = workbook.getWorksheet('排班表');
    if (!sheet) return;

    expect(sheet.getCell('A22').value).toBeNull();
    expect(sheet.getRow(22).height).toBe(12);

    expect(sheet.getCell('A23').value).toBe('请假');
    expect(cellFontColor(sheet.getCell('A23'))).toBe('FFFF0000');
    expect(sheet.getCell('B23').value).toBe('张丽R\n王芳R');
    expect(sheet.getCell('C23').value).toBe('李娜R');
    expect(sheet.getCell('D23').value).toBe('刘洋R');
    expect(sheet.getCell('E23').value).toBe('小陈R');
    expect(sheet.getCell('F23').value).toBeNull();
    expect(cellFontColor(sheet.getCell('B23'))).toBe('FFFF0000');
    expect(sheet.getCell('B23').alignment?.wrapText).toBe(true);
    expect(sheet.getRow(23).height).toBe(40); // 两行请假
  });

  it('写出的 xlsx 可被 ExcelJS 重新读取，合并与样式均保留', async () => {
    const workbook = await buildTestWorkbook();
    const buffer = await workbook.xlsx.writeBuffer();
    expect(buffer.byteLength).toBeGreaterThan(5000);

    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = reloaded.getWorksheet('排班表');
    expect(sheet).toBeDefined();
    if (!sheet) return;

    expect(sheet.getCell('B3').value).toBe('小陈');
    expect(sheet.getCell('B9').value).toBe('小周6:30-10:30');
    expect(sheet.getCell('B23').value).toBe('张丽R\n王芳R');
    expect(cellFill(sheet.getCell('D10'))).toBe('FFD9E2F3');
    expect(cellFill(sheet.getCell('A4'))).toBe('FFFFF04D');
    // 写出再读回后：岗位名称黑色、普通员工黑色、提前到店白色
    expect(cellFontColor(sheet.getCell('A3'))).toBe('FF1F1F1F');
    expect(cellFontColor(sheet.getCell('B3'))).toBe('FF1F1F1F');
    expect(cellFontColor(sheet.getCell('B9'))).toBe('FFFFFFFF');
    const merges = (sheet.model as { merges?: string[] }).merges ?? [];
    expect(merges).toContain('A1:A2');
    expect(merges).toContain('A5:A6');
    expect(merges).toContain('A14:A15');
    expect(sheet.views[0].showGridLines).toBe(false);
  });

  it('没有岗位时会生成一份只有表头和请假行的空白模板', async () => {
    const workbook = await buildWeekWorkbook({
      weekStart: TEST_WEEK,
      employees: TEST_EMPLOYEES,
      positions: [],
      departments: ['前厅'],
      weekSchedule: {},
      leaves: [],
    });
    const sheet = workbook.getWorksheet('排班表');
    if (!sheet) return;
    expect(String(sheet.getCell('A1').value)).toContain('排班表');
    expect(sheet.getCell('B1').value).toBe('星期一');
    expect(sheet.getCell('A4').value).toBe('请假');
    expect(sheet.pageSetup.printArea).toBe('A1:H4');
  });
});
