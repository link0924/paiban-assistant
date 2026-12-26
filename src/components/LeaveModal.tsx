import { useId, useRef, useState, type FormEvent } from 'react';
import { CalendarX2, TriangleAlert, X } from 'lucide-react';
import type { Employee, EmploymentType } from '../types';
import { formatMonthDayCN, weekdayOfISO } from '../lib/date';
import { Avatar } from './Avatar';
import { Modal } from './Modal';

interface LeaveModalProps {
  date: string;
  employees: Employee[];
  initialSelectedIds: string[];
  /** 当天每位员工已有的排班数量 */
  assignedCounts: Map<string, number>;
  onClose: () => void;
  onSave: (selectedIds: string[]) => void;
}

/** 登记某一天的请假：勾选当天请假的员工（界面显示为 R） */
export function LeaveModal({
  date,
  employees,
  initialSelectedIds,
  assignedCounts,
  onClose,
  onSave,
}: LeaveModalProps) {
  const initialSetRef = useRef<Set<string>>(new Set(initialSelectedIds));
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initialSelectedIds));
  const titleId = useId();

  const formal = employees.filter((employee) => employee.type === 'formal');
  const temp = employees.filter((employee) => employee.type === 'temp');

  function toggle(employeeId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  }

  // 新勾选且当天已有排班的员工，保存后其排班会被移除
  const newlySelectedWithShifts = employees.filter(
    (employee) =>
      selected.has(employee.id) &&
      !initialSetRef.current.has(employee.id) &&
      (assignedCounts.get(employee.id) ?? 0) > 0,
  );
  const removalCount = newlySelectedWithShifts.reduce(
    (sum, employee) => sum + (assignedCounts.get(employee.id) ?? 0),
    0,
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const orderedIds = employees
      .filter((employee) => selected.has(employee.id))
      .map((employee) => employee.id);
    onSave(orderedIds);
  }

  const renderGroup = (title: string, list: Employee[], type: EmploymentType, first: boolean) => {
    if (list.length === 0) return null;
    return (
      <div className="leave-group">
        <div className="leave-group-title">
          <span className={`leave-group-dot leave-group-dot--${type}`} aria-hidden="true" />
          {title}
          <small>{list.length} 人</small>
        </div>
        <div className="leave-group-list">
          {list.map((employee) => {
            const checked = selected.has(employee.id);
            const count = assignedCounts.get(employee.id) ?? 0;
            return (
              <label key={employee.id} className={`leave-option ${checked ? 'is-checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(employee.id)}
                  data-autofocus={first ? true : undefined}
                />
                <Avatar name={employee.name} size={26} />
                <span className="leave-option-name">{employee.name}</span>
                {count > 0 && (
                  <span
                    className="leave-option-tag"
                    title="保存请假后，这位员工当天的排班会被移除"
                  >
                    有 {count} 个排班
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </div>
    );
  };

  const firstGroupIsFormal = formal.length > 0;

  return (
    <Modal onClose={onClose} labelledBy={titleId} className="modal--form modal--leave">
      <div className="modal-head">
        <div className="head-icon head-icon--leave" aria-hidden="true">
          <CalendarX2 size={18} />
        </div>
        <div className="modal-heading">
          <h2 id={titleId}>登记请假</h2>
          <p>
            {weekdayOfISO(date)} · {formatMonthDayCN(date)}，勾选当天请假的员工（以 R 标记）。
          </p>
        </div>
        <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="关闭">
          <X size={17} />
        </button>
      </div>

      <form className="modal-form" onSubmit={handleSubmit}>
        <div className="leave-tip">
          保存后，这些员工当天的排班会被移除，并在排班表「请假」行显示 <b>R</b>；取消勾选则取消请假。
        </div>

        {employees.length === 0 ? (
          <div className="leave-no-employees">还没有员工，请先在左侧添加员工。</div>
        ) : (
          <div className="leave-options">
            {renderGroup('正式工', formal, 'formal', firstGroupIsFormal)}
            {renderGroup('零时工', temp, 'temp', !firstGroupIsFormal)}
          </div>
        )}

        <div className="modal-footer modal-footer--wrap">
          {removalCount > 0 && (
            <p className="leave-removal-note" role="status">
              <TriangleAlert size={14} aria-hidden="true" />
              保存后将移除 {newlySelectedWithShifts.length} 人当天的 {removalCount} 个排班。
            </p>
          )}
          <div className="leave-count">
            已选 <strong>{selected.size}</strong> 人
          </div>
          <div className="modal-footer-right">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary" disabled={employees.length === 0}>
              保存请假
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
