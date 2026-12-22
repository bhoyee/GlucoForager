// components/LogSheet.js - the centre "+" tab: every way to log, one tap from anywhere.
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/Colors';

const OPTIONS = [
  { key: 'photo', screen: 'PhotoScan', icon: 'camera', color: Colors.primary, title: 'Snap your meal', sub: 'Photo, and we work out the carbs' },
  { key: 'type', screen: 'LogMeal', icon: 'create', color: '#2C8632', title: 'Type what you ate', sub: 'e.g. "2 eggs and toast"' },
  { key: 'barcode', screen: 'BarcodeScan', icon: 'barcode-outline', color: '#6B46C1', title: 'Scan a barcode', sub: 'Packaged food' },
  { key: 'glucose', screen: 'LogGlucose', icon: 'water', color: '#2B6CB0', title: 'Log glucose', sub: 'Your blood sugar reading' },
  { key: 'menu', screen: 'MenuScan', icon: 'restaurant', color: '#B83280', title: 'Scan a restaurant menu', sub: 'Your best picks before you order' },
  { key: 'fridge', screen: 'ScanMain', icon: 'nutrition', color: '#C05621', title: 'Scan your fridge or pantry', sub: 'Get low-carb recipes from what you have' },
];

export default function LogSheet({ visible, onClose, onSelect }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.handle} />
        <Text style={styles.title}>What would you like to log?</Text>
        {OPTIONS.map((o) => (
          <TouchableOpacity key={o.key} style={styles.row} onPress={() => onSelect(o)} activeOpacity={0.85}>
            <View style={[styles.icon, { backgroundColor: o.color }]}>
              <Ionicons name={o.icon} size={20} color="white" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>{o.title}</Text>
              <Text style={styles.rowSub}>{o.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textLight} />
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.diary} onPress={() => onSelect({ key: 'diary', screen: 'FoodLog' })}>
          <Text style={styles.diaryText}>Open meal diary</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,42,58,0.45)' },
  sheet: {
    backgroundColor: Colors.brandCream,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#D9DDD3', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '900', color: Colors.brandNavy, marginBottom: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 8,
    borderRadius: 16,
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#E9ECE4',
  },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '900', color: Colors.brandNavy },
  rowSub: { fontSize: 12.5, color: Colors.textLight, marginTop: 2 },
  diary: { alignSelf: 'center', paddingVertical: 10 },
  diaryText: { fontSize: 13.5, fontWeight: '800', color: Colors.primary },
});
