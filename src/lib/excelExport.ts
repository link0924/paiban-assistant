import ExcelJS from 'exceljs';
import type { Employee, LeaveRecord, Position, WeekSchedule } from '../types';
import { getPositionLabel } from '../data/colors';
import { fromISODate, getWeekDates } from './date';
import { cellKey } from './schedule';

export interface ExportWeekOptions {
  /** 当前显示周的周一 */
  weekStart: Date;
  employees: Employee[];
  positions: Position[];
  departments: string[];
  weekSchedule: WeekSchedule;
  leaves: LeaveRecord[];
}

/** 与参考 Excel 截图一致的固定星期表头 */
const WEEKDAY_HEADERS = ['星期一', '星期二', '星期三', '星期四', '星期五', '星期六', '星期日'];

/** 配色：A 组绿色底、B 组黄色底、空班次淡蓝底；字体默认黑色，提前到店白色，请假红色 */
const EXPORT_COLORS = {
  green: 'FF4FAE67',
  yellow: 'FFFFF04D',
  empty: 'FFD9E2F3',
  white: 'FFFFFFFF',
  headerBlue: 'FFD9E2F3',
  black: 'FF1F1F1F',
  red: 'FFFF0000',
  border: 'FF7C8B82',
} as const;

const FONT_NAME = '微软雅黑';
const COLUMN_WIDTH_LABEL = 14;
const COLUMN_WIDTH_DAY = 19.5;

const FONT_BLACK = { name: FONT_NAME, size: 11, bold: true, color: { argb: EXPORT_COLORS.black } };
const FONT_WHITE = { name: FONT_NAME, size: 11, bold: true, color: { argb: EXPORT_COLORS.white } };
const FONT_RED = { name: FONT_NAME, size: 11, bold: true, color: { argb: EXPORT_COLORS.red } };

const THIN_SIDE = { style: 'thin' as const, color: { argb: EXPORT_COLORS.border } };
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: THIN_SIDE,
  left: THIN_SIDE,
  bottom: THIN_SIDE,
  right: THIN_SIDE,
};

function solidFill(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function styleCell(
  cell: ExcelJS.Cell,
  options: {
    value?: ExcelJS.CellValue;
    fill?: string;
    font?: Partial<ExcelJS.Font>;
    alignment?: Partial<ExcelJS.Alignment>;
    border?: Partial<ExcelJS.Borders>;
  },
): void {
  if (options.value !== undefined) cell.value = options.value;
  if (options.fill) cell.fill = solidFill(options.fill);
  if (options.font) cell.font = options.font;
  if (options.alignment) cell.alignment = options.alignment;
  cell.border = options.border ?? THIN_BORDER;
}

/** 导出文件名：排班表_2026-12-28_至_2027-01-03.xlsx */
export function getWeekExportFileName(weekStart: Date): string {
  const dates = getWeekDates(weekStart);
  return `排班表_${dates[0]}_至_${dates[6]}.xlsx`;
}

interface ExportGroup {
  department: string;
  positions: Position[];
}

function buildGroups(positions: Position[], departments: string[]): ExportGroup[] {
  const order = [...departments];
  for (const position of positions) {
    if (!order.includes(position.department)) order.push(position.department);
  }
  return order
    .map((department) => ({
      department,
      positions: positions.filter((position) => position.department === department),
    }))
    .filter((group) => group.positions.length > 0);
}

/**
 * 生成当周排班工作簿，版式尽量还原参考截图：
 * - 每个部门前重复「星期 / 日期」两行表头，左上角为带斜线的「部门 + 日期」合并格
 * - 岗位 A 组绿色底、B 组黄色底、空班次淡蓝底
 * - 所有岗位名称（职位）与员工名字默认黑色；提前到店的员工名字为白色；请假为红色
 * - 单元格内容为「姓名 +（如有）时间段」
 * - 表格底部空一行后，用红色文字列出每天请假员工，格式为「姓名R」
 */
export async function buildWeekWorkbook({
  weekStart,
  employees,
  positions,
  departments,
  weekSchedule,
  leaves,
}: ExportWeekOptions): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '排班助手';
  workbook.lastModifiedBy = '排班助手';
  workbook.title = '周排班表';
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheet = workbook.addWorksheet('排班表', {
    views: [{ state: 'normal', showGridLines: false, zoomScale: 100 }],
  });

  sheet.getColumn(1).width = COLUMN_WIDTH_LABEL;
  for (let column = 2; column <= 8; column += 1) {
    sheet.getColumn(column).width = COLUMN_WIDTH_DAY;
  }

  const weekDates = getWeekDates(weekStart);
  const dateSet = new Set(weekDates);
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const employeeOrder = new Map(employees.map((employee, index) => [employee.id, index]));

  // 请假名单按日期整理，并按员工列表顺序排序
  const leaveEntriesByDate = new Map<string, { name: string; order: number }[]>();
  for (const leave of leaves) {
    if (!dateSet.has(leave.date)) continue;
    const employee = employeeById.get(leave.employeeId);
    if (!employee) continue;
    const list = leaveEntriesByDate.get(leave.date) ?? [];
    list.push({ name: employee.name, order: employeeOrder.get(employee.id) ?? 0 });
    leaveEntriesByDate.set(leave.date, list);
  }
  const leaveLines = weekDates.map((date) =>
    (leaveEntriesByDate.get(date) ?? [])
      .sort((a, b) => a.order - b.order)
      .map((entry) => `${entry.name}R`),
  );

  const groups = buildGroups(positions, departments);
  const sections: ExportGroup[] =
    groups.length > 0 ? groups : [{ department: '排班表', positions: [] }];

  let rowIndex = 1;

  for (const group of sections) {
    const headerRow = rowIndex;
    const dateRow = rowIndex + 1;
    sheet.getRow(headerRow).height = 23;
    sheet.getRow(dateRow).height = 23;

    // 左上角：斜线合并格，上行靠右是部门名，下行靠左是“日期”
    sheet.mergeCells(headerRow, 1, dateRow, 1);
    const diagonalCell = sheet.getCell(headerRow, 1);
    const departLength = [...group.department].length;
    const indent = '　'.repeat(Math.max(1, 6 - departLength));
    styleCell(diagonalCell, {
      value: `${indent}${group.department}\n日期`,
      fill: EXPORT_COLORS.white,
      font: FONT_BLACK,
      alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, shrinkToFit: true },
      border: {
        ...THIN_BORDER,
        diagonal: { up: true, down: false, style: 'thin', color: { argb: EXPORT_COLORS.border } },
      },
    });
    // 星期表头
    WEEKDAY_HEADERS.forEach((weekday, dayIndex) => {
      styleCell(sheet.getCell(headerRow, 2 + dayIndex), {
        value: weekday,
        fill: EXPORT_COLORS.white,
        font: FONT_BLACK,
        alignment: { horizontal: 'center', vertical: 'middle' },
      });
    });

    // 日期数字表头
    weekDates.forEach((date, dayIndex) => {
      styleCell(sheet.getCell(dateRow, 2 + dayIndex), {
        value: fromISODate(date).getDate(),
        fill: EXPORT_COLORS.headerBlue,
        font: FONT_BLACK,
        alignment: { horizontal: 'center', vertical: 'middle' },
      });
    });

    rowIndex += 2;

    // 岗位行：底色区分 A / B 组，岗位名称字体一律黑色
    for (const position of group.positions) {
      const groupFill = position.group === 'A' ? EXPORT_COLORS.green : EXPORT_COLORS.yellow;
      sheet.getRow(rowIndex).height = 26;

      styleCell(sheet.getCell(rowIndex, 1), {
        value: getPositionLabel(position),
        fill: groupFill,
        font: FONT_BLACK,
        alignment: { horizontal: 'center', vertical: 'middle', shrinkToFit: true },
      });

      weekDates.forEach((date, dayIndex) => {
        const assignment = weekSchedule[cellKey(position.id, date)];
        const employee = assignment ? employeeById.get(assignment.employeeId) : undefined;
        const cell = sheet.getCell(rowIndex, 2 + dayIndex);

        if (assignment && employee) {
          const displayText = `${employee.name}${assignment.time ?? ''}`;
          // 员工名字默认黑色；该班次标记「提前到店」时为白色；请假员工当天不排班，以底部红字显示
          styleCell(cell, {
            value: displayText,
            fill: groupFill,
            font: assignment.early ? FONT_WHITE : FONT_BLACK,
            alignment: { horizontal: 'center', vertical: 'middle', shrinkToFit: true },
          });
        } else {
          // 空班次保留淡蓝底色，与截图一致
          styleCell(cell, {
            fill: EXPORT_COLORS.empty,
            font: FONT_BLACK,
            alignment: { horizontal: 'center', vertical: 'middle' },
          });
        }
      });

      rowIndex += 1;
    }
  }

  // 表格与请假行之间空一行
  sheet.getRow(rowIndex).height = 12;
  rowIndex += 1;

  // 请假行：红色“姓名R”，同一天多人时换行显示
  const leaveRowIndex = rowIndex;
  const maxLeaveLines = Math.max(1, ...leaveLines.map((lines) => lines.length));
  sheet.getRow(leaveRowIndex).height = Math.max(22, maxLeaveLines * 17 + 6);

  styleCell(sheet.getCell(leaveRowIndex, 1), {
    value: '请假',
    font: FONT_RED,
    alignment: { horizontal: 'center', vertical: 'middle' },
    border: {},
  });

  leaveLines.forEach((lines, dayIndex) => {
    const cell = sheet.getCell(leaveRowIndex, 2 + dayIndex);
    styleCell(cell, {
      value: lines.length > 0 ? lines.join('\n') : undefined,
      font: FONT_RED,
      alignment: { horizontal: 'left', vertical: 'middle', wrapText: true, indent: 1 },
      border: {},
    });
  });

  // 打印设置：A4 横向、一页宽、水平居中
  sheet.pageSetup = {
    paperSize: 9 as ExcelJS.PaperSize,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    horizontalCentered: true,
    verticalCentered: false,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    printArea: `A1:H${leaveRowIndex}`,
  };

  return workbook;
}

/** 生成并触发浏览器下载，返回下载文件名 */
export async function downloadWeekExcel(options: ExportWeekOptions): Promise<string> {
  const fileName = getWeekExportFileName(options.weekStart);
  const workbook = await buildWeekWorkbook(options);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  return fileName;
}
