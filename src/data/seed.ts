import type { AppData, Employee, Position } from '../types';

const EMP_CREATED_BASE = 1_700_000_000_000;
const POS_CREATED_BASE = 1_700_100_000_000;

/**
 * 初始员工：仓库与在线版本只使用通用占位姓名，不包含任何真实门店员工信息。
 *
 * 如果需要给本机分发的安装包预置真实名单，可以在本机项目目录的 `.env.local`
 * （已在 .gitignore 中忽略，不会提交到仓库，也不会被在线构建读取）里设置：
 *   VITE_FORMAL_NAMES=姓名1,姓名2,...
 *   VITE_TEMP_NAMES=姓名1,姓名2,...
 * 环境变量只在当前电脑构建时写入产物；GitHub Actions 构建在线版时没有这个文件。
 */
const DEFAULT_FORMAL_NAMES = ['张丽', '王芳', '李娜', '刘洋'];
const DEFAULT_TEMP_NAMES = ['小陈', '小周'];

function parseNames(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(/[,，\n]/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function buildSeedEmployees(): Employee[] {
  const formalFromEnv = parseNames(import.meta.env.VITE_FORMAL_NAMES);
  const tempFromEnv = parseNames(import.meta.env.VITE_TEMP_NAMES);
  const formalNames = formalFromEnv.length > 0 ? formalFromEnv : DEFAULT_FORMAL_NAMES;
  const tempNames = tempFromEnv.length > 0 ? tempFromEnv : DEFAULT_TEMP_NAMES;

  let index = 0;
  const create = (name: string, type: Employee['type']): Employee => {
    index += 1;
    return { id: `emp-${index}`, name, type, createdAt: EMP_CREATED_BASE + index };
  };

  return [
    ...formalNames.map((name) => create(name, 'formal')),
    ...tempNames.map((name) => create(name, 'temp')),
  ];
}

export const SEED_EMPLOYEES: Employee[] = buildSeedEmployees();

/**
 * 初始岗位与部门：餐饮门店通用岗位结构（管理组 / 前厅 / 后厨）。
 * A = 上午班（绿色行），B = 下午班（黄色行）。
 */
export const SEED_POSITIONS: Position[] = [
  { id: 'pos-zhiban-A', name: '值班', department: '管理组', group: 'A', hours: 8, color: 'emerald', createdAt: POS_CREATED_BASE + 1 },
  { id: 'pos-zhiban-B', name: '值班', department: '管理组', group: 'B', hours: 8, color: 'amber', createdAt: POS_CREATED_BASE + 2 },

  { id: 'pos-dabao-A', name: '打包岗', department: '前厅', group: 'A', hours: 6, color: 'emerald', createdAt: POS_CREATED_BASE + 3 },
  { id: 'pos-shouyin-A', name: '收银岗', department: '前厅', group: 'A', hours: 6, color: 'emerald', createdAt: POS_CREATED_BASE + 4 },
  { id: 'pos-fuwu-A', name: '服务岗', department: '前厅', group: 'A', hours: 6, color: 'emerald', createdAt: POS_CREATED_BASE + 5 },
  { id: 'pos-peican-A', name: '配餐岗', department: '前厅', group: 'A', hours: 4, color: 'emerald', createdAt: POS_CREATED_BASE + 6 },
  { id: 'pos-dabao-B', name: '打包岗', department: '前厅', group: 'B', hours: 4, color: 'amber', createdAt: POS_CREATED_BASE + 7 },
  { id: 'pos-shouyin-B', name: '收银岗', department: '前厅', group: 'B', hours: 4, color: 'amber', createdAt: POS_CREATED_BASE + 8 },
  { id: 'pos-fuwu-B', name: '服务岗', department: '前厅', group: 'B', hours: 3, color: 'amber', createdAt: POS_CREATED_BASE + 9 },

  { id: 'pos-xiamian-A', name: '下面岗', department: '后厨', group: 'A', hours: 6, color: 'emerald', createdAt: POS_CREATED_BASE + 10 },
  { id: 'pos-chaocai-A', name: '炒菜岗', department: '后厨', group: 'A', hours: 6, color: 'emerald', createdAt: POS_CREATED_BASE + 11 },
  { id: 'pos-zhengcai-A', name: '蒸菜岗', department: '后厨', group: 'A', hours: 6, color: 'emerald', createdAt: POS_CREATED_BASE + 12 },
  { id: 'pos-mifan-A', name: '米饭岗', department: '后厨', group: 'A', hours: 5, color: 'emerald', createdAt: POS_CREATED_BASE + 13 },
  { id: 'pos-chaocai-B', name: '炒菜岗', department: '后厨', group: 'B', hours: 4, color: 'amber', createdAt: POS_CREATED_BASE + 14 },
  { id: 'pos-zhengcai-B', name: '蒸菜岗', department: '后厨', group: 'B', hours: 4, color: 'amber', createdAt: POS_CREATED_BASE + 15 },
];

export const SEED_DEPARTMENTS = ['管理组', '前厅', '后厨'];

/** 第一次打开时的初始数据：员工、岗位已按通用占位建好，排班与请假为空 */
export function createInitialData(): AppData {
  return {
    version: 1,
    employees: SEED_EMPLOYEES.map((employee) => ({ ...employee })),
    positions: SEED_POSITIONS.map((position) => ({ ...position })),
    departments: [...SEED_DEPARTMENTS],
    schedules: {},
    leaves: [],
  };
}
