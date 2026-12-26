import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.paiban.assistant',
  appName: '排班助手',
  webDir: 'dist',
  server: {
    // 固定使用 https://localhost 作为本地来源，保证 localStorage 中的排班数据在升级安装后仍然保留
    androidScheme: 'https',
  },
  plugins: {
    SystemBars: {
      // 界面始终是浅色纸感底：强制状态栏 / 导航栏使用深色图标，避免平板开启深色模式后白色图标看不清
      style: 'LIGHT',
      // 由原生层给 WebView 留出状态栏 / 导航栏 / 键盘区域
      insetsHandling: 'native',
    },
  },
};

export default config;
