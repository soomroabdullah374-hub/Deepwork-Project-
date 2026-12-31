/** Opens the whole app at a screen, the way a phone does, and lets its clock run. */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { NOW } from './answers';
import { startServer } from './server';

jest.setTimeout(60_000);       // the first screen of a test file loads the whole app

export const wait = (ms = 600) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
export async function open(path: string) {
  jest.setSystemTime(NOW);
  const r = await renderRouter('./src/app', { initialUrl: path });
  await wait();
  return r;
}
export const sees = (text: string) => screen.queryAllByText(text, { exact: false }).length > 0;

const last = <T,>(all: T[]) => all[all.length - 1]!;       // the newest screen comes last
export const press = async (name: string | RegExp, role: 'button' | 'radio' | 'link' = 'button') => { await act(async () => { fireEvent.press(last(screen.getAllByRole(role, { name }))); }); await wait(); };
export const type = async (label: string, text: string) => { await act(async () => { fireEvent.changeText(last(screen.getAllByLabelText(label)), text); }); await wait(); };

/** Anything the app or a library complains about fails the test. */
export function watchForComplaints() {
  let ears: jest.SpyInstance[] = [];
  beforeEach(() => { jest.useFakeTimers(); startServer(); ears = [jest.spyOn(console, 'error').mockImplementation(() => {}), jest.spyOn(console, 'warn').mockImplementation(() => {})]; });
  afterEach(() => {
    const said = ears.flatMap((e) => e.mock.calls.map((c) => c.map(String).join(' ').slice(0, 400)));
    ears.forEach((e) => e.mockRestore());
    expect(said).toEqual([]);
  });
}
