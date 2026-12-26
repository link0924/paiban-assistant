import { TriangleAlert } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

/** 二次确认弹窗：用于删除员工/岗位、清空排班等不可撤销操作 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = '取消',
  tone = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal onClose={onCancel} labelledBy="confirm-dialog-title" className="modal--confirm">
      <div className="confirm-body">
        <span className={`confirm-icon confirm-icon--${tone}`} aria-hidden="true">
          <TriangleAlert size={21} />
        </span>
        <h2 id="confirm-dialog-title">{title}</h2>
        <p>{description}</p>
      </div>
      <div className="modal-footer confirm-footer">
        <button type="button" className="btn btn-secondary" onClick={onCancel} data-autofocus>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
