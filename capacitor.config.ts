import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.avengersdoomsday.game',
  appName: 'AVENGERS: DOOMSDAY',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#020617',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
