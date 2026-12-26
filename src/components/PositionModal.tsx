import { useId, useState, type CSSProperties, type FormEvent } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { Position, RowColorKey, ShiftGroup } from '../types';
import {
  GROUP_META,
  ROW_COLORS,
  ROW_COLOR_KEYS,
  getPositionLabel,
} from '../data/colors';
import { Modal } from './Modal';

interface PositionModalProps {
  mode: 'add' | 'edit';
  position?: Position;
  departments: string[];
  defaultDepartment?: string;
  onClose: () => void;
  onSave: (values: {
    name: string;
    department: string;
    group: ShiftGroup;
    hours: number;
    color: RowColorKey;
  }) => void;
  onRequestDelete?: () => void;
}

const NEW_DEPT = '__new_department__';

/** 添加 / 编辑岗位：所属部门、A/B 班次组、默认工时与行颜色 */
export function PositionModal({
  mode,
  position,
  departments,
  defaultDepartment,
  onClose,
  onSave,
  onRequestDelete,
}: PositionModalProps) {
  const isEdit = mode === 'edit' && Boolean(position);
  const initialGroup: ShiftGroup = position?.group ?? 'A';

  const deptOptions = [...departments];
  for (const item of [position?.department, defaultDepartment]) {
    if (item && !deptOptions.includes(item)) deptOptions.push(item);
  }
  const initialDept =
    position?.department ?? defaultDepartment ?? deptOptions[0] ?? NEW_DEPT;

  const [name, setName] = useState(position?.name ?? '');
  const [deptSel, setDeptSel] = useState<string>(initialDept);
  const [newDept, setNewDept] = useState('');
  const [group, setGroup] = useState<ShiftGroup>(initialGroup);
  const [hours, setHours] = useState(String(position?.hours ?? GROUP_META[initialGroup].defaultHours));
  const [color, setColor] = useState<RowColorKey>(
    position?.color ?? GROUP_META[initialGroup].defaultColor,
  );
  const [errors, setErrors] = useState<{ name?: string; department?: string; hours?: string }>({});

  const nameId = useId();
  const hoursId = useId();
  const newDeptId = useId();
  const hoursNumber = Number(hours);

  function changeGroup(next: ShiftGroup) {
    if (next === group) return;
    // 切换班次组时，如果颜色仍是旧组的默认色，则跟随切换到新组默认色
    setColor((prev) => (prev === GROUP_META[group].defaultColor ? GROUP_META[next].defaultColor : prev));
    // 新建岗位，或工时仍等于旧组默认值时，自动套用新组默认工时
    setHours((prev) => {
      const numeric = Number(prev);
      const shouldFollow =
        !position || (numeric === GROUP_META[group].defaultHours && prev.trim() !== '');
      return shouldFollow ? String(GROUP_META[next].defaultHours) : prev;
    });
    setGroup(next);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = name.trim();
    const nextDept = deptSel === NEW_DEPT ? newDept.trim() : deptSel.trim();
    const nextErrors: { name?: string; department?: string; hours?: string } = {};

    if (!nextName) nextErrors.name = '请输入岗位名称';
    if (!nextDept) nextErrors.department = '请输入新部门名称';
    if (hours.trim() === '' || !Number.isFinite(hoursNumber)) {
      nextErrors.hours = '请输入工时';
    } else if (hoursNumber < 0.5 || hoursNumber > 24) {
      nextErrors.hours = '工时需在 0.5–24 小时之间';
    }

    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.department || nextErrors.hours) return;

    onSave({
      name: nextName,
      department: nextDept,
      group,
      hours: Math.round(hoursNumber * 100) / 100,
      color,
    });
  }

  return (
    <Modal onClose={onClose} labelledBy="position-modal-title" className="modal--form">
      <div className="modal-head">
        <div className="head-icon head-icon--position" aria-hidden="true">
          <span className={`group-letter group-letter--lg group-letter--${group}`}>{group}</span>
        </div>
        <div className="modal-heading">
          <h2 id="position-modal-title">{isEdit ? '编辑岗位' : '添加岗位'}</h2>
          <p>
            {isEdit && position
              ? `${getPositionLabel(position)} · ${position.department}，修改后统计会实时更新。`
              : '岗位名称无需输入 A / B，选择班次组后会自动显示在名称后。'}
          </p>
        </div>
        <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="关闭">
          <X size={17} />
        </button>
      </div>

      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor={nameId}>
            岗位名称 <em aria-hidden="true">*</em>
          </label>
          <input
            id={nameId}
            className={`input ${errors.name ? 'has-error' : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="例如：打包岗、收银岗"
            maxLength={12}
            autoComplete="off"
            data-autofocus
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? `${nameId}-error` : undefined}
          />
          {errors.name && (
            <p className="field-error" id={`${nameId}-error`}>
              {errors.name}
            </p>
          )}
        </div>

        <div className="field">
          <span className="field-label">
            所属部门 <em aria-hidden="true">*</em>
          </span>
          <div className="dept-chips" role="group" aria-label="所属部门">
            {deptOptions.map((department) => (
              <button
                key={department}
                type="button"
                className={`dept-chip ${deptSel === department ? 'is-active' : ''}`}
                aria-pressed={deptSel === department}
                onClick={() => {
                  setDeptSel(department);
                  if (errors.department) setErrors((prev) => ({ ...prev, department: undefined }));
                }}
              >
                {department}
              </button>
            ))}
            <button
              type="button"
              className={`dept-chip dept-chip--new ${deptSel === NEW_DEPT ? 'is-active' : ''}`}
              aria-pressed={deptSel === NEW_DEPT}
              onClick={() => setDeptSel(NEW_DEPT)}
            >
              <Plus size={12} />
              新建部门
            </button>
          </div>
          {deptSel === NEW_DEPT && (
            <input
              id={newDeptId}
              className={`input dept-new-input ${errors.department ? 'has-error' : ''}`}
              value={newDept}
              onChange={(event) => {
                setNewDept(event.target.value);
                if (errors.department) setErrors((prev) => ({ ...prev, department: undefined }));
              }}
              placeholder="输入新部门名称，例如：外卖组"
              maxLength={12}
              autoComplete="off"
              aria-label="新部门名称"
              aria-invalid={Boolean(errors.department)}
            />
          )}
          {errors.department && <p className="field-error">{errors.department}</p>}
        </div>

        <div className="field">
          <span className="field-label">
            班次组 <em aria-hidden="true">*</em>
          </span>
          <div className="group-options" role="radiogroup" aria-label="班次组">
            {(['A', 'B'] as const).map((item) => {
              const meta = GROUP_META[item];
              const active = group === item;
              return (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`group-option group-option--${item} ${active ? 'is-active' : ''}`}
                  onClick={() => changeGroup(item)}
                >
                  <span className="group-option-letter">{item}</span>
                  <span className="group-option-text">
                    <strong>{meta.label}</strong>
                    <small>{meta.description}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="field-row">
          <div className="field hours-field">
            <label htmlFor={hoursId}>默认工时</label>
            <div className={`input-suffix ${errors.hours ? 'has-error' : ''}`}>
              <input
                id={hoursId}
                type="number"
                inputMode="decimal"
                min={0.5}
                max={24}
                step={0.5}
                value={hours}
                onChange={(event) => {
                  setHours(event.target.value);
                  if (errors.hours) setErrors((prev) => ({ ...prev, hours: undefined }));
                }}
                aria-invalid={Boolean(errors.hours)}
                aria-describedby={errors.hours ? `${hoursId}-error` : undefined}
              />
              <span>小时/班</span>
            </div>
            {errors.hours && (
              <p className="field-error" id={`${hoursId}-error`}>
                {errors.hours}
              </p>
            )}
          </div>

          <div className="field color-field">
            <span className="field-label">岗位颜色</span>
            <div className="color-swatches" role="group" aria-label="岗位颜色">
              {ROW_COLOR_KEYS.map((key) => {
                const theme = ROW_COLORS[key];
                const active = color === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`color-swatch ${active ? 'is-active' : ''}`}
                    style={
                      {
                        background: theme.accent,
                        '--swatch-color': theme.accent,
                      } as CSSProperties
                    }
                    aria-label={`${theme.label}色`}
                    aria-pressed={active}
                    title={theme.label}
                    onClick={() => setColor(key)}
                  >
                    {active && <Check size={14} strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
            <p className="field-hint">
              默认工时用于未设置具体时间段的班次；在班次上选择时间段后，将按实际起止时间计算。
            </p>
          </div>
        </div>

        <div className="modal-footer">
          {isEdit && onRequestDelete && (
            <button type="button" className="btn btn-danger-ghost" onClick={onRequestDelete}>
              <Trash2 size={14} />
              删除岗位
            </button>
          )}
          <div className="modal-footer-right">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              {isEdit ? '保存修改' : '添加岗位'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
