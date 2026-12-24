// components/NotificationPrompt.js - asked once after sign-in, for every user: one "yes"
// turns on meal reminders, the evening summary and the after-meal check.
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/Colors';
import { enableMealRemindersAndSchedule, setMealRemindersPrompted } from '../utils/mealReminders';
import { registerExpoPushToken } from '../utils/pushToken';
import { trackEvent } from '../utils/analytics';
import { scheduleAfterMealCheck } from '../utils/afterMealCheck';

function firstMealLine(meal) {
  if (meal?.carbs == null) return `${meal?.name || 'Your meal'} is in your food log.`;
  return `${meal.carbsEstimated ? 'About ' : ''}${Math.round(meal.carbs)} g carbs for ${meal.name}.`;
}

export const NOTIFICATION_PROMPT_KEY = 'notifications_prompted_v2';

const BENEFITS = [
  { icon: 'restaurant-outline', text: 'A nudge at meal times to log what you eat (skipped if you already have)' },
  { icon: 'moon-outline', text: "An evening summary of your day's carbs and glucose" },
  { icon: 'water-outline', text: 'A reminder to check your glucose 2 hours after a meal' },
];

// meal: set right after a new user's first meal - the prompt then opens with that result,
// and a yes also schedules the 2-hour glucose check for it.
// comeback: they're back after 30+ days away and had not turned notifications on.
export default function NotificationPrompt({ visible, onClose, meal = null, comeback = false }) {
  const [busy, setBusy] = useState(false);

  const finish = async (answer) => {
    await AsyncStorage.setItem(NOTIFICATION_PROMPT_KEY, '1').catch(() => {});
    await setMealRemindersPrompted();
    trackEvent('notifications_prompt_answered', { answer, comeback });
    onClose();
  };

  const turnOn = async () => {
    setBusy(true);
    try {
      const result = await enableMealRemindersAndSchedule();
      if (result?.reason === 'no_permission') {
        await finish('denied');
        Alert.alert(
          'Notifications are off',
          'To get reminders, allow notifications for GlucoForager in your phone settings.',
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'Open settings', onPress: () => Linking.openSettings().catch(() => {}) },
          ]
        );
        return;
      }
      // For the evening summary (sent by our server).
      await registerExpoPushToken().catch(() => {});
      if (meal) await scheduleAfterMealCheck(meal).catch(() => {});
      await finish('enabled');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={() => finish('dismissed')}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.bell}>
            <Ionicons name="notifications" size={26} color="white" />
          </View>
          <Text style={styles.title}>{meal ? 'Your first meal is logged!' : comeback ? 'Welcome back!' : 'Stay on track each day'}</Text>
          {meal ? <Text style={styles.mealLine}>{firstMealLine(meal)}</Text> : null}
          <Text style={styles.lead}>
            {meal
              ? 'Logging takes seconds, and a nudge makes it a habit. Turn on notifications and GlucoForager will send:'
              : comeback
                ? "Good to see you again. Want a little help staying on track this time? Turn on notifications and GlucoForager will send:"
                : 'Turn on notifications and GlucoForager will send:'}
          </Text>
          {BENEFITS.map((b) => (
            <View key={b.icon} style={styles.benefit}>
              <Ionicons name={b.icon} size={18} color={Colors.primary} />
              <Text style={styles.benefitText}>{b.text}</Text>
            </View>
          ))}
          <Text style={styles.note}>You can change each one, or the times, in Profile.</Text>
          <Pressable style={[styles.primary, busy && { opacity: 0.7 }]} onPress={turnOn} disabled={busy}>
            {busy ? <ActivityIndicator size="small" color="white" /> : null}
            <Text style={styles.primaryText}>Turn on notifications</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => finish('not_now')} disabled={busy}>
            <Text style={styles.secondaryText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,42,58,0.55)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: 'white', borderRadius: 22, padding: 22, maxWidth: 480, width: '100%', alignSelf: 'center' },
  bell: { width: 52, height: 52, borderRadius: 16, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  mealLine: { fontSize: 15, fontWeight: '800', color: Colors.primary, marginTop: 4, marginBottom: 8 },
  title: { fontSize: 21, fontWeight: '900', color: Colors.brandNavy },
  lead: { fontSize: 14, color: '#4A5568', marginTop: 6, marginBottom: 10 },
  benefit: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginBottom: 10 },
  benefitText: { flex: 1, fontSize: 14, color: Colors.brandNavy, lineHeight: 20 },
  note: { fontSize: 12.5, color: Colors.textLight, marginTop: 4 },
  primary: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary, borderRadius: 999, paddingVertical: 14, marginTop: 18 },
  primaryText: { fontSize: 15.5, fontWeight: '900', color: 'white' },
  secondary: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
  secondaryText: { fontSize: 14, fontWeight: '800', color: Colors.textLight },
});
