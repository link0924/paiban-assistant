import { Fragment, useEffect, useRef, type DragEvent } from 'react';
import {
  CalendarRange,
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Columns3,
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
  onFillColumn: () => void;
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
  onFillColumn,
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
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const employeeOrder = new Map(employees.map((employee, index) => [employee.id, index]));

  // 复制填充：当前模板员工与“整行 / 整列”定位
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
        <div className="board-info board-info--fill" role="region" aria-label="复制填充">
          <span className="hint-icon fill-icon" aria-hidden="true">
            <ClipboardPaste size={16} />
          </span>
          {fillClipboard && fillEmployee ? (
            <>
              <div className="hint-copy fill-copy">
                <strong>
                  模板：{fillEmployee.name}
                  {fillClipboard.time ? ` · ${fillClipboard.time}` : ''}
                  {fillClipboard.early ? ' · 提前到店' : ''}
                </strong>
                <span>
                  {fillAnchor
                    ? `点任意格子粘贴，可连续点多个；整行 / 整列按当前定位「${
                        fillAnchorPosition ? getPositionLabel(fillAnchorPosition) : '岗位'
                      } · ${fillAnchorDateLabel}」填充`
                    : '点任意格子粘贴，可连续点多个；粘贴一次后就能一键填满整行 / 整列'}
                </span>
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
                  className="btn-fill-act"
                  onClick={onFillColumn}
                  disabled={!fillAnchor}
                  title="把模板粘贴到当前定位所在日期的全部岗位（跳过模板员工请假的日期）"
                >
                  <Columns3 size={14} aria-hidden="true" />
                  填满整列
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
                · 平板横向一拖即可拖动班次 / 员工卡，上下滑动可滚动；点「复制填充」可快速填表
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
              title="复制一个班次或员工，连续点击格子快速粘贴；还可一键填满整行 / 整列"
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
            title="复制一个班次或员工，连续点击格子快速粘贴；还可一键填满整行 / 整列"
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
        }`}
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
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          data-drop-cell-position={position.id}
                          data-drop-cell-date={date}
                          onClick={() => {
                            if (fillMode) onFillCell(position.id, date);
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
    </section>
  );
}
