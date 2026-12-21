// components/HeardFromPrompt.js - "How did you hear about us?", asked once per account.
// Store links miss word of mouth and "saw it on TikTok, then searched the store", so we ask.
import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/Colors';
import { API_URL } from '../config/api';
import { apiFetch } from '../utils/api';
import { trackEvent } from '../utils/analytics';

export const HEARD_FROM_KEY = 'heard_from_answered_v1';

const CHOICES = [
  { key: 'tiktok', label: 'TikTok', icon: 'logo-tiktok' },
  { key: 'instagram', label: 'Instagram', icon: 'logo-instagram' },
  { key: 'facebook', label: 'Facebook', icon: 'logo-facebook' },
  { key: 'google', label: 'Google search', icon: 'logo-google' },
  { key: 'app_store', label: Platform.OS === 'ios' ? 'App Store search' : 'Play Store search', icon: 'search' },
  { key: 'friend', label: 'A friend or family member', icon: 'people' },
  { key: 'other', label: 'Other', icon: 'ellipsis-horizontal' },
];

/** Asks the server whether this account has answered (null = ask). */
export async function shouldAskHeardFrom() {
  if ((await AsyncStorage.getItem(HEARD_FROM_KEY)) === '1') return false;
  const token = await AsyncStorage.getItem('userToken');
  if (!token) return false;
  const res = await apiFetch(`${API_URL}/api/app/me/heard-from`, { headers: { Authorization: `Bearer ${token}` } }, { timeoutMs: 6000 });
  if (!res.ok) return false; // older server or offline: try again next open
  const data = await res.json().catch(() => ({}));
  if (data?.heard_from) {
    await AsyncStorage.setItem(HEARD_FROM_KEY, '1');
    return false;
  }
  return true;
}

export default function HeardFromPrompt({ visible, onClose }) {
  const [picked, setPicked] = useState(null);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);

  const done = async () => {
    await AsyncStorage.setItem(HEARD_FROM_KEY, '1').catch(() => {});
    onClose();
  };

  const submit = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      const token = await AsyncStorage.getItem('userToken');
      await apiFetch(`${API_URL}/api/app/me/heard-from`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: picked, other: picked === 'other' ? other.trim() || null : null }),
      });
      trackEvent('heard_from_answered', { source: picked });
    } catch {
      // Not worth bothering the person again over a network blip.
    } finally {
      setBusy(false);
      done();
    }
  };

  const skip = () => {
    trackEvent('heard_from_skipped');
    done();
  };

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={skip}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.card}>
          <Text style={styles.title}>How did you hear about GlucoForager?</Text>
          <Text style={styles.lead}>One quick question. It helps us reach more people like you.</Text>
          <View style={styles.list}>
            {CHOICES.map((c) => {
              const on = picked === c.key;
              return (
                <Pressable
                  key={c.key}
                  style={[styles.choice, on && styles.choiceOn]}
                  onPress={() => setPicked(c.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Ionicons name={c.icon} size={18} color={on ? 'white' : Colors.primary} />
                  <Text style={[styles.choiceText, on && { color: 'white' }]}>{c.label}</Text>
                  {on ? <Ionicons name="checkmark-circle" size={18} color="white" /> : null}
                </Pressable>
              );
            })}
          </View>
          {picked === 'other' ? (
            <TextInput
              style={styles.input}
              value={other}
              onChangeText={setOther}
              placeholder="Where? (optional)"
              placeholderTextColor={Colors.textLight}
              maxLength={120}
              returnKeyType="done"
            />
          ) : null}
          <Pressable style={[styles.primary, !picked && { opacity: 0.45 }]} onPress={submit} disabled={!picked || busy}>
            {busy ? <ActivityIndicator size="small" color="white" /> : null}
            <Text style={styles.primaryText}>Continue</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={skip} disabled={busy}>
            <Text style={styles.secondaryText}>Skip</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,42,58,0.55)', justifyContent: 'center', padding: 18 },
  card: { backgroundColor: 'white', borderRadius: 22, padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' },
  title: { fontSize: 20, fontWeight: '900', color: Colors.brandNavy },
  lead: { fontSize: 13.5, color: '#4A5568', marginTop: 6, marginBottom: 12 },
  list: { gap: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: '#D8E6E5', backgroundColor: '#F4FAF9' },
  choiceOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  choiceText: { flex: 1, fontSize: 14.5, fontWeight: '800', color: Colors.brandNavy },
  input: { marginTop: 10, borderWidth: 1, borderColor: '#D8E6E5', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14.5, color: Colors.brandNavy },
  primary: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary, borderRadius: 999, paddingVertical: 14, marginTop: 16 },
  primaryText: { fontSize: 15.5, fontWeight: '900', color: 'white' },
  secondary: { alignItems: 'center', paddingVertical: 10, marginTop: 2 },
  secondaryText: { fontSize: 14, fontWeight: '800', color: Colors.textLight },
});
