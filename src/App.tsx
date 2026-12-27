import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type {
  AppData,
  DragPayload,
  Employee,
  EmploymentType,
  FillClipboard,
  LeaveRecord,
  Position,
  RowColorKey,
  ScheduleStore,
  ShiftGroup,
  WeekSchedule,
} from './types';
import { getPositionLabel } from './data/colors';
import {
  addDays,
  formatMonthDayCN,
  formatWeekRange,
  getMonthForWeek,
  getWeekDates,
  shiftMonth,
  startOfWeek,
  toISODate,
  weekdayOfISO,
} from './lib/date';
import { createId } from './lib/id';
import {
  cellKey,
  clearWeekAssignments,
  countAssignmentsForEmployee,
  countAssignmentsForPosition,
  countAssignmentsInWeek,
  copyScheduleToNextWeek,
  getAssignedCountsForDate,
  getAssignment,
  moveOrSwapAssignments,
  purgeEmployeeFromSchedules,
  purgePositionFromSchedules,
  removeAssignment,
  removeAssignmentsOnDate,
  setAssignment,
  setAssignmentEarly,
  updateAssignmentTime,
} from './lib/schedule';
import { computeMonthlyStats } from './lib/stats';
import {
  buildFillAssignment,
  getFillRowTargets,
  isEmployeeOnLeave,
  splitFillTargetsByLeave,
  type FillTarget,
} from './lib/fill';
import { loadAppData, saveAppData } from './lib/storage';
import { AssignmentModal } from './components/AssignmentModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { EmployeeModal } from './components/EmployeeModal';
import { EmployeePool } from './components/EmployeePool';
import { Header } from './components/Header';
import { LeaveModal } from './components/LeaveModal';
import { PositionModal } from './components/PositionModal';
import { ScheduleBoard } from './components/ScheduleBoard';
import { StatsPanel } from './components/StatsPanel';
import { Toasts } from './components/Toasts';
import { useToasts } from './hooks/useToasts';
import { useTouchDrag } from './hooks/useTouchDrag';

const EMPTY_WEEK: WeekSchedule = {};

type EmployeeModalState =
  | { mode: 'add'; type: EmploymentType }
  | { mode: 'edit'; employeeId: string };

type PositionModalState =
  | { mode: 'add'; department?: string }
  | { mode: 'edit'; positionId: string };

interface AssignmentModalState {
  weekKey: string;
  positionId: string;
  date: string;
}

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
}

interface PositionFormValues {
  name: string;
  department: string;
  group: ShiftGroup;
  hours: number;
  color: RowColorKey;
}

export default function App() {
  const [initialData] = useState<AppData>(() => loadAppData());
  const [today] = useState(() => new Date());
  const [employees, setEmployees] = useState<Employee[]>(initialData.employees);
  const [positions, setPositions] = useState<Position[]>(initialData.positions);
  const [departments, setDepartments] = useState<string[]>(initialData.departments);
  const [schedules, setSchedules] = useState<ScheduleStore>(initialData.schedules);
  const [leaves, setLeaves] = useState<LeaveRecord[]>(initialData.leaves);

  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeek(today));
  const [statsMonth, setStatsMonth] = useState(() => ({
    year: today.getFullYear(),
    month: today.getMonth() + 1,
  }));

  const [employeeModal, setEmployeeModal] = useState<EmployeeModalState | null>(null);
  const [positionModal, setPositionModal] = useState<PositionModalState | null>(null);
  const [assignmentModal, setAssignmentModal] = useState<AssignmentModalState | null>(null);
  const [leaveDate, setLeaveDate] = useState<string | null>(null);
  const [spotlightEmployeeId, setSpotlightEmployeeId] = useState<string | null>(null);
  const [fillMode, setFillMode] = useState(false);
  const [fillClipboard, setFillClipboard] = useState<FillClipboard | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const dragPayloadRef = useRef<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [poolDropTarget, setPoolDropTarget] = useState<EmploymentType | null>(null);

  const { toasts, pushToast, dismissToast } = useToasts();

  const todayISO = useMemo(() => toISODate(today), [today]);
  const currentMonth = useMemo(
    () => ({ year: today.getFullYear(), month: today.getMonth() + 1 }),
    [today],
  );
  const currentWeekKey = useMemo(() => toISODate(startOfWeek(today)), [today]);
  const weekKey = toISODate(weekStart);
  const previousWeekKey = toISODate(addDays(weekStart, -7));
  const previousWeekSchedule = schedules[previousWeekKey] ?? EMPTY_WEEK;
  const isCurrentWeek = weekKey === currentWeekKey;
  const weekSchedule = schedules[weekKey] ?? EMPTY_WEEK;

  const formalEmployees = useMemo(
    () => employees.filter((employee) => employee.type === 'formal'),
    [employees],
  );
  const tempEmployees = useMemo(
    () => employees.filter((employee) => employee.type === 'temp'),
    [employees],
  );
  const orderedAllEmployees = useMemo(
    () => [...formalEmployees, ...tempEmployees],
    [formalEmployees, tempEmployees],
  );
  const employeeById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees],
  );
  const positionById = useMemo(
    () => new Map(positions.map((position) => [position.id, position])),
    [positions],
  );

  const monthlyStats = useMemo(
    () =>
      computeMonthlyStats(
        employees,
        positions,
        schedules,
        leaves,
        statsMonth.year,
        statsMonth.month,
      ),
    [employees, positions, schedules, leaves, statsMonth],
  );

  // 自动保存到浏览器本地存储
  useEffect(() => {
    saveAppData({
      version: 1,
      employees,
      positions,
      departments,
      schedules,
      leaves,
    });
  }, [employees, positions, departments, schedules, leaves]);

  const clearDragState = useCallback(() => {
    dragPayloadRef.current = null;
    setDragPayload(null);
    setDropTarget(null);
    setPoolDropTarget(null);
  }, []);

  // 拖动结束后浏览器可能停留在页面任意位置，统一在 dragend 清理状态
  function startDragging(payload: DragPayload, event: DragEvent<HTMLDivElement>) {
    dragPayloadRef.current = payload;
    setDragPayload(payload);
    setDropTarget(null);
    setPoolDropTarget(null);
    setSpotlightEmployeeId(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', payload.employeeId);
  }

  function handlePoolDragStart(event: DragEvent<HTMLDivElement>, employee: Employee) {
    startDragging({ kind: 'pool', employeeId: employee.id, fromType: employee.type }, event);
  }

  function handleCellDragStart(
    event: DragEvent<HTMLDivElement>,
    employeeId: string,
    positionId: string,
    date: string,
  ) {
    startDragging(
      { kind: 'cell', employeeId, fromPositionId: positionId, fromDate: date, weekKey },
      event,
    );
  }

  function handlePoolDragOver(event: DragEvent<HTMLElement>, poolType: EmploymentType) {
    const payload = dragPayloadRef.current;
    if (payload?.kind === 'pool' && payload.fromType !== poolType) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setPoolDropTarget((prev) => (prev === poolType ? prev : poolType));
    }
  }

  function handlePoolDragLeave(event: DragEvent<HTMLElement>, poolType: EmploymentType) {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    setPoolDropTarget((prev) => (prev === poolType ? null : prev));
  }

  /** 把员工放到另一张表（切换用工类型）；桌面拖拽与触屏拖拽共用 */
  function dropOnPool(payload: DragPayload, poolType: EmploymentType) {
    if (!(payload.kind === 'pool' && payload.fromType !== poolType)) return;
    const employee = employeeById.get(payload.employeeId);
    if (!employee) return;
    setEmployees((prev) =>
      prev.map((item) => (item.id === employee.id ? { ...item, type: poolType } : item)),
    );
    pushToast(
      `${employee.name} 已转为${poolType === 'formal' ? '正式工' : '零时工'}`,
      'success',
    );
  }

  function handlePoolDrop(event: DragEvent<HTMLElement>, poolType: EmploymentType) {
    const payload = dragPayloadRef.current;
    if (!(payload?.kind === 'pool' && payload.fromType !== poolType)) return;
    event.preventDefault();
    event.stopPropagation();
    clearDragState();
    dropOnPool(payload, poolType);
  }

  function handleCellDragOver(event: DragEvent<HTMLDivElement>, positionId: string, date: string) {
    const payload = dragPayloadRef.current;
    if (!payload) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const isSelf =
      payload.kind === 'cell' &&
      payload.fromPositionId === positionId &&
      payload.fromDate === date;
    const key = isSelf ? null : `cell|${cellKey(positionId, date)}`;
    setDropTarget((prev) => (prev === key ? prev : key));
  }

  function handleCellDragLeave(event: DragEvent<HTMLDivElement>, positionId: string, date: string) {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    const key = `cell|${cellKey(positionId, date)}`;
    setDropTarget((prev) => (prev === key ? null : prev));
  }

  /** 把拖动的员工 / 班次放到某个排班格：从左侧拖入为安排或替换，班次之间为移动或交换 */
  function dropOnCell(payload: DragPayload, positionId: string, date: string) {
    const targetPosition = positionById.get(positionId);
    if (!targetPosition) return;
    const targetLabel = `「${getPositionLabel(targetPosition)}」`;

    if (payload.kind === 'pool') {
      const employee = employeeById.get(payload.employeeId);
      if (!employee) return;
      const isOnLeave = leaves.some(
        (leave) => leave.employeeId === employee.id && leave.date === date,
      );
      if (isOnLeave) {
        pushToast(
          `${employee.name} 在${weekdayOfISO(date)}（${formatMonthDayCN(date)}）已登记请假，无法排班`,
          'warning',
        );
        return;
      }
      const existing = getAssignment(schedules, weekKey, positionId, date);
      if (existing?.employeeId === employee.id) {
        pushToast(`${employee.name} 已在该班次中`, 'info');
        return;
      }
      setSchedules((prev) =>
        setAssignment(prev, weekKey, positionId, date, { employeeId: employee.id }),
      );
      if (existing) {
        const previous = employeeById.get(existing.employeeId);
        pushToast(
          `已将 ${weekdayOfISO(date)}${targetLabel} 的 ${previous?.name ?? '原员工'} 替换为 ${employee.name}`,
          'success',
        );
      } else {
        pushToast(
          `已将 ${employee.name} 安排到 ${weekdayOfISO(date)}${targetLabel}`,
          'success',
        );
      }
      return;
    }

    if (payload.weekKey !== weekKey) return;
    if (payload.fromPositionId === positionId && payload.fromDate === date) return;

    const source = getAssignment(schedules, weekKey, payload.fromPositionId, payload.fromDate);
    if (!source) return;
    const sourceEmployee = employeeById.get(source.employeeId);
    if (!sourceEmployee) return;
    const targetExisting = getAssignment(schedules, weekKey, positionId, date);
    const targetEmployee = targetExisting
      ? employeeById.get(targetExisting.employeeId)
      : undefined;

    // 请假当天不能排班：移动或交换时都检查目标日期的请假记录
    const sourceOnLeave = leaves.some(
      (leave) => leave.employeeId === sourceEmployee.id && leave.date === date,
    );
    if (sourceOnLeave) {
      pushToast(
        `${sourceEmployee.name} 在${weekdayOfISO(date)}（${formatMonthDayCN(date)}）已登记请假，无法移到该日期`,
        'warning',
      );
      return;
    }
    if (targetEmployee) {
      const targetOnLeave = leaves.some(
        (leave) => leave.employeeId === targetEmployee.id && leave.date === payload.fromDate,
      );
      if (targetOnLeave) {
        pushToast(
          `${targetEmployee.name} 在${weekdayOfISO(payload.fromDate)}（${formatMonthDayCN(payload.fromDate)}）已登记请假，无法交换到该日期`,
          'warning',
        );
        return;
      }
    }

    setSchedules((prev) =>
      moveOrSwapAssignments(
        prev,
        weekKey,
        payload.fromPositionId,
        payload.fromDate,
        positionId,
        date,
      ),
    );

    if (!targetExisting || !targetEmployee) {
      pushToast(
        `已将 ${sourceEmployee.name} 移至 ${weekdayOfISO(date)}${targetLabel}`,
        'success',
      );
    } else if (targetEmployee.id === sourceEmployee.id) {
      pushToast(`已合并 ${sourceEmployee.name} 的重复排班`, 'success');
    } else {
      pushToast(
        `已交换 ${sourceEmployee.name} 与 ${targetEmployee.name} 的排班`,
        'success',
      );
    }
  }

  function handleCellDrop(event: DragEvent<HTMLDivElement>, positionId: string, date: string) {
    const payload = dragPayloadRef.current;
    if (!payload) return;
    event.preventDefault();
    event.stopPropagation();
    clearDragState();
    dropOnCell(payload, positionId, date);
  }

  function handleLeaveDragOver(event: DragEvent<HTMLDivElement>, date: string) {
    const payload = dragPayloadRef.current;
    if (payload?.kind !== 'pool') return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const key = `leave|${date}`;
    setDropTarget((prev) => (prev === key ? prev : key));
  }

  function handleLeaveDragLeave(event: DragEvent<HTMLDivElement>, date: string) {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    const key = `leave|${date}`;
    setDropTarget((prev) => (prev === key ? null : prev));
  }

  /** 把员工拖到请假行：登记请假，并移除该员工当天的排班 */
  function dropOnLeave(payload: DragPayload, date: string) {
    if (payload.kind !== 'pool') return;

    const employee = employeeById.get(payload.employeeId);
    if (!employee) return;
    if (leaves.some((leave) => leave.employeeId === employee.id && leave.date === date)) {
      pushToast(`${employee.name} 在${weekdayOfISO(date)} 已登记请假`, 'info');
      return;
    }

    const { schedules: nextSchedules, removed } = removeAssignmentsOnDate(
      schedules,
      date,
      new Set([employee.id]),
    );
    if (removed > 0) setSchedules(nextSchedules);
    setLeaves((prev) => [
      ...prev,
      { id: createId('leave'), employeeId: employee.id, date },
    ]);

    if (removed > 0) {
      pushToast(
        `已将 ${employee.name} 在${weekdayOfISO(date)} 的排班改为请假，并移除 ${removed} 个排班`,
        'success',
      );
    } else {
      pushToast(
        `已登记 ${employee.name} 在${weekdayOfISO(date)}（${formatMonthDayCN(date)}）请假`,
        'success',
      );
    }
  }

  function handleLeaveDrop(event: DragEvent<HTMLDivElement>, date: string) {
    const payload = dragPayloadRef.current;
    if (payload?.kind !== 'pool') return;
    event.preventDefault();
    event.stopPropagation();
    clearDragState();
    dropOnLeave(payload, date);
  }

  /** 切换某个班次的「提前到店」星标：开启后员工名字在界面和导出中变为白色 */
  function handleToggleEarly(positionId: string, date: string) {
    const assignment = weekSchedule[cellKey(positionId, date)];
    if (!assignment) return;
    const employee = employeeById.get(assignment.employeeId);
    const position = positionById.get(positionId);
    if (!employee || !position) return;
    const nextEarly = !assignment.early;
    setSchedules((prev) => setAssignmentEarly(prev, weekKey, positionId, date, nextEarly));
    if (nextEarly) {
      pushToast(
        `已将 ${employee.name} 在 ${weekdayOfISO(date)} · ${getPositionLabel(position)} 标记为提前到店`,
        'success',
      );
    } else {
      pushToast(
        `已取消 ${employee.name} 在 ${weekdayOfISO(date)} · ${getPositionLabel(position)} 的提前到店`,
        'info',
      );
    }
  }

  function handleRemoveAssignment(positionId: string, date: string) {
    const assignment = weekSchedule[cellKey(positionId, date)];
    if (!assignment) return;
    const employee = employeeById.get(assignment.employeeId);
    const position = positionById.get(positionId);
    setSchedules((prev) => removeAssignment(prev, weekKey, positionId, date));
    pushToast(
      `已移除 ${employee?.name ?? '员工'} 在 ${weekdayOfISO(date)} · ${
        position ? getPositionLabel(position) : '该岗位'
      } 的排班`,
      'info',
    );
  }

  function handleSaveAssignmentTime(time: string | undefined) {
    if (!assignmentModal) return;
    const { weekKey: targetWeek, positionId, date } = assignmentModal;
    const assignment = getAssignment(schedules, targetWeek, positionId, date);
    const employee = assignment ? employeeById.get(assignment.employeeId) : undefined;
    const position = positionById.get(positionId);
    if (!assignment || !employee || !position) {
      setAssignmentModal(null);
      return;
    }
    setSchedules((prev) => updateAssignmentTime(prev, targetWeek, positionId, date, time));
    pushToast(
      time
        ? `已将 ${employee.name} 在 ${getPositionLabel(position)} 的时间设为 ${time}`
        : `已恢复 ${employee.name} 在 ${getPositionLabel(position)} 的默认工时`,
      'success',
    );
    setAssignmentModal(null);
  }

  function handleRemoveLeave(leaveId: string) {
    const leave = leaves.find((item) => item.id === leaveId);
    if (!leave) return;
    const employee = employeeById.get(leave.employeeId);
    setLeaves((prev) => prev.filter((item) => item.id !== leaveId));
    pushToast(
      `已取消 ${employee?.name ?? '员工'} 在${weekdayOfISO(leave.date)}（${formatMonthDayCN(
        leave.date,
      )}）的请假`,
      'info',
    );
  }

  function handleSaveLeaves(date: string, selectedIds: string[]) {
    const existing = leaves.filter((leave) => leave.date === date);
    const existingIds = new Set(existing.map((leave) => leave.employeeId));
    const selectedSet = new Set(selectedIds);
    const unchanged =
      existingIds.size === selectedSet.size && selectedIds.every((id) => existingIds.has(id));

    if (!unchanged) {
      const addedCount = selectedIds.filter((id) => !existingIds.has(id)).length;
      const removedLeaveCount = existing.filter((leave) => !selectedSet.has(leave.employeeId)).length;
      const existingByEmployee = new Map(existing.map((leave) => [leave.employeeId, leave]));
      const nextForDate: LeaveRecord[] = selectedIds.map(
        (employeeId) =>
          existingByEmployee.get(employeeId) ?? {
            id: createId('leave'),
            employeeId,
            date,
          },
      );
      const { schedules: nextSchedules, removed } = removeAssignmentsOnDate(
        schedules,
        date,
        selectedSet,
      );
      setLeaves((prev) => [...prev.filter((leave) => leave.date !== date), ...nextForDate]);
      if (removed > 0) setSchedules(nextSchedules);

      const changes: string[] = [];
      if (addedCount > 0) changes.push(`新增 ${addedCount} 人`);
      if (removedLeaveCount > 0) changes.push(`取消 ${removedLeaveCount} 人`);
      let message = `已更新 ${formatMonthDayCN(date)} 的请假登记`;
      if (changes.length > 0) message += `（${changes.join('，')}）`;
      if (removed > 0) message += `，并移除 ${removed} 个排班`;
      pushToast(message, 'success');
    }
    setLeaveDate(null);
  }

  function changeWeek(nextStart: Date) {
    const monday = startOfWeek(nextStart);
    setWeekStart(monday);
    setStatsMonth(getMonthForWeek(monday, today));
    setSpotlightEmployeeId(null);
    // 切换周时退出复制填充，避免模板 / 定位停留在上一周
    setFillMode(false);
    setFillClipboard(null);
  }

  function goPrevWeek() {
    changeWeek(addDays(weekStart, -7));
  }

  function goNextWeek() {
    changeWeek(addDays(weekStart, 7));
  }

  function goThisWeek() {
    changeWeek(today);
  }

  function requestClearWeek() {
    const count = countAssignmentsInWeek(schedules, weekKey);
    if (count === 0) return;
    setConfirm({
      title: '清空本周排班？',
      description: `将清空 ${formatWeekRange(weekStart)} 的 ${count} 个排班安排；请假登记会保留，操作无法撤销。`,
      confirmLabel: '清空排班',
      tone: 'danger',
      onConfirm: () => {
        setSchedules((prev) => clearWeekAssignments(prev, weekKey));
        setFillMode(false);
        setFillClipboard(null);
        pushToast('已清空本周排班，请假登记已保留', 'info');
      },
    });
  }

  /** 导出当前周为 Excel（按需加载 exceljs，避免拖慢首次打开） */
  async function handleExportExcel() {
    if (exportingExcel) return;
    setExportingExcel(true);
    try {
      const { downloadWeekExcel } = await import('./lib/excelExport');
      const fileName = await downloadWeekExcel({
        weekStart,
        employees,
        positions,
        departments,
        weekSchedule,
        leaves,
      });
      pushToast(`已导出「${fileName}」`, 'success');
    } catch (error) {
      console.error('导出 Excel 失败', error);
      pushToast('导出 Excel 失败，请稍后重试', 'warning');
    } finally {
      setExportingExcel(false);
    }
  }

  /** 沿用上周排班：整体平移到本周，跳过与本周请假冲突的班次 */
  function handleCopyPreviousWeek() {
    if (Object.keys(weekSchedule).length > 0) return;
    const previous = schedules[previousWeekKey];
    if (!previous || Object.keys(previous).length === 0) return;
    const targetDates = new Set(getWeekDates(weekStart));
    const blockedKeys = new Set(
      leaves
        .filter((leave) => targetDates.has(leave.date))
        .map((leave) => `${leave.employeeId}|${leave.date}`),
    );
    const copied = copyScheduleToNextWeek(previous, blockedKeys);
    const previousCount = Object.keys(previous).length;
    const copiedCount = Object.keys(copied).length;
    const skippedCount = previousCount - copiedCount;
    if (copiedCount === 0) {
      pushToast('上周的班次都与本周请假冲突，没有可沿用的排班', 'warning');
      return;
    }

    setSchedules((prev) => ({ ...prev, [weekKey]: copied }));
    pushToast(
      skippedCount > 0
        ? `已沿用上周排班，共 ${copiedCount} 个班次（跳过 ${skippedCount} 个与本周请假冲突的班次）`
        : `已沿用上周排班，共 ${copiedCount} 个班次`,
      'success',
    );
  }

  // ---- 复制填充：复制一个班次 / 员工作为模板，连续点格子粘贴，或一键填满整行 / 整列 ----
  function enterFillMode() {
    clearDragState();
    setSpotlightEmployeeId(null);
    setFillClipboard(null);
    setFillMode(true);
  }

  function exitFillMode() {
    setFillMode(false);
    setFillClipboard(null);
  }

  /** 清空当前模板，重新选择（仍停留在填充模式） */
  function clearFillTemplate() {
    setFillClipboard(null);
  }

  /** 点左侧员工：普通模式下直接进入粘贴模式并把它当模板；填充模式下则作为待选模板 */
  function handlePickFillEmployee(employee: Employee) {
    if (!fillMode) {
      clearDragState();
      setSpotlightEmployeeId(null);
      setFillClipboard({ employeeId: employee.id, from: 'pool', anchor: null });
      setFillMode(true);
      return;
    }
    if (fillClipboard) {
      pushToast('已有模板：点格子粘贴，或点「换模板」重新选择', 'info');
      return;
    }
    setFillClipboard({ employeeId: employee.id, from: 'pool', anchor: null });
  }

  /** 复制填充：点排班格。还没有模板时选中已排班次作为模板；有模板时把模板粘贴到该格 */
  function handleFillCell(positionId: string, date: string) {
    if (!fillMode) return;
    if (!fillClipboard) {
      const existing = getAssignment(schedules, weekKey, positionId, date);
      if (!existing) {
        pushToast('请先点一个已排班的班次，或点左侧员工，作为模板', 'info');
        return;
      }
      setFillClipboard({
        employeeId: existing.employeeId,
        time: existing.time,
        early: existing.early,
        from: 'card',
        anchor: { positionId, date },
      });
      return;
    }

    const employee = employeeById.get(fillClipboard.employeeId);
    if (!employee) {
      pushToast('模板员工已不存在，请重新选择模板', 'warning');
      setFillClipboard(null);
      return;
    }
    if (!positionById.has(positionId)) return;
    if (isEmployeeOnLeave(leaves, employee.id, date)) {
      pushToast(
        `${employee.name} 在${weekdayOfISO(date)}（${formatMonthDayCN(date)}）已登记请假，无法排班`,
        'warning',
      );
      return;
    }
    setSchedules((prev) =>
      setAssignment(prev, weekKey, positionId, date, buildFillAssignment(fillClipboard)),
    );
    setFillClipboard((prev) => (prev ? { ...prev, anchor: { positionId, date } } : prev));
  }

  /** 把模板批量写到若干格子（跳过模板员工请假的日期），返回实际写入 / 跳过的数量 */
  function applyFillTargets(
    targets: { positionId: string; date: string }[],
    clip: FillClipboard,
  ): { placed: number; skipped: number } {
    const employee = employeeById.get(clip.employeeId);
    if (!employee) {
      pushToast('模板员工已不存在，请重新选择模板', 'warning');
      setFillClipboard(null);
      return { placed: 0, skipped: 0 };
    }
    const { eligible, skipped } = splitFillTargetsByLeave(targets, leaves, employee.id);
    if (eligible.length === 0) {
      pushToast(`${employee.name} 在这些格子对应的日期都已登记请假，无法填充`, 'warning');
      return { placed: 0, skipped: skipped.length };
    }
    const assignment = buildFillAssignment(clip);
    setSchedules((prev) => {
      let next = prev;
      for (const target of eligible) {
        next = setAssignment(next, weekKey, target.positionId, target.date, assignment);
      }
      return next;
    });
    return { placed: eligible.length, skipped: skipped.length };
  }

  /** 一键把模板填满当前定位所在的整行（周一至周日） */
  function handleFillRow() {
    const clip = fillClipboard;
    if (!clip?.anchor) return;
    const position = positionById.get(clip.anchor.positionId);
    const employee = employeeById.get(clip.employeeId);
    if (!position || !employee) return;
    const targets = getFillRowTargets(position.id, getWeekDates(weekStart));
    const { placed, skipped } = applyFillTargets(targets, clip);
    if (placed > 0) {
      pushToast(
        `已把 ${employee.name} 填满「${getPositionLabel(position)}」整行共 ${placed} 天${
          skipped > 0 ? `（跳过 ${skipped} 天请假）` : ''
        }`,
        'success',
      );
    }
  }

  /**
   * 粘贴模式下拖出矩形框选后松手：
   * - 普通模式（strong=false）：只填空格，保留范围内已有班次；
   * - 强替换模式（strong=true，框选停住不动后触发）：空格和已有班次全部覆盖。
   * 两种情况都会跳过模板员工已请假的日期。
   */
  function handleFillRange(targets: FillTarget[], strong: boolean, anchor: FillTarget | null) {
    const clip = fillClipboard;
    if (!clip || targets.length === 0) return;
    const employee = employeeById.get(clip.employeeId);
    if (!employee) {
      pushToast('模板员工已不存在，请重新选择模板', 'warning');
      setFillClipboard(null);
      return;
    }

    const { eligible, skipped } = splitFillTargetsByLeave(targets, leaves, employee.id);
    if (eligible.length === 0) {
      pushToast(`${employee.name} 在框选日期都已登记请假，无法填充`, 'warning');
      return;
    }

    const filledTargets = eligible.filter((target) =>
      Boolean(getAssignment(schedules, weekKey, target.positionId, target.date)),
    );
    const emptyTargets = eligible.filter(
      (target) => !getAssignment(schedules, weekKey, target.positionId, target.date),
    );
    const writeTargets = strong ? eligible : emptyTargets;

    if (writeTargets.length === 0) {
      pushToast(
        `框选范围里没有空格（已有 ${filledTargets.length} 个班次）；停住不动进入「强替换」可覆盖已有班次`,
        'info',
      );
      return;
    }

    const assignment = buildFillAssignment(clip);
    setSchedules((prev) => {
      let next = prev;
      for (const target of writeTargets) {
        next = setAssignment(next, weekKey, target.positionId, target.date, assignment);
      }
      return next;
    });
    if (anchor) {
      setFillClipboard((prev) => (prev ? { ...prev, anchor } : prev));
    }

    const skipText = skipped.length > 0 ? `，跳过 ${skipped.length} 格请假` : '';
    if (strong) {
      pushToast(
        `强替换：已将 ${employee.name} 写入 ${writeTargets.length} 格${
          filledTargets.length > 0 ? `（覆盖 ${filledTargets.length} 个已有班次）` : ''
        }${skipText}`,
        'success',
      );
    } else {
      pushToast(
        `已填充 ${writeTargets.length} 个空格${
          filledTargets.length > 0 ? `（保留 ${filledTargets.length} 个已有班次）` : ''
        }${skipText}`,
        'success',
      );
    }
  }

  function openAddEmployee(type: EmploymentType) {
    setEmployeeModal({ mode: 'add', type });
  }

  function openEditEmployee(employee: Employee) {
    setEmployeeModal({ mode: 'edit', employeeId: employee.id });
  }

  function handleSaveEmployee(values: { name: string }) {
    if (!employeeModal) return;
    if (employeeModal.mode === 'edit') {
      const id = employeeModal.employeeId;
      setEmployees((prev) =>
        prev.map((employee) => (employee.id === id ? { ...employee, ...values } : employee)),
      );
      pushToast(`已更新 ${values.name} 的员工信息`, 'success');
    } else {
      const type = employeeModal.type;
      const employee: Employee = {
        id: createId('emp'),
        name: values.name,
        type,
        createdAt: Date.now(),
      };
      setEmployees((prev) => [...prev, employee]);
      pushToast(
        `已添加${type === 'formal' ? '正式工' : '零时工'} ${values.name}`,
        'success',
      );
    }
    setEmployeeModal(null);
  }

  function requestDeleteEmployee(employee: Employee) {
    const assignmentCount = countAssignmentsForEmployee(schedules, employee.id);
    const leaveCount = leaves.filter((leave) => leave.employeeId === employee.id).length;
    const parts: string[] = [];
    if (assignmentCount > 0) parts.push(`${assignmentCount} 个排班`);
    if (leaveCount > 0) parts.push(`${leaveCount} 条请假记录`);
    const description =
      parts.length > 0
        ? `「${employee.name}」还有 ${parts.join('、')}，删除后将一并移除，且无法恢复。`
        : `删除后「${employee.name}」将从「${
            employee.type === 'formal' ? '正式工' : '零时工'
          }」表中移除，且无法恢复。`;
    setConfirm({
      title: `删除员工「${employee.name}」？`,
      description,
      confirmLabel: '删除员工',
      tone: 'danger',
      onConfirm: () => {
        setEmployees((prev) => prev.filter((item) => item.id !== employee.id));
        setSchedules((prev) => purgeEmployeeFromSchedules(prev, employee.id));
        setLeaves((prev) => prev.filter((leave) => leave.employeeId !== employee.id));
        setEmployeeModal(null);
        pushToast(`已删除员工 ${employee.name}`, 'info');
      },
    });
  }

  function openAddPosition(department?: string) {
    setPositionModal({ mode: 'add', department });
  }

  function openEditPosition(positionId: string) {
    setPositionModal({ mode: 'edit', positionId });
  }

  function handleSavePosition(values: PositionFormValues) {
    if (!positionModal) return;
    if (!departments.includes(values.department)) {
      setDepartments((prev) => (prev.includes(values.department) ? prev : [...prev, values.department]));
    }
    if (positionModal.mode === 'edit') {
      const id = positionModal.positionId;
      setPositions((prev) =>
        prev.map((position) => (position.id === id ? { ...position, ...values } : position)),
      );
      pushToast(`已更新岗位 ${values.name}${values.group}`, 'success');
    } else {
      const position: Position = {
        id: createId('pos'),
        ...values,
        createdAt: Date.now(),
      };
      setPositions((prev) => [...prev, position]);
      pushToast(`已添加岗位 ${values.name}${values.group}`, 'success');
    }
    setPositionModal(null);
  }

  function requestDeletePosition(position: Position) {
    const assignmentCount = countAssignmentsForPosition(schedules, position.id);
    setConfirm({
      title: `删除岗位「${getPositionLabel(position)}」？`,
      description:
        assignmentCount > 0
          ? `该岗位已有 ${assignmentCount} 个排班，删除后这些排班将一并移除，且无法恢复。`
          : `删除后该岗位将从「${position.department}」中移除，且无法恢复。`,
      confirmLabel: '删除岗位',
      tone: 'danger',
      onConfirm: () => {
        setPositions((prev) => prev.filter((item) => item.id !== position.id));
        setSchedules((prev) => purgePositionFromSchedules(prev, position.id));
        setPositionModal(null);
        pushToast(`已删除岗位 ${getPositionLabel(position)}`, 'info');
      },
    });
  }

  // 关闭编辑弹窗时重置确认框
  function closeEmployeeModal() {
    setEmployeeModal(null);
  }

  function closePositionModal() {
    setPositionModal(null);
  }

  const addingEmployee = employeeModal?.mode === 'add' ? employeeModal : null;
  const editingEmployee =
    employeeModal?.mode === 'edit' ? employeeById.get(employeeModal.employeeId) : undefined;
  const addingPosition = positionModal?.mode === 'add' ? positionModal : null;
  const editingPosition =
    positionModal?.mode === 'edit' ? positionById.get(positionModal.positionId) : undefined;

  const editingAssignment =
    assignmentModal &&
    getAssignment(schedules, assignmentModal.weekKey, assignmentModal.positionId, assignmentModal.date);
  const editingAssignmentEmployee = editingAssignment
    ? employeeById.get(editingAssignment.employeeId)
    : undefined;
  const editingAssignmentPosition = assignmentModal
    ? positionById.get(assignmentModal.positionId)
    : undefined;

  const leaveAssignedCounts = useMemo(
    () => (leaveDate ? getAssignedCountsForDate(schedules, leaveDate) : new Map<string, number>()),
    [leaveDate, schedules],
  );
  const leaveSelectedIds = useMemo(
    () => (leaveDate ? leaves.filter((leave) => leave.date === leaveDate).map((leave) => leave.employeeId) : []),
    [leaveDate, leaves],
  );

  // 平板 / 触屏拖拽：与桌面端共用同一套落点处理函数（dropOnPool / dropOnCell / dropOnLeave）
  useTouchDrag({
    weekKey,
    onChange: (payload) => {
      dragPayloadRef.current = payload;
      setDragPayload(payload);
      if (payload) {
        setDropTarget(null);
        setPoolDropTarget(null);
        setSpotlightEmployeeId(null);
      }
    },
    onDropTargetChange: setDropTarget,
    onPoolDropTargetChange: setPoolDropTarget,
    describe: (payload) => {
      const employee = employeeById.get(payload.employeeId);
      const name = employee?.name ?? '员工';
      if (payload.kind === 'pool') {
        return { title: name, meta: '拖到班次格，或拖到另一张表' };
      }
      const position = positionById.get(payload.fromPositionId);
      return {
        title: name,
        meta: position
          ? `${getPositionLabel(position)} · ${weekdayOfISO(payload.fromDate)}`
          : weekdayOfISO(payload.fromDate),
      };
    },
    onDrop: (payload, hit) => {
      if (hit.kind === 'cell') dropOnCell(payload, hit.positionId, hit.date);
      else if (hit.kind === 'leave') dropOnLeave(payload, hit.date);
      else dropOnPool(payload, hit.poolType);
    },
  });

  // 复制填充模式下按 Esc 退出（桌面端快捷操作）
  useEffect(() => {
    if (!fillMode) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setFillMode(false);
        setFillClipboard(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [fillMode]);

  function handleConfirm() {
    const current = confirm;
    if (!current) return;
    setConfirm(null);
    current.onConfirm();
  }

  return (
    <div className="app">
      <Header today={today} />

      <main className="workspace">
        <div className="left-col">
          <EmployeePool
            type="formal"
            employees={formalEmployees}
            dragPayload={dragPayload}
            fillMode={fillMode}
            fillSelectedId={fillClipboard?.from === 'pool' ? fillClipboard.employeeId : null}
            onPickFillEmployee={handlePickFillEmployee}
            isDropAvailable={
              dragPayload?.kind === 'pool' && dragPayload.fromType === 'temp'
            }
            isDropTarget={poolDropTarget === 'formal'}
            onAdd={() => openAddEmployee('formal')}
            onEdit={openEditEmployee}
            onDragStartEmployee={handlePoolDragStart}
            onDragEnd={clearDragState}
            onDragOverPool={handlePoolDragOver}
            onDragLeavePool={handlePoolDragLeave}
            onDropPool={handlePoolDrop}
          />
          <EmployeePool
            type="temp"
            employees={tempEmployees}
            dragPayload={dragPayload}
            fillMode={fillMode}
            fillSelectedId={fillClipboard?.from === 'pool' ? fillClipboard.employeeId : null}
            onPickFillEmployee={handlePickFillEmployee}
            isDropAvailable={
              dragPayload?.kind === 'pool' && dragPayload.fromType === 'formal'
            }
            isDropTarget={poolDropTarget === 'temp'}
            onAdd={() => openAddEmployee('temp')}
            onEdit={openEditEmployee}
            onDragStartEmployee={handlePoolDragStart}
            onDragEnd={clearDragState}
            onDragOverPool={handlePoolDragOver}
            onDragLeavePool={handlePoolDragLeave}
            onDropPool={handlePoolDrop}
          />
        </div>

        <ScheduleBoard
          weekStart={weekStart}
          todayISO={todayISO}
          isCurrentWeek={isCurrentWeek}
          employees={employees}
          positions={positions}
          departments={departments}
          weekSchedule={weekSchedule}
          leaves={leaves}
          spotlightEmployeeId={spotlightEmployeeId}
          dragPayload={dragPayload}
          dropTarget={dropTarget}
          onPrevWeek={goPrevWeek}
          onNextWeek={goNextWeek}
          onThisWeek={goThisWeek}
          onClearWeek={requestClearWeek}
          onExportExcel={handleExportExcel}
          exportingExcel={exportingExcel}
          canCopyPreviousWeek={Object.keys(previousWeekSchedule).length > 0}
          onCopyPreviousWeek={handleCopyPreviousWeek}
          fillMode={fillMode}
          fillClipboard={fillClipboard}
          onEnterFillMode={enterFillMode}
          onExitFillMode={exitFillMode}
          onFillCell={handleFillCell}
          onFillRow={handleFillRow}
          onFillRange={handleFillRange}
          onClearFillTemplate={clearFillTemplate}
          onAddPosition={openAddPosition}
          onEditPosition={openEditPosition}
          onDragOverCell={handleCellDragOver}
          onDragLeaveCell={handleCellDragLeave}
          onDropCell={handleCellDrop}
          onDragOverLeave={handleLeaveDragOver}
          onDragLeaveLeave={handleLeaveDragLeave}
          onDropLeave={handleLeaveDrop}
          onDragStartCell={handleCellDragStart}
          onDragEnd={clearDragState}
          onRemoveAssignment={handleRemoveAssignment}
          onToggleEarly={handleToggleEarly}
          onEditAssignment={(targetWeek, positionId, date) =>
            setAssignmentModal({ weekKey: targetWeek, positionId, date })
          }
          onManageLeave={(date) => setLeaveDate(date)}
          onRemoveLeave={handleRemoveLeave}
        />

        <StatsPanel
          employees={employees}
          positions={positions}
          stats={monthlyStats}
          month={statsMonth}
          currentMonth={currentMonth}
          onPrevMonth={() => setStatsMonth((prev) => shiftMonth(prev, -1))}
          onNextMonth={() => setStatsMonth((prev) => shiftMonth(prev, 1))}
          onResetMonth={() => setStatsMonth(currentMonth)}
          onSpotlightEmployee={setSpotlightEmployeeId}
        />
      </main>

      {addingEmployee && (
        <EmployeeModal
          key={`add-${addingEmployee.type}`}
          mode="add"
          employmentType={addingEmployee.type}
          onClose={closeEmployeeModal}
          onSave={handleSaveEmployee}
        />
      )}
      {employeeModal?.mode === 'edit' && editingEmployee && (
        <EmployeeModal
          key={`edit-${editingEmployee.id}`}
          mode="edit"
          employmentType={editingEmployee.type}
          employee={editingEmployee}
          onClose={closeEmployeeModal}
          onSave={handleSaveEmployee}
          onRequestDelete={() => requestDeleteEmployee(editingEmployee)}
        />
      )}

      {addingPosition && (
        <PositionModal
          key={`add-position-${addingPosition.department ?? 'any'}`}
          mode="add"
          departments={departments}
          defaultDepartment={addingPosition.department}
          onClose={closePositionModal}
          onSave={handleSavePosition}
        />
      )}
      {positionModal?.mode === 'edit' && editingPosition && (
        <PositionModal
          key={`edit-position-${editingPosition.id}`}
          mode="edit"
          position={editingPosition}
          departments={departments}
          onClose={closePositionModal}
          onSave={handleSavePosition}
          onRequestDelete={() => requestDeletePosition(editingPosition)}
        />
      )}

      {assignmentModal && editingAssignment && editingAssignmentEmployee && editingAssignmentPosition && (
        <AssignmentModal
          key={`${assignmentModal.positionId}|${assignmentModal.date}`}
          employee={editingAssignmentEmployee}
          position={editingAssignmentPosition}
          date={assignmentModal.date}
          assignment={editingAssignment}
          onClose={() => setAssignmentModal(null)}
          onSave={handleSaveAssignmentTime}
        />
      )}

      {leaveDate && (
        <LeaveModal
          key={leaveDate}
          date={leaveDate}
          employees={orderedAllEmployees}
          initialSelectedIds={leaveSelectedIds}
          assignedCounts={leaveAssignedCounts}
          onClose={() => setLeaveDate(null)}
          onSave={(selectedIds) => handleSaveLeaves(leaveDate, selectedIds)}
        />
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          cancelLabel={confirm.cancelLabel}
          tone={confirm.tone}
          onConfirm={handleConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
