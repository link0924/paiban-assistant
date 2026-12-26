import { useId, useState, type FormEvent } from 'react';
import { BriefcaseBusiness, Clock3, Trash2, X } from 'lucide-react';
import type { Employee, EmploymentType } from '../types';
import { Modal } from './Modal';

interface EmployeeModalProps {
  mode: 'add' | 'edit';
  employmentType: EmploymentType;
  employee?: Employee;
  onClose: () => void;
  onSave: (values: { name: string }) => void;
  onRequestDelete?: () => void;
}

/** 添加 / 编辑员工弹窗；只需要填写姓名 */
export function EmployeeModal({
  mode,
  employmentType,
  employee,
  onClose,
  onSave,
  onRequestDelete,
}: EmployeeModalProps) {
  const [name, setName] = useState(employee?.name ?? '');
  const [error, setError] = useState<string | undefined>(undefined);
  const nameId = useId();
  const isEdit = mode === 'edit' && Boolean(employee);
  const type = employee?.type ?? employmentType;
  const typeLabel = type === 'formal' ? '正式工' : '零时工';
  const title = isEdit ? '编辑员工' : `添加${typeLabel}`;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = name.trim();
    if (!nextName) {
      setError('请输入员工姓名');
      return;
    }
    onSave({ name: nextName });
  }

  return (
    <Modal onClose={onClose} labelledBy="employee-modal-title" className="modal--form modal--narrow">
      <div className="modal-head">
        <div className={`head-icon pool-icon--${type}`} aria-hidden="true">
          {type === 'formal' ? <BriefcaseBusiness size={18} /> : <Clock3 size={18} />}
        </div>
        <div className="modal-heading">
          <h2 id="employee-modal-title">{title}</h2>
          <p>
            {isEdit
              ? '修改员工姓名；用工类型可在左侧拖动卡片切换。'
              : `新成员将加入左侧「${typeLabel}」表，可随时拖动调整。`}
          </p>
        </div>
        <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="关闭">
          <X size={17} />
        </button>
      </div>

      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor={nameId}>
            姓名 <em aria-hidden="true">*</em>
          </label>
          <input
            id={nameId}
            className={`input ${error ? 'has-error' : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(undefined);
            }}
            placeholder="例如：陈晓雯"
            maxLength={16}
            autoComplete="off"
            data-autofocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${nameId}-error` : undefined}
          />
          {error && (
            <p className="field-error" id={`${nameId}-error`} role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="modal-footer">
          {isEdit && onRequestDelete && (
            <button type="button" className="btn btn-danger-ghost" onClick={onRequestDelete}>
              <Trash2 size={14} />
              删除员工
            </button>
          )}
          <div className="modal-footer-right">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              {isEdit ? '保存修改' : '添加员工'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
