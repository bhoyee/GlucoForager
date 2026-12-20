// utils/mealLogConfirm.js
// After a meal is saved (typed, or "I ate this" on a recipe): set up the 2-hour glucose
// reminder and tell the person what happens next - the carbs counted and when to check.
import { Alert } from 'react-native';
import { afterMealLogged } from './afterMealCheck';
import { trackEvent } from './analytics';

// Meals at or over this many carbs get a "Find a lower-carb swap" button. The swap
// search only runs (and uses an AI credit) when the person taps it.
export const SWAP_CARBS_THRESHOLD = 45;

export function openSwapFor(navigation, food, from) {
  const query = String(food || '').trim().slice(0, 60);
  if (!navigation || !query) return;
  trackEvent('meal_swap_tapped', { from });
  navigation.navigate('Recipes', { screen: 'CarbSwaps', params: { query }, initial: false });
}

const formatTime = (date) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);

export async function confirmMealLogged({ name, description, loggedAt, carbs, carbsEstimated, navigation }) {
  const reminder = await afterMealLogged({ description: description || name, loggedAt });
  if (reminder.status === 'asked') return; // the reminder question is already on screen
  const carbsLine = carbs != null ? `${carbsEstimated ? 'About ' : ''}${Math.round(carbs)}g carbs added to today.` : '';
  const checkLine =
    reminder.status === 'scheduled'
      ? `We'll remind you to check your glucose around ${formatTime(reminder.fireAt)}.`
      : 'Check your glucose about 2 hours after eating to see how this meal affected you.';
  const message = [carbsLine, checkLine].filter(Boolean).join('\n\n');
  if (navigation && carbs != null && carbs >= SWAP_CARBS_THRESHOLD) {
    trackEvent('meal_swap_offered', { from: 'logged_alert', carbs: Math.round(carbs) });
    Alert.alert(`Logged: ${name}`, message, [
      { text: 'Find a lower-carb swap', onPress: () => openSwapFor(navigation, name, 'logged_alert') },
      { text: 'OK', style: 'cancel' },
    ]);
    return;
  }
  Alert.alert(`Logged: ${name}`, message);
}
