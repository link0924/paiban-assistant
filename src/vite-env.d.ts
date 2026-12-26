/// <reference types="vite/client" />

/** 仅用于本机构建时注入初始员工名单（来自本机 .env.local，不提交到仓库） */
interface ImportMetaEnv {
  readonly VITE_FORMAL_NAMES?: string;
  readonly VITE_TEMP_NAMES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
