import { useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, Clock3, RotateCcw, X } from 'lucide-react';
import type { Assignment, Employee, Position, ShiftGroup } from '../types';
import { GROUP_META, getPositionLabel } from '../data/colors';
import { formatMonthDayCN, weekdayOfISO } from '../lib/date';
import { formatHours } from '../lib/stats';
import { formatClock, parseTimeRange } from '../lib/time';
import { Avatar } from './Avatar';
import { Modal } from './Modal';

interface AssignmentModalProps {
  employee: Employee;
  position: Position;
  date: string;
  assignment: Assignment;
  onClose: () => void;
  onSave: (time: string | undefined) => void;
}

const STEP_MINUTES = 15;
const DAY_MINUTES = 24 * 60;

/** 开始时间：0:00 – 23:45；结束时间：0:15 – 24:00，每 15 分钟一档 */
const START_OPTIONS = Array.from({ length: DAY_MINUTES / STEP_MINUTES }, (_, index) =>
  formatClock(index * STEP_MINUTES),
);
const END_OPTIONS = Array.from({ length: DAY_MINUTES / STEP_MINUTES }, (_, index) =>
  formatClock((index + 1) * STEP_MINUTES),
);

/** 常用门店班次，点击即可套用 */
const PRESET_RANGES: Record<ShiftGroup, string[]> = {
  A: ['6:30-10:30', '7:00-13:00', '7:00-14:00', '9:00-14:00', '9:30-14:30', '10:30-14:30'],
  B: ['14:00-17:00', '16:00-20:00', '17:00-20:00', '18:00-22:00'],
};

function clockToMinutes(clock: string): number {
  const [hour, minute] = clock.split(':').map(Number);
  return hour * 60 + (minute || 0);
}

function withExtraOption(options: string[], extra: string): string[] {
  if (!extra || options.includes(extra)) return options;
  return [...options, extra].sort((a, b) => clockToMinutes(a) - clockToMinutes(b));
}

function splitTime(time: string | undefined): { start: string; end: string } {
  if (!time) return { start: '', end: '' };
  const parsed = parseTimeRange(time);
  if (!parsed) return { start: '', end: '' };
  const [start, end] = parsed.text.split('-');
  return { start: start ?? '', end: end ?? '' };
}

/**
 * 点击班次卡片后打开：通过快捷时间段或开始 / 结束时间下拉框直接选择，
 * 不再需要手动输入时间文本；留空则使用岗位默认工时。
 */
export function AssignmentModal({
  employee,
  position,
  date,
  assignment,
  onClose,
  onSave,
}: AssignmentModalProps) {
  const initial = useMemo(() => splitTime(assignment.time), [assignment.time]);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [error, setError] = useState<string | undefined>(undefined);
  const helperId = useId();

  const startOptions = useMemo(() => withExtraOption(START_OPTIONS, initial.start), [initial.start]);
  const endOptions = useMemo(() => withExtraOption(END_OPTIONS, initial.end), [initial.end]);

  const presets = PRESET_RANGES[position.group];
  const hasDefault = start === '' && end === '';
  const bothSelected = start !== '' && end !== '';
  const parsed = bothSelected ? parseTimeRange(`${start}-${end}`) : null;
  const invalidRange = bothSelected && !parsed;
  const issue = error ?? (invalidRange ? '结束时间必须晚于开始时间' : undefined);

  function choosePreset(preset: string) {
    const [presetStart, presetEnd] = preset.split('-');
    setStart(presetStart);
    setEnd(presetEnd);
    setError(undefined);
  }

  function usePositionDefault() {
    setStart('');
    setEnd('');
    setError(undefined);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hasDefault) {
      onSave(undefined);
      return;
    }
    if (!bothSelected) {
      setError('请选择开始时间和结束时间，或点击「岗位默认」使用默认工时。');
      return;
    }
    if (!parsed) {
      setError('结束时间必须晚于开始时间，请重新选择。');
      return;
    }
    onSave(parsed.text);
  }

  let preview: ReactNode;
  if (hasDefault) {
    preview = (
      <span>
        按岗位默认工时 <strong>{formatHours(position.hours)} 小时</strong> 计算
      </span>
    );
  } else if (parsed) {
    preview = (
      <span>
        <strong>{parsed.text}</strong>，计 <strong>{formatHours(parsed.hours)} 小时</strong>
      </span>
    );
  } else if (invalidRange) {
    preview = <span>结束时间必须晚于开始时间</span>;
  } else {
    preview = <span>请选择{start === '' ? '开始' : '结束'}时间</span>;
  }

  return (
    <Modal onClose={onClose} labelledBy="assignment-modal-title" className="modal--form modal--narrow">
      <div className="modal-head">
        <div className="head-icon head-icon--time" aria-hidden="true">
          <Clock3 size={18} />
        </div>
        <div className="modal-heading">
          <h2 id="assignment-modal-title">班次时间</h2>
          <p>点选快捷时间段，或直接选择开始与结束时间；不设置则按岗位默认工时。</p>
        </div>
        <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="关闭">
          <X size={17} />
        </button>
      </div>

      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <div className="assignment-context">
          <Avatar name={employee.name} size={34} />
          <div className="assignment-context-main">
            <strong>{employee.name}</strong>
            <span>
              {position.department} · {getPositionLabel(position)} · {GROUP_META[position.group].label}
            </span>
          </div>
          <span className="assignment-date">
            {weekdayOfISO(date)} {formatMonthDayCN(date)}
          </span>
        </div>

        <div className="field">
          <span className="field-label">快捷时间段</span>
          <div className="preset-chips" role="group" aria-label="快捷时间段">
            {presets.map((preset) => {
              const active = Boolean(parsed && parsed.text === preset);
              return (
                <button
                  key={preset}
                  type="button"
                  className={`preset-chip ${active ? 'is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => choosePreset(preset)}
                >
                  {preset}
                </button>
              );
            })}
            <button
              type="button"
              className={`preset-chip preset-chip--reset ${hasDefault ? 'is-active' : ''}`}
              aria-pressed={hasDefault}
              onClick={usePositionDefault}
              title={`不设置具体时间段，按岗位默认 ${formatHours(position.hours)} 小时计算`}
            >
              <RotateCcw size={12} aria-hidden="true" />
              岗位默认
            </button>
          </div>
        </div>

        <div className="field">
          <span className="field-label">或直接选择时间</span>
          <div className="time-pickers">
            <div className="time-select-wrap">
              <select
                aria-label="开始时间"
                className={start === '' ? 'is-empty' : undefined}
                value={start}
                data-autofocus
                aria-describedby={helperId}
                onChange={(event) => {
                  setStart(event.target.value);
                  setError(undefined);
                }}
              >
                <option value="">开始时间</option>
                {startOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </div>
            <span className="time-dash" aria-hidden="true">
              至
            </span>
            <div className="time-select-wrap">
              <select
                aria-label="结束时间"
                className={end === '' ? 'is-empty' : undefined}
                value={end}
                aria-describedby={helperId}
                onChange={(event) => {
                  setEnd(event.target.value);
                  setError(undefined);
                }}
              >
                <option value="">结束时间</option>
                {endOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </div>
          </div>
          <p className="field-hint" id={helperId}>
            每 15 分钟一档，可上下滚动选择；两个都留空时按岗位默认工时{' '}
            {formatHours(position.hours)} 小时计算。
          </p>
          {issue && (
            <p className="field-error" role="alert">
              {issue}
            </p>
          )}
        </div>

        <div
          className={`time-preview ${invalidRange || error ? 'is-invalid' : ''} ${
            !hasDefault && !parsed ? 'is-pending' : ''
          }`}
          aria-live="polite"
        >
          <Clock3 size={15} aria-hidden="true" />
          {preview}
        </div>

        <div className="modal-footer">
          <div className="modal-footer-right">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              保存
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
