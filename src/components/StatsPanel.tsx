import { useMemo, useState, type CSSProperties } from 'react';
import {
  BriefcaseBusiness,
  CalendarCheck2,
  CalendarDays,
  CalendarX2,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Sunrise,
  Sunset,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Employee, MetricKey, Position, StatsScope } from '../types';
import {
  formatMonthDayCN,
  formatMonthLabel,
  formatShortMonthDay,
} from '../lib/date';
import {
  positionGroupKey,
  summarizeStats,
  type EmployeeMonthStats,
} from '../lib/stats';
import { Avatar } from './Avatar';

interface StatsPanelProps {
  employees: Employee[];
  positions: Position[];
  stats: Record<string, EmployeeMonthStats>;
  month: { year: number; month: number };
  currentMonth: { year: number; month: number };
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onResetMonth: () => void;
  /** 鼠标悬停统计行时，在排班表中高亮该员工；传 null 取消高亮 */
  onSpotlightEmployee: (employeeId: string | null) => void;
}

interface MetricMeta {
  label: string;
  color: string;
  soft: string;
  ink: string;
  icon: LucideIcon;
}

const METRIC_META: Record<MetricKey, MetricMeta> = {
  work: {
    label: '工作天数',
    color: '#3F78A3',
    soft: '#EAF2F9',
    ink: '#2B587A',
    icon: CalendarCheck2,
  },
  morning: {
    label: '上午班',
    color: '#3B8A61',
    soft: '#E8F4EE',
    ink: '#256346',
    icon: Sunrise,
  },
  afternoon: {
    label: '下午班',
    color: '#B88917',
    soft: '#FBF3D9',
    ink: '#76570C',
    icon: Sunset,
  },
  leave: {
    label: '请假',
    color: '#BF5448',
    soft: '#FBECE9',
    ink: '#8E382E',
    icon: CalendarX2,
  },
  position: {
    label: '岗位统计',
    color: '#7563A3',
    soft: '#F0ECF8',
    ink: '#574680',
    icon: BriefcaseBusiness,
  },
};

const METRIC_ORDER: MetricKey[] = ['work', 'morning', 'afternoon', 'leave', 'position'];

interface StatRowData {
  employee: Employee;
  stat: EmployeeMonthStats;
  label: string;
  barValue: number;
}

type PositionPeriod = 'all' | 'morning' | 'afternoon';

const PERIOD_OPTIONS: { key: PositionPeriod; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'morning', label: '上午' },
  { key: 'afternoon', label: '下午' },
];

interface PositionGroupOption {
  key: string;
  label: string;
}

/** 岗位统计只按「天」计：全部岗位时直接取工作 / 上午班 / 下午班天数 */
function getMetricDays(metric: Exclude<MetricKey, 'position'>, stat: EmployeeMonthStats): number {
  switch (metric) {
    case 'work':
      return stat.workDays;
    case 'morning':
      return stat.morningDays;
    case 'afternoon':
      return stat.afternoonDays;
    case 'leave':
      return stat.leaveDays;
  }
}

/** 取某位员工在「岗位组 + 班次范围」下的天数 */
function getPositionDays(
  stat: EmployeeMonthStats,
  groupKey: string,
  period: PositionPeriod,
): number {
  if (groupKey === 'all') {
    if (period === 'morning') return stat.morningDays;
    if (period === 'afternoon') return stat.afternoonDays;
    return stat.workDays;
  }
  const group = stat.positionGroups[groupKey];
  if (!group) return 0;
  if (period === 'morning') return group.morningDays;
  if (period === 'afternoon') return group.afternoonDays;
  return group.days;
}

function metricStyle(color: string, soft: string, ink: string): CSSProperties {
  return { '--m-color': color, '--m-soft': soft, '--m-ink': ink } as CSSProperties;
}

/**
 * 右侧数据统计：
 * - 默认统计本月、全部正式工
 * - 可切换统计范围（正式工 / 全部员工）与月份
 * - 可切换统计指标：工作天数、上午班、下午班、请假、岗位统计
 * - 岗位统计只统计天数，可按岗位组（A/B 行合并）+ 全部 / 上午 / 下午筛选，默认全部
 * - 可按员工勾选统计对象
 */
export function StatsPanel({
  employees,
  positions,
  stats,
  month,
  currentMonth,
  onPrevMonth,
  onNextMonth,
  onResetMonth,
  onSpotlightEmployee,
}: StatsPanelProps) {
  const [scope, setScope] = useState<StatsScope>('formal');
  const [activeMetric, setActiveMetric] = useState<MetricKey>('work');
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedPositionGroup, setSelectedPositionGroup] = useState('all');
  const [positionPeriod, setPositionPeriod] = useState<PositionPeriod>('all');

  /** 可选岗位：按「部门 + 岗位名称」合并同名 A/B 行，例如 收银岗A / 收银岗B 合并为 收银岗 */
  const positionGroups = useMemo<PositionGroupOption[]>(() => {
    const departmentsByName = new Map<string, Set<string>>();
    for (const position of positions) {
      const departments = departmentsByName.get(position.name) ?? new Set<string>();
      departments.add(position.department);
      departmentsByName.set(position.name, departments);
    }
    const seen = new Set<string>();
    const groups: PositionGroupOption[] = [];
    for (const position of positions) {
      const key = positionGroupKey(position);
      if (seen.has(key)) continue;
      seen.add(key);
      const duplicatedName = (departmentsByName.get(position.name)?.size ?? 0) > 1;
      groups.push({
        key,
        label: duplicatedName ? `${position.name} · ${position.department}` : position.name,
      });
    }
    return groups;
  }, [positions]);

  const formalEmployees = useMemo(
    () => employees.filter((employee) => employee.type === 'formal'),
    [employees],
  );
  const tempEmployees = useMemo(
    () => employees.filter((employee) => employee.type === 'temp'),
    [employees],
  );
  const candidates = scope === 'formal' ? formalEmployees : [...formalEmployees, ...tempEmployees];
  const selected = candidates.filter((employee) => !excludedIds.has(employee.id));
  const selectedStats = selected
    .map((employee) => stats[employee.id])
    .filter((item): item is EmployeeMonthStats => Boolean(item));
  const summary = summarizeStats(selectedStats);

  // 如果原先选中的岗位组被删掉了，自动回到「全部岗位」
  const activeGroupKey =
    selectedPositionGroup === 'all' ||
    positionGroups.some((group) => group.key === selectedPositionGroup)
      ? selectedPositionGroup
      : 'all';
  const isCurrentMonth =
    month.year === currentMonth.year && month.month === currentMonth.month;

  const selectedCount = selected.length;
  const filterLabel =
    candidates.length === 0
      ? '暂无可统计员工'
      : selectedCount === candidates.length
        ? `全部${scope === 'formal' ? '正式工' : '员工'} · ${candidates.length}人`
        : selectedCount === 0
          ? '未选择员工'
          : `已选 ${selectedCount} / ${candidates.length} 人`;

  function toggleEmployee(employeeId: string) {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);
      return next;
    });
  }

  function selectAllCandidates() {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      for (const employee of candidates) next.delete(employee.id);
      return next;
    });
  }

  function clearAllCandidates() {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      for (const employee of candidates) next.add(employee.id);
      return next;
    });
  }

  // 统计指标卡片的颜色统一跟随指标色
  const activeMeta = METRIC_META[activeMetric];
  const ActiveIcon = activeMeta.icon;

  const hasData = summary.totalShifts > 0 || summary.leaveDays > 0;
  const positionMissing = activeMetric === 'position' && positionGroups.length === 0;

  // 根据当前指标生成排序后的图表数据（全部只统计天数）
  let rows: StatRowData[] = [];
  let maxBar = 1;
  if (activeMetric === 'position' && positionGroups.length > 0) {
    rows = selected
      .map((employee) => {
        const stat = stats[employee.id];
        const days = getPositionDays(stat, activeGroupKey, positionPeriod);
        return { employee, stat, label: `${days}天`, barValue: days };
      })
      .sort((a, b) => b.barValue - a.barValue);
    maxBar = Math.max(1, ...rows.map((row) => row.barValue));
  } else if (activeMetric !== 'position') {
    rows = selected
      .map((employee) => {
        const stat = stats[employee.id];
        const value = getMetricDays(activeMetric, stat);
        return { employee, stat, label: `${value}天`, barValue: value };
      })
      .sort((a, b) => b.barValue - a.barValue);
    maxBar = Math.max(1, ...rows.map((row) => row.barValue));
  }

  const cardTitle =
    activeMetric === 'position'
      ? '岗位统计'
      : activeMetric === 'work'
        ? '工作天数'
        : activeMetric === 'leave'
          ? '请假天数'
          : `${activeMeta.label}天数`;
  const cardTag =
    activeMetric === 'work'
      ? '按日期去重'
      : activeMetric === 'morning'
        ? 'A 组岗位'
        : activeMetric === 'afternoon'
          ? 'B 组岗位'
          : activeMetric === 'leave'
            ? `共 ${summary.leaveDays} 天`
            : '按天统计';

  const scopeEmpty =
    candidates.length === 0 ? (
      <div className="stats-empty">
        <span className="stats-empty-icon" aria-hidden="true">
          <Users size={22} />
        </span>
        <h3>{scope === 'formal' ? '暂无正式工' : '还没有员工'}</h3>
        <p>
          {scope === 'formal'
            ? '添加正式工并完成排班后，这里会自动生成统计；也可以切换到「全部」查看零时工。'
            : '点击左侧表格标题旁的 ＋ 添加员工，再开始排班。'}
        </p>
        {scope === 'formal' && tempEmployees.length > 0 && (
          <button type="button" className="btn btn-soft" onClick={() => setScope('all')}>
            查看全部员工
          </button>
        )}
      </div>
    ) : null;

  return (
    <aside className="panel stats-panel" aria-label="数据统计">
      <header className="stats-head">
        <div className="head-icon head-icon--stats" aria-hidden="true">
          <ChartColumn size={19} />
        </div>
        <h2>数据统计</h2>
        <div className="scope-toggle" role="group" aria-label="统计范围">
          <button
            type="button"
            className={scope === 'formal' ? 'is-active' : ''}
            aria-pressed={scope === 'formal'}
            onClick={() => setScope('formal')}
          >
            正式工
          </button>
          <button
            type="button"
            className={scope === 'all' ? 'is-active' : ''}
            aria-pressed={scope === 'all'}
            onClick={() => setScope('all')}
          >
            全部
          </button>
        </div>
      </header>

      <div className="stats-scroll">
        <div className="month-bar" aria-label="统计月份">
          <button type="button" className="month-arrow" onClick={onPrevMonth} aria-label="上个月" title="上个月">
            <ChevronLeft size={17} />
          </button>
          <div className="month-label">
            <CalendarDays size={14} aria-hidden="true" />
            <span>{formatMonthLabel(month)}</span>
          </div>
          <button type="button" className="month-arrow" onClick={onNextMonth} aria-label="下个月" title="下个月">
            <ChevronRight size={17} />
          </button>
          <button
            type="button"
            className="month-reset"
            onClick={onResetMonth}
            disabled={isCurrentMonth}
            title="回到本月"
          >
            本月
          </button>
        </div>

        {scopeEmpty}

        {candidates.length > 0 && (
          <>
            <div className="stats-control">
              <div className="section-label">统计指标</div>
              <div className="metric-tabs" role="group" aria-label="统计指标">
                {METRIC_ORDER.map((key) => {
                  const meta = METRIC_META[key];
                  const active = activeMetric === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`metric-tab metric-tab--${key} ${active ? 'is-active' : ''}`}
                      style={metricStyle(meta.color, meta.soft, meta.ink)}
                      aria-pressed={active}
                      onClick={() => setActiveMetric(key)}
                    >
                      <span className="metric-dot" aria-hidden="true" />
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="stats-control employee-filter">
              <div className="section-label">统计对象</div>
              <button
                type="button"
                className={`filter-trigger ${filterOpen ? 'is-open' : ''}`}
                aria-expanded={filterOpen}
                aria-controls="employee-filter-panel"
                onClick={() => setFilterOpen((open) => !open)}
              >
                <Users size={14} aria-hidden="true" />
                <span className="filter-trigger-label">{filterLabel}</span>
                <ChevronDown size={15} className="filter-chevron" aria-hidden="true" />
              </button>

              {filterOpen && (
                <div className="filter-panel" id="employee-filter-panel">
                  <div className="filter-panel-head">
                    <span>勾选要统计的员工</span>
                    <div className="filter-panel-actions">
                      <button type="button" onClick={selectAllCandidates}>
                        全选
                      </button>
                      <i aria-hidden="true">·</i>
                      <button type="button" onClick={clearAllCandidates}>
                        清空
                      </button>
                    </div>
                  </div>
                  <div className="filter-list">
                    {candidates.map((employee) => {
                      const checked = !excludedIds.has(employee.id);
                      return (
                        <label
                          key={employee.id}
                          className={`filter-option ${checked ? 'is-checked' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEmployee(employee.id)}
                          />
                          <Avatar name={employee.name} size={24} />
                          <span className="filter-option-name">{employee.name}</span>
                          {scope === 'all' && (
                            <span className={`type-pill type-pill--${employee.type}`}>
                              {employee.type === 'formal' ? '正式' : '零时'}
                            </span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {selected.length === 0 ? (
              <div className="stats-empty">
                <span className="stats-empty-icon" aria-hidden="true">
                  <Users size={22} />
                </span>
                <h3>未选择统计对象</h3>
                <p>请至少勾选一位员工，查看 ta 在本月的排班统计。</p>
                <button type="button" className="btn btn-soft" onClick={selectAllCandidates}>
                  全选{scope === 'formal' ? '正式工' : '员工'}
                </button>
              </div>
            ) : !hasData ? (
              <div className="stats-empty">
                <span className="stats-empty-icon" aria-hidden="true">
                  <ChartColumn size={22} />
                </span>
                <h3>本月还没有记录</h3>
                <p>
                  在排班表中拖入员工，或登记请假后，这里会自动生成{formatMonthLabel(month)}的统计。
                </p>
              </div>
            ) : (
              <>
                <div className="stats-overview" aria-label="所选员工本月汇总">
                  <div className="overview-item">
                    <span>合计班次</span>
                    <strong>
                      {summary.totalShifts}
                      <small>班</small>
                    </strong>
                  </div>
                  <span className="overview-divider" aria-hidden="true" />
                  <div className="overview-item">
                    <span>请假合计</span>
                    <strong>
                      {summary.leaveDays}
                      <small>天</small>
                    </strong>
                  </div>
                </div>

                {summary.totalShifts === 0 && activeMetric !== 'leave' && (
                  <p className="stats-soft-hint">
                    <Info size={13} aria-hidden="true" />
                    所选员工本月暂无排班，可切换查看「请假」统计。
                  </p>
                )}

                {positionMissing ? (
                  <div className="stats-empty stats-empty--compact">
                    <span className="stats-empty-icon" aria-hidden="true">
                      <BriefcaseBusiness size={22} />
                    </span>
                    <h3>还没有岗位</h3>
                    <p>请先在中间的排班表中添加岗位，再查看岗位维度的天数统计。</p>
                  </div>
                ) : (
                  <section
                    key={`${activeMetric}:${activeGroupKey}:${positionPeriod}`}
                    className="stat-card"
                    style={metricStyle(activeMeta.color, activeMeta.soft, activeMeta.ink)}
                    aria-label={`${cardTitle}统计图`}
                  >
                    <div className="stat-card-head">
                      <span className="stat-card-icon" aria-hidden="true">
                        <ActiveIcon size={15} />
                      </span>
                      <h3>{cardTitle}</h3>
                      <span className="stat-tag">{cardTag}</span>
                    </div>

                    {activeMetric === 'position' && positionGroups.length > 0 && (
                      <div className="position-picker">
                        <div className="position-control-row">
                          <div className="select-wrap">
                            <select
                              id="stat-position-select"
                              aria-label="选择岗位"
                              value={activeGroupKey}
                              onChange={(event) => setSelectedPositionGroup(event.target.value)}
                            >
                              <option value="all">全部岗位</option>
                              {positionGroups.map((group) => (
                                <option key={group.key} value={group.key}>
                                  {group.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown size={14} aria-hidden="true" />
                          </div>
                          <div className="period-toggle" role="group" aria-label="班次范围">
                            {PERIOD_OPTIONS.map((option) => (
                              <button
                                key={option.key}
                                type="button"
                                className={positionPeriod === option.key ? 'is-active' : ''}
                                aria-pressed={positionPeriod === option.key}
                                onClick={() => setPositionPeriod(option.key)}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="stat-rows">
                      {rows.map(({ employee, stat, label, barValue }) => {
                        const percent =
                          barValue > 0 ? Math.max(4, Math.round((barValue / maxBar) * 100)) : 0;
                        const leaveDates =
                          activeMetric === 'leave' ? stat.leaveDates : undefined;
                        return (
                          <div
                            className="stat-row"
                            key={employee.id}
                            onMouseEnter={() => onSpotlightEmployee(employee.id)}
                            onMouseLeave={() => onSpotlightEmployee(null)}
                          >
                            <div className="stat-person">
                              <Avatar name={employee.name} size={22} />
                              <span
                                className="stat-name"
                                title={employee.name}
                              >
                                {employee.name}
                              </span>
                            </div>
                            <div className="stat-track" aria-hidden="true">
                              <span className="stat-bar" style={{ width: `${percent}%` }} />
                            </div>
                            <span className="stat-value">{label}</span>
                            {leaveDates && leaveDates.length > 0 && (
                              <div
                                className="leave-dates"
                                title={leaveDates
                                  .map((date) => formatMonthDayCN(date))
                                  .join('、')}
                              >
                                {leaveDates.map((date) => (
                                  <span className="leave-date-pill" key={date}>
                                    {formatShortMonthDay(date)}
                                    <i>R</i>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                <p className="stats-note">
                  工作天数按实际出勤日期去重，同一天上 A、B 两班只计 1 天；上午班 / 下午班按岗位所属班次组统计；岗位统计按「部门 + 岗位名称」合并同名 A/B 行，再按所选班次范围统计天数；请假以登记日期为准。
                </p>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
