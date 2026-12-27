import { Fragment, useEffect, useRef, type DragEvent } from 'react';
import {
  CalendarRange,
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Eraser,
  FileSpreadsheet,
  Hand,
  Layers,
  LoaderCircle,
  Plus,
  RefreshCw,
  Rows3,
  Star,
  X,
} from 'lucide-react';
import type {
  DragPayload,
  Employee,
  FillClipboard,
  LeaveRecord,
  Position,
  WeekSchedule,
} from '../types';
import { ROW_COLORS, getPositionLabel, rowThemeStyle } from '../data/colors';
import { getFillRectTargets, isEmployeeOnLeave, type FillTarget } from '../lib/fill';
import { useFillSelection } from '../hooks/useFillSelection';
import {
  formatMonthDayCN,
  formatWeekRange,
  fromISODate,
  getISOWeekInfo,
  getWeekDates,
  toISODate,
  weekdayOfISO,
} from '../lib/date';

interface ScheduleBoardProps {
  weekStart: Date;
  todayISO: string;
  isCurrentWeek: boolean;
  employees: Employee[];
  positions: Position[];
  departments: string[];
  weekSchedule: WeekSchedule;
  leaves: LeaveRecord[];
  /** 来自右侧统计表悬停的员工 id；用于高亮该员工本周班次（左侧名单不触发） */
  spotlightEmployeeId: string | null;
  dragPayload: DragPayload | null;
  dropTarget: string | null;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onThisWeek: () => void;
  onClearWeek: () => void;
  onExportExcel: () => void;
  exportingExcel: boolean;
  canCopyPreviousWeek: boolean;
  onCopyPreviousWeek: () => void;
  /** 复制填充模式：点班次选模板，再点格子粘贴或一键填满整行 / 整列 */
  fillMode: boolean;
  fillClipboard: FillClipboard | null;
  onEnterFillMode: () => void;
  onExitFillMode: () => void;
  onFillCell: (positionId: string, date: string) => void;
  onFillRow: () => void;
  /** 拖动框选矩形松手：strong=false 只填空格；strong=true 为强替换（覆盖已有班次） */
  onFillRange: (targets: FillTarget[], strong: boolean, anchor: FillTarget | null) => void;
  onClearFillTemplate: () => void;
  onAddPosition: (department?: string) => void;
  onEditPosition: (positionId: string) => void;
  onDragOverCell: (event: DragEvent<HTMLDivElement>, positionId: string, date: string) => void;
  onDragLeaveCell: (event: DragEvent<HTMLDivElement>, positionId: string, date: string) => void;
  onDropCell: (event: DragEvent<HTMLDivElement>, positionId: string, date: string) => void;
  onDragOverLeave: (event: DragEvent<HTMLDivElement>, date: string) => void;
  onDragLeaveLeave: (event: DragEvent<HTMLDivElement>, date: string) => void;
  onDropLeave: (event: DragEvent<HTMLDivElement>, date: string) => void;
  onDragStartCell: (
    event: DragEvent<HTMLDivElement>,
    employeeId: string,
    positionId: string,
    date: string,
  ) => void;
  onDragEnd: () => void;
  onRemoveAssignment: (positionId: string, date: string) => void;
  /** 点击班次左上角星标，切换是否提前到店 */
  onToggleEarly: (positionId: string, date: string) => void;
  onEditAssignment: (weekKey: string, positionId: string, date: string) => void;
  onManageLeave: (date: string) => void;
  onRemoveLeave: (leaveId: string) => void;
}

interface DepartmentGroup {
  department: string;
  positions: Position[];
}

function buildGroups(positions: Position[], departments: string[]): DepartmentGroup[] {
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

function dropLabelFor(payload: DragPayload | null, occupied: boolean): string {
  if (!payload) return '';
  if (payload.kind === 'pool') return occupied ? '替换' : '安排';
  return occupied ? '交换' : '移动';
}

/**
 * 中央周排班表：
 * 顶部为周导航，表头为周一至周日，下面依次是请假登记行与各部门岗位行。
 * 支持从左侧拖入、在格子之间拖动移动/交换、点击班次设置时间段、拖到请假行登记请假；
 * 鼠标悬停班次时左上角出现星标，可切换「提前到店」（名字变白）；
 * 悬停右侧统计表员工行时，高亮该员工本周的班次并淡化其他班次。
 */
export function ScheduleBoard({
  weekStart,
  todayISO,
  isCurrentWeek,
  employees,
  positions,
  departments,
  weekSchedule,
  leaves,
  spotlightEmployeeId,
  dragPayload,
  dropTarget,
  onPrevWeek,
  onNextWeek,
  onThisWeek,
  onClearWeek,
  onExportExcel,
  exportingExcel,
  canCopyPreviousWeek,
  onCopyPreviousWeek,
  fillMode,
  fillClipboard,
  onEnterFillMode,
  onExitFillMode,
  onFillCell,
  onFillRow,
  onFillRange,
  onClearFillTemplate,
  onAddPosition,
  onEditPosition,
  onDragOverCell,
  onDragLeaveCell,
  onDropCell,
  onDragOverLeave,
  onDragLeaveLeave,
  onDropLeave,
  onDragStartCell,
  onDragEnd,
  onRemoveAssignment,
  onToggleEarly,
  onEditAssignment,
  onManageLeave,
  onRemoveLeave,
}: ScheduleBoardProps) {
  const weekKey = toISODate(weekStart);
  const days = getWeekDates(weekStart);
  const daySet = new Set(days);
  const isoWeek = getISOWeekInfo(weekStart);
  const groups = buildGroups(positions, departments);
  // 排班表里岗位的实际显示顺序（按部门分组后的顺序），用于矩形框选的行号
  const orderedPositions = groups.flatMap((group) => group.positions);
  const rowIndexById = new Map(orderedPositions.map((position, index) => [position.id, index]));
  const colIndexByDate = new Map(days.map((date, index) => [date, index]));
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const employeeOrder = new Map(employees.map((employee, index) => [employee.id, index]));

  // 复制填充：当前模板员工与“整行”定位
  const fillEmployee = fillClipboard ? employeeById.get(fillClipboard.employeeId) : undefined;
  const fillAnchor = fillMode && fillClipboard ? fillClipboard.anchor : null;
  const fillAnchorPosition = fillAnchor
    ? positions.find((position) => position.id === fillAnchor.positionId)
    : undefined;
  const fillAnchorDateLabel = fillAnchor
    ? `${weekdayOfISO(fillAnchor.date)} ${formatMonthDayCN(fillAnchor.date)}`
    : '';

  const leavesByDate = new Map<string, { leave: LeaveRecord; employee: Employee }[]>();
  for (const leave of leaves) {
    if (!daySet.has(leave.date)) continue;
    const employee = employeeById.get(leave.employeeId);
    if (!employee) continue;
    const list = leavesByDate.get(leave.date) ?? [];
    list.push({ leave, employee });
    leavesByDate.set(leave.date, list);
  }
  for (const list of leavesByDate.values()) {
    list.sort(
      (a, b) => (employeeOrder.get(a.employee.id) ?? 0) - (employeeOrder.get(b.employee.id) ?? 0),
    );
  }

  // 只有右侧统计表悬停会传入 spotlightEmployeeId；左侧名单不再触发联动高亮
  const spotlightActive =
    Boolean(spotlightEmployeeId) &&
    Object.values(weekSchedule).some((assignment) => assignment.employeeId === spotlightEmployeeId);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 右侧悬停定位时，如果该员工的班次都不在当前可视区域，则把第一处班次平滑滚入视野
  useEffect(() => {
    if (!spotlightEmployeeId) return;
    const container = scrollRef.current;
    if (!container) return;
    const cards = Array.from(
      container.querySelectorAll<HTMLElement>('.assign-card.is-spotlight-match'),
    );
    if (cards.length === 0) return;
    const viewport = container.getBoundingClientRect();
    const headHeight = container.querySelector<HTMLElement>('.schedule-head')?.offsetHeight ?? 0;
    const visibleTop = viewport.top + headHeight + 4;
    const visibleBottom = viewport.bottom - 4;
    const anyVisible = cards.some((card) => {
      const rect = card.getBoundingClientRect();
      return rect.bottom > visibleTop && rect.top < visibleBottom;
    });
    if (anyVisible) return;
    const firstRect = cards[0].getBoundingClientRect();
    const targetTop = container.scrollTop + (firstRect.top - viewport.top) - headHeight - 14;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  }, [spotlightEmployeeId]);

  const assignmentCount = Object.keys(weekSchedule).length;
  const leaveCount = days.reduce((sum, date) => sum + (leavesByDate.get(date)?.length ?? 0), 0);

  // 矩形框选应用后短时间内忽略浏览器补发的 click，避免把松手误当成单格粘贴
  const suppressFillClickRef = useRef(0);
  const fillSelection = useFillSelection({
    enabled: fillMode && Boolean(fillClipboard),
    scrollRef,
    resolveCell: (element) => {
      const cell = element?.closest<HTMLElement>('[data-drop-cell-position]');
      if (!cell) return null;
      const row = rowIndexById.get(cell.dataset.dropCellPosition ?? '');
      const col = colIndexByDate.get(cell.dataset.dropCellDate ?? '');
      return row === undefined || col === undefined ? null : { row, col };
    },
    onApply: (range, strong) => {
      const targets = getFillRectTargets(
        orderedPositions,
        days,
        { row: range.top, col: range.left },
        { row: range.bottom, col: range.right },
      );
      suppressFillClickRef.current = performance.now() + 450;
      onFillRange(targets, strong, targets[0] ?? null);
    },
  });

  const selectionBounds = fillSelection
    ? {
        top: Math.min(fillSelection.startRow, fillSelection.endRow),
        bottom: Math.max(fillSelection.startRow, fillSelection.endRow),
        left: Math.min(fillSelection.startCol, fillSelection.endCol),
        right: Math.max(fillSelection.startCol, fillSelection.endCol),
      }
    : null;
  const selectionStrong = Boolean(fillSelection?.strong);
  let selectionInfo: {
    total: number;
    empty: number;
    filled: number;
    leave: number;
    rows: number;
    cols: number;
  } | null = null;
  if (fillSelection && fillClipboard && selectionBounds) {
    let total = 0;
    let empty = 0;
    let filled = 0;
    let leave = 0;
    for (let row = selectionBounds.top; row <= selectionBounds.bottom; row += 1) {
      const position = orderedPositions[row];
      if (!position) continue;
      for (let col = selectionBounds.left; col <= selectionBounds.right; col += 1) {
        const date = days[col];
        if (!date) continue;
        total += 1;
        if (isEmployeeOnLeave(leaves, fillClipboard.employeeId, date)) {
          leave += 1;
          continue;
        }
        if (weekSchedule[`${position.id}|${date}`]) filled += 1;
        else empty += 1;
      }
    }
    selectionInfo = {
      total,
      empty,
      filled,
      leave,
      rows: selectionBounds.bottom - selectionBounds.top + 1,
      cols: selectionBounds.right - selectionBounds.left + 1,
    };
  }

  const isDragging = dragPayload !== null;

  return (
    <section className="panel schedule-panel" aria-label="本周排班表">
      <header className="board-head">
        <div className="board-title">
          <div className="head-icon head-icon--board" aria-hidden="true">
            <CalendarRange size={19} />
          </div>
          <div className="board-heading">
            <div className="board-kicker">
              {isoWeek.year}年 · 第{isoWeek.week}周
              {isCurrentWeek && <span className="current-pill">本周</span>}
            </div>
            <h2>{formatWeekRange(weekStart)}</h2>
          </div>
        </div>
        <div className="board-actions">
          <div className="week-nav" role="group" aria-label="切换周">
            <button type="button" className="nav-arrow" onClick={onPrevWeek} aria-label="上一周" title="上一周">
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              className="nav-this-week"
              onClick={onThisWeek}
              disabled={isCurrentWeek}
              title="回到本周"
            >
              本周
            </button>
            <button type="button" className="nav-arrow" onClick={onNextWeek} aria-label="下一周" title="下一周">
              <ChevronRight size={17} />
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-export"
            onClick={onExportExcel}
            disabled={exportingExcel}
            title="把当前这一周导出为 Excel 表格（.xlsx）"
          >
            {exportingExcel ? (
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet size={15} aria-hidden="true" />
            )}
            {exportingExcel ? '导出中…' : '导出 Excel'}
          </button>
          <button
            type="button"
            className="btn btn-soft btn-clear"
            onClick={onClearWeek}
            disabled={assignmentCount === 0}
            title={assignmentCount === 0 ? '本周还没有排班' : '清空本周全部排班（保留请假登记）'}
          >
            <Eraser size={14} />
            清空排班
          </button>
        </div>
      </header>

      {fillMode ? (
        <div
          className={`board-info board-info--fill ${selectionStrong ? 'is-strong' : ''}`}
          role="region"
          aria-label="复制填充"
        >
          <span className="hint-icon fill-icon" aria-hidden="true">
            <ClipboardPaste size={16} />
          </span>
          {fillClipboard && fillEmployee ? (
            <>
              <div className="hint-copy fill-copy">
                {fillSelection && selectionInfo ? (
                  <>
                    <strong className={selectionStrong ? 'fill-strong-title' : undefined}>
                      {selectionStrong
                        ? `强替换模式：用 ${fillEmployee.name} 覆盖 ${selectionInfo.filled} 个已有班次`
                        : `框选 ${selectionInfo.rows}×${selectionInfo.cols} = ${selectionInfo.total} 格：将用 ${fillEmployee.name} 填充 ${selectionInfo.empty} 个空格`}
                    </strong>
                    <span>
                      空格 {selectionInfo.empty} 个、已有 {selectionInfo.filled} 个
                      {selectionInfo.leave > 0 ? `、请假跳过 ${selectionInfo.leave} 个` : ''}；
                      {selectionStrong
                        ? '松开后全部写入模板（继续拖动会改变范围并退出强替换）'
                        : `松开只填 ${selectionInfo.empty} 个空格；停住不动约 0.75 秒进入「强替换」可覆盖已有`}
                    </span>
                  </>
                ) : (
                  <>
                    <strong>
                      模板：{fillEmployee.name}
                      {fillClipboard.time ? ` · ${fillClipboard.time}` : ''}
                      {fillClipboard.early ? ' · 提前到店' : ''}
                    </strong>
                    <span>
                      {fillAnchor
                        ? `点按粘贴，或拖动框选（松手只填空格，停住约 0.75 秒变「强替换」）；整行按当前定位「${
                            fillAnchorPosition ? getPositionLabel(fillAnchorPosition) : '岗位'
                          } · ${fillAnchorDateLabel}」填充`
                        : '点按粘贴，或拖动框选（松手只填空格，停住约 0.75 秒变「强替换」覆盖已有）；粘贴一次后可按定位填满整行'}
                    </span>
                  </>
                )}
              </div>
              <div className="fill-actions">
                <button
                  type="button"
                  className="btn-fill-act"
                  onClick={onFillRow}
                  disabled={!fillAnchor}
                  title="把模板粘贴到当前定位所在的整行（周一至周日，跳过模板员工请假的日期）"
                >
                  <Rows3 size={14} aria-hidden="true" />
                  填满整行
                </button>
                <button
                  type="button"
                  className="btn-fill-act btn-fill-ghost"
                  onClick={onClearFillTemplate}
                  title="清空当前模板，重新选择"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  换模板
                </button>
                <button type="button" className="btn-fill-done" onClick={onExitFillMode}>
                  完成
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="hint-copy fill-copy">
                <strong>复制填充：先选一个模板</strong>
                <span>
                  点一个已排班的班次（连时间段、提前到店一起复制），或点左侧员工（只复制姓名）
                </span>
              </div>
              <div className="fill-actions">
                <button
                  type="button"
                  className="btn-fill-done btn-fill-cancel"
                  onClick={onExitFillMode}
                >
                  取消
                </button>
              </div>
            </>
          )}
        </div>
      ) : assignmentCount === 0 ? (
        <div className="board-info board-info--hint">
          <span className="hint-icon" aria-hidden="true">
            <Hand size={16} />
          </span>
          <div className="hint-copy">
            <strong>从左侧拖入员工开始排班</strong>
            <span>
              拖到「请假」行登记请假 · 点班次左上角 ☆ 设提前到店 · 点击班次设置时间段
              <em className="hint-touch">
                {' '}
                · 平板横向一拖即可拖动，上下滑动可滚动；点左侧员工或「复制填充」可快速填表
              </em>
            </span>
          </div>
          <div className="hint-actions">
            {canCopyPreviousWeek && (
              <button
                type="button"
                className="btn-copy"
                onClick={onCopyPreviousWeek}
                title="把上一周的排班复制到这一周（跳过与本周请假冲突的班次）"
              >
                <Copy size={14} />
                沿用上周
              </button>
            )}
            <button
              type="button"
              className="btn-fill-toggle"
              onClick={onEnterFillMode}
              title="复制一个班次或员工当模板：点按粘贴、拖动框选矩形，停住不动变强替换；还可一键填满整行"
            >
              <ClipboardPaste size={14} aria-hidden="true" />
              复制填充
            </button>
          </div>
        </div>
      ) : (
        <div className="board-info board-info--summary">
          <span className="sum-item">
            <Layers size={14} aria-hidden="true" />
            已排 <strong>{assignmentCount}</strong> 个班次
          </span>
          {leaveCount > 0 && (
            <>
              <span className="sum-dot" aria-hidden="true" />
              <span className="sum-item sum-item--leave">
                <CalendarX2 size={14} aria-hidden="true" />
                请假 <strong>{leaveCount}</strong> 人次
              </span>
            </>
          )}
          <button
            type="button"
            className="btn-fill-toggle"
            onClick={onEnterFillMode}
            title="复制一个班次或员工当模板：点按粘贴、拖动框选矩形，停住不动变强替换；还可一键填满整行"
          >
            <ClipboardPaste size={14} aria-hidden="true" />
            复制填充
          </button>
        </div>
      )}

      <div
        ref={scrollRef}
        className={`schedule-scroll ${isDragging ? 'is-dragging' : ''} ${
          spotlightActive ? 'is-spotlighting' : ''
        } ${fillMode ? 'is-fill-mode' : ''} ${
          fillMode && fillClipboard ? 'has-fill-template' : ''
        } ${fillSelection ? 'is-fill-selecting' : ''} ${selectionStrong ? 'is-fill-strong' : ''}`}
      >
        <div className="schedule-inner">
          {/* 表头：岗位 + 周一至周日 */}
          <div className="schedule-head">
            <div className="corner-cell">
              <span>岗位</span>
            </div>
            {days.map((date, index) => {
              const dateObj = fromISODate(date);
              const isToday = date === todayISO;
              const isWeekend = index >= 5;
              return (
                <div
                  key={date}
                  className={`day-head ${isToday ? 'is-today' : ''} ${isWeekend ? 'is-weekend' : ''}`}
                >
                  <span className="day-name">
                    {weekdayOfISO(date)}
                    {isToday && <em className="today-tag">今天</em>}
                  </span>
                  <span className="day-date">
                    {dateObj.getMonth() + 1}月{dateObj.getDate()}日
                  </span>
                </div>
              );
            })}
          </div>

          {/* 请假登记行 */}
          <div className="schedule-row leave-row">
            <div className="leave-label">
              <span className="leave-label-title">
                <CalendarX2 size={15} aria-hidden="true" />
                请假
              </span>
              <small>拖入员工登记</small>
            </div>
            {days.map((date) => {
              const dayLeaves = leavesByDate.get(date) ?? [];
              const isTarget = dropTarget === `leave|${date}` && dragPayload?.kind === 'pool';
              return (
                <div
                  key={date}
                  className={`leave-cell ${dayLeaves.length > 0 ? 'has-leaves' : ''} ${
                    isTarget ? 'is-drop-target' : ''
                  }`}
                  data-drop-leave={date}
                  onDragOver={(event) => onDragOverLeave(event, date)}
                  onDragLeave={(event) => onDragLeaveLeave(event, date)}
                  onDrop={(event) => onDropLeave(event, date)}
                >
                  {dayLeaves.map(({ leave, employee }) => (
                    <span
                      key={leave.id}
                      className="leave-chip"
                      title={`${employee.name} 在${formatMonthDayCN(leave.date)}请假（R）`}
                    >
                      <span className="leave-chip-name">{employee.name}</span>
                      <span className="leave-r" aria-hidden="true">
                        R
                      </span>
                      <button
                        type="button"
                        className="leave-chip-remove"
                        onClick={() => onRemoveLeave(leave.id)}
                        aria-label={`取消 ${employee.name} 在${formatMonthDayCN(leave.date)}的请假`}
                        title="取消请假"
                      >
                        <X size={10} strokeWidth={2.8} />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    className="leave-add"
                    onClick={() => onManageLeave(date)}
                    aria-label={`登记${weekdayOfISO(date)} ${formatMonthDayCN(date)} 的请假`}
                    title="登记 / 管理当天请假"
                  >
                    <Plus size={13} strokeWidth={2.4} />
                  </button>
                  {isTarget && <div className="cell-drop-overlay leave-drop-overlay">登记请假</div>}
                </div>
              );
            })}
          </div>

          {groups.length === 0 && (
            <div className="positions-empty">
              <span>还没有岗位，先添加一个岗位再开始排班。</span>
              <button type="button" className="btn btn-soft" onClick={() => onAddPosition()}>
                <Plus size={14} />
                添加岗位
              </button>
            </div>
          )}

          {/* 按部门分组的岗位行 */}
          {groups.map((group) => (
            <Fragment key={group.department}>
              <div className="dept-band">
                <span className="dept-name">
                  <span className="dept-mark" aria-hidden="true" />
                  {group.department}
                </span>
                <span className="dept-count">{group.positions.length} 个岗位</span>
                <button
                  type="button"
                  className="dept-add"
                  onClick={() => onAddPosition(group.department)}
                  title={`在「${group.department}」添加岗位`}
                >
                  <Plus size={12} />
                  添加岗位
                </button>
              </div>

              {group.positions.map((position) => {
                const theme = ROW_COLORS[position.color];
                const rowIdx = rowIndexById.get(position.id) ?? -1;
                return (
                  <div
                    key={position.id}
                    className="schedule-row position-row"
                    style={rowThemeStyle(position.color)}
                    data-position-id={position.id}
                  >
                    <button
                      type="button"
                      className="row-label"
                      onClick={() => onEditPosition(position.id)}
                      title={`编辑岗位：${getPositionLabel(position)}（${theme.label}）`}
                    >
                      <span className="row-label-main">
                        <span className="row-name">{position.name}</span>
                        <span className="group-letter" aria-label={`${position.group} 组`}>
                          {position.group}
                        </span>
                      </span>
                    </button>

                    {days.map((date) => {
                      const key = `${position.id}|${date}`;
                      const assignment = weekSchedule[key];
                      const employee = assignment ? employeeById.get(assignment.employeeId) : undefined;
                      const isSource =
                        dragPayload?.kind === 'cell' &&
                        dragPayload.fromPositionId === position.id &&
                        dragPayload.fromDate === date;
                      const isTarget = dropTarget === `cell|${key}` && !isSource;
                      const isToday = date === todayISO;
                      const isWeekend = days.indexOf(date) >= 5;
                      const overlayLabel = dropLabelFor(dragPayload, Boolean(employee));
                      const isSpotlightMatch = Boolean(
                        employee && spotlightEmployeeId && employee.id === spotlightEmployeeId,
                      );
                      const isEarly = Boolean(assignment?.early);
                      const isFillAnchor = Boolean(
                        fillAnchor &&
                          fillAnchor.positionId === position.id &&
                          fillAnchor.date === date,
                      );
                      const colIdx = colIndexByDate.get(date) ?? -1;
                      const isFillSelected = Boolean(
                        selectionBounds &&
                          rowIdx >= selectionBounds.top &&
                          rowIdx <= selectionBounds.bottom &&
                          colIdx >= selectionBounds.left &&
                          colIdx <= selectionBounds.right,
                      );
                      const fillOverlayLabel = isFillSelected
                        ? selectionStrong
                          ? employee
                            ? '替换'
                            : '填充'
                          : employee
                            ? '保留'
                            : '填充'
                        : '';

                      return (
                        <div
                          key={date}
                          className={[
                            'schedule-cell',
                            employee ? 'is-filled' : 'is-empty',
                            isToday ? 'is-today' : '',
                            isWeekend ? 'is-weekend' : '',
                            isTarget ? 'is-drop-target' : '',
                            isSpotlightMatch ? 'has-spotlight-match' : '',
                            isFillAnchor ? 'is-fill-anchor' : '',
                            isFillSelected ? 'is-fill-selected' : '',
                            isFillSelected && selectionStrong ? 'is-strong-selected' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          data-drop-cell-position={position.id}
                          data-drop-cell-date={date}
                          onClick={() => {
                            if (!fillMode) return;
                            // 框选松手后浏览器可能补发一次 click，忽略掉
                            if (performance.now() < suppressFillClickRef.current) return;
                            onFillCell(position.id, date);
                          }}
                          onDragOver={(event) => onDragOverCell(event, position.id, date)}
                          onDragLeave={(event) => onDragLeaveCell(event, position.id, date)}
                          onDrop={(event) => onDropCell(event, position.id, date)}
                        >
                          {employee && assignment ? (
                            <div
                              className={`cell-wrap ${isSpotlightMatch ? 'is-spotlight-match' : ''}`}
                            >
                              <div
                                className={`assign-card ${assignment.time ? 'has-time' : ''} ${
                                  isSource ? 'is-dragging' : ''
                                } ${isSpotlightMatch ? 'is-spotlight-match' : ''} ${
                                  isEarly ? 'is-early' : ''
                                }`}
                                draggable={!fillMode}
                                data-touch-drag={fillMode ? undefined : 'cell'}
                                data-touch-mode="axis"
                                data-employee-id={employee.id}
                                data-position-id={position.id}
                                data-date={date}
                                onDragStart={(event) =>
                                  onDragStartCell(event, employee.id, position.id, date)
                                }
                                onDragEnd={onDragEnd}
                                onClick={() => {
                                  if (fillMode) return; // 复制填充模式下由格子统一处理「选模板 / 粘贴」
                                  onEditAssignment(weekKey, position.id, date);
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    if (fillMode) onFillCell(position.id, date);
                                    else onEditAssignment(weekKey, position.id, date);
                                  }
                                }}
                                role="button"
                                tabIndex={0}
                                title={
                                  fillMode
                                    ? `点击${fillClipboard ? '粘贴到这里' : '选为填充模板'}`
                                    : `${employee.name}${
                                        assignment.time ? `（${assignment.time}）` : ''
                                      }${
                                        isEarly ? ' · 提前到店' : ''
                                      } · 拖动可移动/交换，点击可设置时间段（平板横向一拖即可）`
                                }
                                aria-label={`${getPositionLabel(position)}，${weekdayOfISO(
                                  date,
                                )} ${formatMonthDayCN(date)}，${employee.name}${
                                  assignment.time ? `，时间段 ${assignment.time}` : ''
                                }${isEarly ? '，提前到店' : ''}。拖动可移动或交换，点击可设置时间段`}
                              >
                                <span className="assign-text">
                                  <span className="assign-name">{employee.name}</span>
                                  {assignment.time && (
                                    <span className="assign-time">{assignment.time}</span>
                                  )}
                                </span>
                              </div>
                              <button
                                type="button"
                                className={`early-toggle ${isEarly ? 'is-active' : ''}`}
                                onClick={(event) => {
                                  if (fillMode) return;
                                  event.stopPropagation();
                                  onToggleEarly(position.id, date);
                                }}
                                aria-pressed={isEarly}
                                aria-label={
                                  isEarly
                                    ? `取消 ${employee.name} 在 ${getPositionLabel(
                                        position,
                                      )} ${weekdayOfISO(date)} 的提前到店`
                                    : `将 ${employee.name} 在 ${getPositionLabel(
                                        position,
                                      )} ${weekdayOfISO(date)} 标记为提前到店`
                                }
                                title={
                                  isEarly
                                    ? '取消提前到店（名字恢复黑色）'
                                    : '标记提前到店（名字变为白色）'
                                }
                              >
                                <Star
                                  size={11}
                                  strokeWidth={2.2}
                                  fill={isEarly ? 'currentColor' : 'none'}
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                className="assign-remove"
                                onClick={(event) => {
                                  if (fillMode) return;
                                  event.stopPropagation();
                                  onRemoveAssignment(position.id, date);
                                }}
                                aria-label={`移除 ${employee.name} 在 ${getPositionLabel(
                                  position,
                                )} ${weekdayOfISO(date)} 的排班`}
                                title="移除排班"
                              >
                                <X size={11} strokeWidth={2.7} />
                              </button>
                            </div>
                          ) : fillMode ? (
                            fillClipboard ? (
                              <span className="cell-empty" aria-hidden="true">
                                <ClipboardPaste size={12} strokeWidth={2.2} />
                                粘贴
                              </span>
                            ) : null
                          ) : (
                            <span className="cell-empty" aria-hidden="true">
                              <Plus size={13} strokeWidth={2.3} />
                              拖入
                            </span>
                          )}

                          {isFillSelected && (
                            <div
                              className={`fill-cell-overlay ${selectionStrong ? 'is-strong' : ''} ${
                                employee ? 'is-filled-cell' : 'is-empty-cell'
                              }`}
                              aria-hidden="true"
                            >
                              {fillOverlayLabel}
                            </div>
                          )}

                          {isTarget && <div className="cell-drop-overlay">{overlayLabel}</div>}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>

      {fillSelection && selectionInfo && (
        <div
          className={`fill-select-badge ${selectionStrong ? 'is-strong' : ''}`}
          style={{ left: fillSelection.pointerX, top: fillSelection.pointerY }}
          aria-hidden="true"
        >
          {selectionStrong
            ? `强替换 · ${selectionInfo.total} 格全部覆盖`
            : `填充空格 · ${selectionInfo.empty}/${selectionInfo.total} 格`}
        </div>
      )}
    </section>
  );
}
