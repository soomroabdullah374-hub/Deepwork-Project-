/** May the app use the microphone? */
import { AudioManager } from 'react-native-audio-api';

export type MicAnswer = 'yes' | 'no' | 'ask';
const say = (s: string): MicAnswer => (s === 'Granted' ? 'yes' : s === 'Denied' ? 'no' : 'ask');

export const micAllowed = async (): Promise<MicAnswer> => say(await AudioManager.checkRecordingPermissions());
/** Shows the phone's own question when it has not been answered yet. */
export const askForMic = async (): Promise<MicAnswer> => say(await AudioManager.requestRecordingPermissions());
