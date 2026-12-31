/** Stand-ins for what only a real phone has. */
import { Platform } from 'react-native';

if (Platform.OS === 'android') Object.defineProperty(Platform, 'Version', { configurable: true, get: () => 36 });
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-audio-api', () => require('./audio').audio);
jest.mock('expo-notifications', () => require('./notifications'));
jest.mock('expo-secure-store', () => require('./keys'));
// the router's test tools would put an empty animation library in place of tests/animations.tsx, which uses all of the real one except the hand-over to the phone
jest.mock('../node_modules/expo-router/build/testing-library/mocks', () => ({}));
jest.mock('../node_modules/react-native-reanimated/src/css/native/proxy', () => Object.fromEntries(
  ['setViewStyle', 'setCSSEventHandler', 'markNodeAsRemovable', 'unmarkNodeAsRemovable', 'registerCSSKeyframes', 'unregisterCSSKeyframes', 'applyCSSAnimations',
    'unregisterCSSAnimations', 'runCSSTransition', 'unregisterCSSTransition', 'registerPseudoStyles', 'unregisterPseudoStyles'].map((name) => [name, jest.fn()]),
));
