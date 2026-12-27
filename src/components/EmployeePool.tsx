import type { DragEvent } from 'react';
import {
  ArrowDownToLine,
  BriefcaseBusiness,
  Clock3,
  GripVertical,
  Pencil,
  Plus,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react';
import type { DragPayload, Employee, EmploymentType } from '../types';
import { Avatar } from './Avatar';

interface EmployeePoolProps {
  type: EmploymentType;
  employees: Employee[];
  dragPayload: DragPayload | null;
  /** 复制填充模式：点击员工卡选择为模板，禁用拖拽 */
  fillMode: boolean;
  fillSelectedId: string | null;
  onPickFillEmployee: (employee: Employee) => void;
  isDropAvailable: boolean;
  isDropTarget: boolean;
  onAdd: () => void;
  onEdit: (employee: Employee) => void;
  onDragStartEmployee: (event: DragEvent<HTMLDivElement>, employee: Employee) => void;
  onDragEnd: () => void;
  onDragOverPool: (event: DragEvent<HTMLElement>, type: EmploymentType) => void;
  onDragLeavePool: (event: DragEvent<HTMLElement>, type: EmploymentType) => void;
  onDropPool: (event: DragEvent<HTMLElement>, type: EmploymentType) => void;
}

const POOL_META: Record<
  EmploymentType,
  {
    title: string;
    icon: LucideIcon;
    addLabel: string;
    convertLabel: string;
    emptyTitle: string;
    emptyHint: string;
  }
> = {
  formal: {
    title: '正式工',
    icon: BriefcaseBusiness,
    addLabel: '添加正式工',
    convertLabel: '转为正式工',
    emptyTitle: '还没有正式工',
    emptyHint: '点击标题旁的 ＋ 添加',
  },
  temp: {
    title: '零时工',
    icon: Clock3,
    addLabel: '添加零时工',
    convertLabel: '转为零时工',
    emptyTitle: '还没有零时工',
    emptyHint: '点击标题旁的 ＋ 添加',
  },
};

/**
 * 左侧人员表：正式工表与零时工表共用本组件。
 * 员工卡片可拖到排班表、请假行，或拖到另一张表切换用工类型。
 */
export function EmployeePool({
  type,
  employees,
  dragPayload,
  fillMode,
  fillSelectedId,
  onPickFillEmployee,
  isDropAvailable,
  isDropTarget,
  onAdd,
  onEdit,
  onDragStartEmployee,
  onDragEnd,
  onDragOverPool,
  onDragLeavePool,
  onDropPool,
}: EmployeePoolProps) {
  const meta = POOL_META[type];
  const Icon = meta.icon;

  const classNames = [
    'panel',
    'pool-panel',
    `pool-panel--${type}`,
    fillMode ? 'is-fill-mode' : '',
    isDropAvailable ? 'is-drop-available' : '',
    isDropTarget ? 'is-drop-target' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className={classNames}
      aria-label={`${meta.title}表`}
      data-drop-pool={type}
      onDragOver={(event) => onDragOverPool(event, type)}
      onDragLeave={(event) => onDragLeavePool(event, type)}
      onDrop={(event) => onDropPool(event, type)}
    >
      <header className="pool-head">
        <div className={`pool-icon pool-icon--${type}`} aria-hidden="true">
          <Icon size={17} strokeWidth={2.1} />
        </div>
        <h2 className="pool-title">{meta.title}</h2>
        <span className="pool-count" aria-label={`${employees.length} 人`}>
          {employees.length}
        </span>
        <button
          type="button"
          className="pool-add"
          onClick={onAdd}
          aria-label={meta.addLabel}
          title={meta.addLabel}
        >
          <Plus size={16} strokeWidth={2.5} />
        </button>
      </header>

      <div className="pool-list">
        {employees.length === 0 ? (
          <div className="pool-empty">
            <span className="pool-empty-icon" aria-hidden="true">
              <UserRoundPlus size={20} />
            </span>
            <strong>{meta.emptyTitle}</strong>
            <span>{meta.emptyHint}</span>
          </div>
        ) : (
          employees.map((employee) => {
            const isDragging =
              dragPayload?.kind === 'pool' && dragPayload.employeeId === employee.id;
            const dragHint =
              type === 'formal'
                ? '拖入排班表或请假行；拖到零时工表可切换用工类型'
                : '拖入排班表或请假行；拖到正式工表可切换用工类型';
            return (
              <div
                key={employee.id}
                className={`employee-card ${isDragging ? 'is-dragging' : ''} ${
                  fillSelectedId === employee.id ? 'is-fill-source' : ''
                }`}
                data-employee-id={employee.id}
              >
                <div
                  className="employee-card__drag"
                  draggable={!fillMode}
                  data-touch-drag={fillMode ? undefined : 'pool'}
                  data-touch-mode="axis"
                  data-employee-id={employee.id}
                  data-from-type={type}
                  onDragStart={(event) => onDragStartEmployee(event, employee)}
                  onDragEnd={onDragEnd}
                  onClick={fillMode ? () => onPickFillEmployee(employee) : undefined}
                  onKeyDown={
                    fillMode
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onPickFillEmployee(employee);
                          }
                        }
                      : undefined
                  }
                  role={fillMode ? 'button' : undefined}
                  tabIndex={fillMode ? 0 : undefined}
                  aria-label={fillMode ? `选择 ${employee.name} 作为填充模板` : undefined}
                  title={
                    fillMode
                      ? `点击选择 ${employee.name} 作为填充模板`
                      : `${employee.name}（${dragHint}；平板横向拖动卡片或拖右侧手柄）`
                  }
                >
                  <Avatar name={employee.name} size={34} />
                  <div className="employee-info">
                    <span className="employee-name">{employee.name}</span>
                  </div>
                  <span
                    className="drag-handle"
                    data-touch-drag={fillMode ? undefined : 'pool'}
                    data-touch-mode="free"
                    data-employee-id={employee.id}
                    data-from-type={type}
                    title={`按住拖动 ${employee.name}（任意方向）`}
                  >
                    <GripVertical size={15} className="drag-grip" aria-hidden="true" />
                  </span>
                </div>
                <button
                  type="button"
                  className="employee-edit"
                  onClick={() => onEdit(employee)}
                  aria-label={`编辑员工 ${employee.name}`}
                  title="编辑员工"
                >
                  <Pencil size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {isDropTarget && (
        <div className="pool-drop-overlay" aria-hidden="true">
          <span className="pool-drop-badge">
            <ArrowDownToLine size={14} />
            松开，{meta.convertLabel}
          </span>
        </div>
      )}
    </section>
  );
}
