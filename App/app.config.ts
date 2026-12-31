import type { ExpoConfig } from 'expo/config';

/**
 * What differs per owner or build comes from the environment (see README):
 *   APP_ID                 the app's id in both stores, once chosen it can never change
 *   EAS_PROJECT_ID         made by `eas init`; notifications need it
 *   EXPO_PUBLIC_API_URL    the address of the DeepWork API
 *   EXPO_PUBLIC_SITE_URL   the website; its "get the app" links then open the app when it is installed
 *   GOOGLE_SERVICES_JSON   path of the Firebase file Android notifications need
 */
const id = process.env.APP_ID || 'com.deepwork.client';
const project = process.env.EAS_PROJECT_ID;
const site = (process.env.EXPO_PUBLIC_SITE_URL || '').replace(/^https:\/\//, '').replace(/\/.*$/, '');
// a build for the stores or for testers that does not know the API could never sign anyone in
const build = process.env.EAS_BUILD_PROFILE;
if (build && build !== 'development' && !/^https:\/\//.test(process.env.EXPO_PUBLIC_API_URL || '')) {
  throw new Error('Set EXPO_PUBLIC_API_URL to the https address of the DeepWork API before building the app (see App/README.md).');
}
const microphone = 'Fin listens while you are on a call. The microphone is off the rest of the time.';

const config: ExpoConfig = {
  name: 'DeepWork',
  slug: 'deepwork',
  scheme: 'deepwork',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  backgroundColor: '#FAF9F5',
  icon: './assets/images/icon.png',
  ios: {
    bundleIdentifier: id,
    supportsTablet: false,
    associatedDomains: site ? [`applinks:${site}`] : undefined,
    entitlements: { 'com.apple.developer.usernotifications.time-sensitive': true },
    infoPlist: { ITSAppUsesNonExemptEncryption: false },
  },
  android: {
    package: id,
    adaptiveIcon: { backgroundColor: '#1C1B19', foregroundImage: './assets/images/android-foreground.png', monochromeImage: './assets/images/android-monochrome.png' },
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON || undefined,
    intentFilters: site ? [{ action: 'VIEW', autoVerify: true, data: [{ scheme: 'https', host: site, pathPrefix: '/get-app' }], category: ['BROWSABLE', 'DEFAULT'] }] : undefined,
    // asked for by libraries, never used by this app
    blockedPermissions: ['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'],
  },
  web: { output: 'single', favicon: './assets/images/favicon.png' },
  plugins: [
    'expo-router',
    ['expo-splash-screen', { backgroundColor: '#1C1B19', image: './assets/images/splash.png', imageWidth: 130 }],
    ['expo-notifications', { icon: './assets/images/notification.png', color: '#D97757', defaultChannel: 'updates', sounds: ['./assets/ring.wav'], mode: process.env.EAS_BUILD_PROFILE === 'development' ? 'development' : 'production' }],
    ['react-native-audio-api', {
      iosMicrophonePermission: microphone,
      // a call goes on while the phone is locked or another app is in front
      iosBackgroundMode: true,
      androidForegroundService: true,
      androidFSTypes: ['microphone', 'mediaPlayback'],
      androidPermissions: [
        'android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.BLUETOOTH_CONNECT', 'android.permission.FOREGROUND_SERVICE',
        'android.permission.FOREGROUND_SERVICE_MICROPHONE', 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      ],
      enableFFmpeg: false,
    }],
    ['expo-calendar', { calendarPermission: false, remindersPermission: false }],
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-localization', 'expo-web-browser', 'expo-sharing', 'expo-status-bar', 'expo-system-ui',
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { eas: project ? { projectId: project } : undefined },
};

export default config;
