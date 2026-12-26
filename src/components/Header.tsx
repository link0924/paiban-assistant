import { CalendarDays, CalendarRange, CheckCircle2 } from 'lucide-react';
import { formatDateChip } from '../lib/date';

export function Header({ today }: { today: Date }) {
  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <CalendarRange size={21} strokeWidth={2.2} />
        </div>
        <div className="brand-copy">
          <h1>排班助手</h1>
          <p>拖拽排班 · 请假登记 · 自动统计</p>
        </div>
      </div>
      <div className="header-meta">
        <span className="today-chip">
          <CalendarDays size={14} aria-hidden="true" />
          {formatDateChip(today)}
        </span>
        <span className="save-chip">
          <CheckCircle2 size={14} aria-hidden="true" />
          已自动保存至本机
        </span>
      </div>
    </header>
  );
}
