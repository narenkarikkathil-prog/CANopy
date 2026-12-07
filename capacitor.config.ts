import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.canopy.obd',
  appName: 'CANopy',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#FAF9F6',
  },
};

export default config;
