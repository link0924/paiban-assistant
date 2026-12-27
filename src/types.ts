export type EmploymentType = 'formal' | 'temp';

/** 岗位班次组：A = 上午班（绿色），B = 下午班（黄色） */
export type ShiftGroup = 'A' | 'B';

export type RowColorKey =
  | 'emerald'
  | 'amber'
  | 'sky'
  | 'lilac'
  | 'rose'
  | 'olive'
  | 'teal'
  | 'sand';

export interface Employee {
  id: string;
  name: string;
  type: EmploymentType;
  createdAt: number;
}

export interface Position {
  id: string;
  /** 岗位名称，不含 A/B 后缀，例如：打包岗 */
  name: string;
  department: string;
  group: ShiftGroup;
  /** 未设置具体时间段时，每个班次按此工时计算 */
  hours: number;
  color: RowColorKey;
  createdAt: number;
}

export interface Assignment {
  employeeId: string;
  /** 可选的具体时间段，格式如 6:30-10:30；留空时使用岗位默认工时 */
  time?: string;
  /** 是否提前到店：为 true 时界面与导出 Excel 中员工名字显示为白色 */
  early?: boolean;
}

/** 某一周的排班：键为 `${positionId}|${dateISO}` */
export type WeekSchedule = Record<string, Assignment>;

/** 全部周排班：键为周一日期 YYYY-MM-DD */
export type ScheduleStore = Record<string, WeekSchedule>;

export interface LeaveRecord {
  id: string;
  employeeId: string;
  /** 请假日期 YYYY-MM-DD */
  date: string;
}

export interface AppData {
  version: 1;
  employees: Employee[];
  positions: Position[];
  departments: string[];
  schedules: ScheduleStore;
  leaves: LeaveRecord[];
}

export type StatsScope = 'formal' | 'all';

export type MetricKey = 'work' | 'morning' | 'afternoon' | 'leave' | 'position';

/** 一次拖拽的来源：左侧员工表，或排班表里的某个班次 */
export type DragPayload =
  | { kind: 'pool'; employeeId: string; fromType: EmploymentType }
  | {
      kind: 'cell';
      employeeId: string;
      fromPositionId: string;
      fromDate: string;
      weekKey: string;
    };

/**
 * 「复制填充」的剪贴板内容：复制一个班次（含时间段、提前到店标记）或一位员工（只复制姓名），
 * 然后连续点击格子粘贴，或一键填满整行 / 整列。
 */
export interface FillClipboard {
  employeeId: string;
  time?: string;
  early?: boolean;
  /** 模板来源：排班卡片或左侧员工表 */
  from: 'card' | 'pool';
  /** 复制来源或最近一次粘贴的格子；用于「填满整行 / 整列」的定位 */
  anchor: { positionId: string; date: string } | null;
}
