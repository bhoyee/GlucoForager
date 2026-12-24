import AsyncStorage from '@react-native-async-storage/async-storage';
import { REASKED_KEY, markNotificationsReasked, shouldReaskNotifications } from '../comebackPrompt';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = {};
  return {
    getItem: jest.fn(async (k) => (k in store ? store[k] : null)),
    setItem: jest.fn(async (k, v) => { store[k] = v; }),
    removeItem: jest.fn(async (k) => { delete store[k]; }),
  };
});

const DAY = 24 * 60 * 60 * 1000;

describe('comeback notification re-ask', () => {
  beforeEach(() => AsyncStorage.removeItem(REASKED_KEY));

  it('only after 30 or more days away', async () => {
    expect(await shouldReaskNotifications(null)).toBe(false);
    expect(await shouldReaskNotifications(3)).toBe(false);
    expect(await shouldReaskNotifications(29)).toBe(false);
    expect(await shouldReaskNotifications(30)).toBe(true);
    expect(await shouldReaskNotifications(51)).toBe(true);
  });

  it('at most once every 30 days', async () => {
    const now = 1_800_000_000_000;
    await markNotificationsReasked(now);
    expect(await shouldReaskNotifications(60, now + 5 * DAY)).toBe(false);
    expect(await shouldReaskNotifications(60, now + 31 * DAY)).toBe(true);
  });
});
