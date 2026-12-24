// utils/firstMeal.js - new users go straight to "Log your first meal" after the food profile.
// People who log something on day one come back about twice as often, so the first open
// ends on the app's core action, and the notification prompt waits until right after it
// (asked with a reason in front of them, instead of before they've seen anything).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';

const KEY = 'first_meal_pending_v1'; // '1' = waiting to be shown, 'shown' = already opened once
export const FIRST_MEAL_EVENT = 'gf:firstMealDone';

export async function markFirstMealPending() {
  await AsyncStorage.setItem(KEY, '1').catch(() => {});
}

/** 'show' the first time, 'clear' if it was already shown once (app closed mid-way), else null. */
export async function takeFirstMealStep() {
  try {
    const value = await AsyncStorage.getItem(KEY);
    if (value === '1') {
      await AsyncStorage.setItem(KEY, 'shown');
      return 'show';
    }
    if (value === 'shown') {
      await AsyncStorage.removeItem(KEY);
      return 'clear';
    }
  } catch {
    // Ignore.
  }
  return null;
}

/** outcome: 'logged' (with the meal) or 'skipped'. App.js shows the notification prompt next. */
export async function finishFirstMeal(outcome, meal = null) {
  await AsyncStorage.removeItem(KEY).catch(() => {});
  DeviceEventEmitter.emit(FIRST_MEAL_EVENT, { outcome, meal });
}

export const FIRST_MEAL_EXAMPLES = [
  '2 scrambled eggs and a slice of toast',
  'Oatmeal with a banana',
  'Chicken burrito bowl with rice and beans',
  'Spaghetti bolognese',
  'Jollof rice and chicken',
  'Turkey sandwich and an apple',
];
