import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.sch.smam18.sipena',
  appName: 'SIPENA SMAM 18',
  webDir: 'out',
  server: {
    url: 'https://sipena-smam18.vercel.app',
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
