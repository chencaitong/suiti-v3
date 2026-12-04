import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.suiti.anatomy.v3',
  appName: '随题',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#f6f7f5',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
