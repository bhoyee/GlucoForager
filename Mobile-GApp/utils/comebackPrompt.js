// Someone who turned notifications down (or never answered) and comes back after a long
// break gets asked once more, with a "welcome back" message. At most once every 30 days.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const COMEBACK_DAYS = 30;
export const REASKED_KEY = 'notifications_reasked_at_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

// daysAway: days since they last used the app before today (from the server profile).
export async function shouldReaskNotifications(daysAway, now = Date.now()) {
  if (typeof daysAway !== 'number' || daysAway < COMEBACK_DAYS) return false;
  const last = Number(await AsyncStorage.getItem(REASKED_KEY).catch(() => null)) || 0;
  return now - last >= COMEBACK_DAYS * DAY_MS;
}

export async function markNotificationsReasked(now = Date.now()) {
  await AsyncStorage.setItem(REASKED_KEY, String(now)).catch(() => {});
}
