import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';
import { FIRST_MEAL_EVENT, finishFirstMeal, markFirstMealPending, takeFirstMealStep } from '../firstMeal';

describe('first meal step', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('does nothing for existing users', async () => {
    expect(await takeFirstMealStep()).toBe(null);
  });

  it('shows once for a new user, then clears if the app was closed mid-way', async () => {
    await markFirstMealPending();
    expect(await takeFirstMealStep()).toBe('show');
    expect(await takeFirstMealStep()).toBe('clear');
    expect(await takeFirstMealStep()).toBe(null);
  });

  it('finishing clears the step and tells App.js how it went', async () => {
    const events = [];
    const sub = DeviceEventEmitter.addListener(FIRST_MEAL_EVENT, (e) => events.push(e));
    await markFirstMealPending();
    await takeFirstMealStep();
    await finishFirstMeal('logged', { name: 'Oatmeal with a banana', carbs: 54 });
    sub.remove();
    expect(events).toEqual([{ outcome: 'logged', meal: { name: 'Oatmeal with a banana', carbs: 54 } }]);
    expect(await takeFirstMealStep()).toBe(null);
  });
});
