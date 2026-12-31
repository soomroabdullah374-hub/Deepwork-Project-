export type MicAnswer = 'yes' | 'no' | 'ask';

export async function micAllowed(): Promise<MicAnswer> {
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return state === 'granted' ? 'yes' : state === 'denied' ? 'no' : 'ask';
  } catch { return 'ask'; }
}

export async function askForMic(): Promise<MicAnswer> {
  try {
    (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop());
    return 'yes';
  } catch { return 'no'; }
}
