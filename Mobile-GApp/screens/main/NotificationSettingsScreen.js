// screens/main/NotificationSettingsScreen.js - meal reminder times (each on/off),
// the evening summary (sent by our server) and the after-meal glucose check.
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../../constants/Colors';
import { API_URL } from '../../config/api';
import { apiFetch } from '../../utils/api';
import { trackEvent } from '../../utils/analytics';
import {
  disableMealReminders,
  enableMealRemindersAndSchedule,
  getMealReminderOffSlots,
  getMealReminderTimes,
  getMealRemindersEnabled,
  scheduleMealReminders,
  setMealReminderOffSlots,
  setMealReminderTimes,
} from '../../utils/mealReminders';
import {
  getAfterMealCheckActive,
  requestAfterMealCheckPermission,
  setAfterMealCheckEnabled,
} from '../../utils/afterMealCheck';
import { registerExpoPushToken } from '../../utils/pushToken';

const MEALS = [
  { key: 'breakfast', label: 'Breakfast', icon: 'sunny-outline' },
  { key: 'lunch', label: 'Lunch', icon: 'partly-sunny-outline' },
  { key: 'dinner', label: 'Dinner', icon: 'moon-outline' },
];
const STEP_MIN = 15;

const fmt = ({ hour, minute }) => {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
};
const shift = ({ hour, minute }, delta) => {
  const total = (((hour * 60 + minute + delta) % 1440) + 1440) % 1440;
  return { hour: Math.floor(total / 60), minute: total % 60 };
};

async function authHeaders() {
  const token = await AsyncStorage.getItem('userToken');
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : null;
}

const askForSettings = () =>
  Alert.alert(
    'Notifications are off',
    'Allow notifications for GlucoForager in your phone settings first.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open settings', onPress: () => Linking.openSettings().catch(() => {}) },
    ]
  );

export default function NotificationSettingsScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [remindersOn, setRemindersOn] = useState(false);
  const [times, setTimes] = useState(null);
  const [offSlots, setOffSlots] = useState([]);
  const [eveningOn, setEveningOn] = useState(true);
  const [afterMealOn, setAfterMealOn] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [on, t, off, after] = await Promise.all([
          getMealRemindersEnabled(),
          getMealReminderTimes(),
          getMealReminderOffSlots(),
          getAfterMealCheckActive(),
        ]);
        if (!active) return;
        setRemindersOn(on);
        setTimes(t);
        setOffSlots(off);
        setAfterMealOn(after);
        setLoading(false);
        try {
          const headers = await authHeaders();
          if (!headers) return;
          const res = await apiFetch(`${API_URL}/api/app/me/notifications`, { headers }, { timeoutMs: 6000 });
          if (res.ok && active) {
            const data = await res.json();
            setEveningOn(data?.evening_summary_enabled !== false);
          }
        } catch {
          // Keep the default shown.
        }
      })();
      return () => {
        active = false;
      };
    }, [])
  );

  const toggleReminders = async (on) => {
    if (on) {
      const result = await enableMealRemindersAndSchedule();
      if (result?.reason === 'no_permission') {
        askForSettings();
        return;
      }
      registerExpoPushToken().catch(() => {});
    } else {
      await disableMealReminders();
    }
    setRemindersOn(on);
    trackEvent('notification_setting_changed', { setting: 'meal_reminders', on });
  };

  const toggleMeal = async (key, on) => {
    const next = on ? offSlots.filter((k) => k !== key) : [...new Set([...offSlots, key])];
    setOffSlots(next);
    await setMealReminderOffSlots(next);
    if (remindersOn) await scheduleMealReminders();
    trackEvent('notification_setting_changed', { setting: `reminder_${key}`, on });
  };

  const changeTime = async (key, delta) => {
    const next = { ...times, [key]: shift(times[key], delta) };
    setTimes(next);
    await setMealReminderTimes(next);
    if (remindersOn) await scheduleMealReminders();
  };

  const toggleEvening = async (on) => {
    setEveningOn(on);
    try {
      if (on) registerExpoPushToken().catch(() => {});
      const headers = await authHeaders();
      if (!headers) return;
      const res = await apiFetch(`${API_URL}/api/app/me/notifications`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ evening_summary_enabled: on }),
      });
      if (!res.ok) throw new Error(String(res.status));
      trackEvent('notification_setting_changed', { setting: 'evening_summary', on });
    } catch {
      setEveningOn(!on);
      Alert.alert('Could not save', 'Check your connection and try again.');
    }
  };

  const toggleAfterMeal = async (on) => {
    if (on && !(await requestAfterMealCheckPermission())) {
      askForSettings();
      return;
    }
    setAfterMealOn(on);
    await setAfterMealCheckEnabled(on);
    trackEvent('notification_setting_changed', { setting: 'after_meal_check', on });
  };

  const switchProps = (value) => ({
    value,
    trackColor: { false: '#C7CBD1', true: `${Colors.primary}88` },
    thumbColor: value ? Colors.primary : '#FFFFFF',
  });

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ProfileMain'))}
          style={styles.back}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={Colors.brandNavy} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={styles.back} />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Meal-time reminders</Text>
                <Text style={styles.rowSub}>A nudge to log what you eat. Skipped once that meal is logged.</Text>
              </View>
              <Switch {...switchProps(remindersOn)} onValueChange={toggleReminders} />
            </View>

            {MEALS.map((m) => {
              const on = !offSlots.includes(m.key);
              const disabled = !remindersOn;
              return (
                <View key={m.key} style={[styles.mealRow, disabled && { opacity: 0.45 }]}>
                  <Ionicons name={m.icon} size={20} color={Colors.brandNavy} />
                  <Text style={styles.mealLabel}>{m.label}</Text>
                  <View style={[styles.stepper, !on && { opacity: 0.4 }]}>
                    <TouchableOpacity
                      disabled={disabled || !on}
                      onPress={() => changeTime(m.key, -STEP_MIN)}
                      style={styles.stepBtn}
                      accessibilityLabel={`${m.label} earlier`}
                    >
                      <Ionicons name="remove" size={16} color={Colors.brandNavy} />
                    </TouchableOpacity>
                    <Text style={styles.time}>{fmt(times[m.key])}</Text>
                    <TouchableOpacity
                      disabled={disabled || !on}
                      onPress={() => changeTime(m.key, STEP_MIN)}
                      style={styles.stepBtn}
                      accessibilityLabel={`${m.label} later`}
                    >
                      <Ionicons name="add" size={16} color={Colors.brandNavy} />
                    </TouchableOpacity>
                  </View>
                  <Switch {...switchProps(on)} disabled={disabled} onValueChange={(v) => toggleMeal(m.key, v)} />
                </View>
              );
            })}
          </View>

          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Evening summary</Text>
                <Text style={styles.rowSub}>
                  At 8:30 pm: your carbs and glucose for the day. Only on days you log something.
                </Text>
              </View>
              <Switch {...switchProps(eveningOn)} onValueChange={toggleEvening} />
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>After-meal glucose check</Text>
                <Text style={styles.rowSub}>A reminder 2 hours after you log a meal.</Text>
              </View>
              <Switch {...switchProps(afterMealOn)} onValueChange={toggleAfterMeal} />
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background || '#F6F8FA' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 10 },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '900', color: Colors.brandNavy },
  card: { backgroundColor: 'white', borderRadius: 18, padding: 16, marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 16, fontWeight: '800', color: Colors.brandNavy },
  rowSub: { fontSize: 13, color: Colors.textLight, marginTop: 3, lineHeight: 18 },
  mealRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#EEF1F4' },
  mealLabel: { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.brandNavy },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F1F4F7', borderRadius: 999 },
  stepBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  time: { minWidth: 66, textAlign: 'center', fontSize: 13.5, fontWeight: '800', color: Colors.brandNavy },
});
