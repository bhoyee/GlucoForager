// screens/main/RecipesHubScreen.js - the Recipes tab: everything about what to cook,
// moved off Home so Home can stay about today's log.
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors } from '../../constants/Colors';
import { API_URL } from '../../config/api';
import { apiFetch } from '../../utils/api';
import { trackEvent } from '../../utils/analytics';

export default function RecipesHubScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const [isPremium, setIsPremium] = useState(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const token = await AsyncStorage.getItem('userToken');
          if (!token) return;
          const res = await apiFetch(
            `${API_URL}/api/subscriptions/me`,
            { headers: { Authorization: `Bearer ${token}` } },
            { timeoutMs: 6000 }
          );
          if (!res.ok) return;
          const data = await res.json();
          const status = String(data?.status || '').toLowerCase();
          if (active) {
            setIsPremium(data?.plan === 'premium' && ['active', 'trialing', 'cancelled', 'canceled'].includes(status));
          }
        } catch {
          // The lock badge is optional.
        }
      })();
      return () => {
        active = false;
      };
    }, [])
  );

  const open = (key, screen, params) => {
    trackEvent('recipes_hub_opened', { item: key });
    navigation.navigate(screen, params);
  };
  const openPaywall = () =>
    navigation.navigate('Profile', { screen: 'ProfileMain', params: { openPremium: true } });

  const rows = [
    { key: 'saved', icon: 'heart', color: '#C53030', title: 'Saved recipes', sub: 'Recipes you liked', onPress: () => open('saved', 'SavedRecipes') },
    { key: 'recent', icon: 'time', color: '#2B6CB0', title: 'Recent recipes', sub: 'Ones you made or viewed', onPress: () => open('recent', 'RecentRecipes') },
    {
      key: 'plan',
      icon: 'calendar',
      color: '#6B46C1',
      title: 'Meal plan',
      sub: 'A day of meals that fits your carb goal',
      premium: isPremium === false,
      onPress: () => (isPremium === false ? (trackEvent('recipes_hub_opened', { item: 'plan_locked' }), openPaywall()) : open('plan', 'MealPlan')),
    },
    { key: 'swaps', icon: 'swap-horizontal', color: '#DD6B20', title: 'Food swaps', sub: 'Lower-carb alternatives', onPress: () => open('swaps', 'CarbSwaps') },
    { key: 'shopping', icon: 'cart', color: Colors.success, title: 'Shopping list', sub: 'Ingredients you saved', onPress: () => open('shopping', 'ShoppingList') },
  ];

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingTop: Math.max(insets.top, 16) + 8, paddingBottom: 24 }}>
        <View style={styles.pad}>
          <Text style={styles.title}>Recipes</Text>
          <Text style={styles.subtitle}>Diabetes-friendly meals, with the carbs worked out.</Text>

          <TouchableOpacity activeOpacity={0.9} onPress={() => open('library', 'RecipeLibrary')}>
            <LinearGradient colors={['#23807E', '#0B5A46']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.browse}>
              <View style={styles.browseIcon}>
                <Ionicons name="grid" size={22} color="white" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.browseTitle}>Browse all recipes</Text>
                <Text style={styles.browseText}>Breakfast, lunch, dinner and snacks</Text>
              </View>
              <Ionicons name="arrow-forward" size={20} color="white" />
            </LinearGradient>
          </TouchableOpacity>

          <Text style={styles.section}>Make something from what you have</Text>
          <View style={styles.makeRow}>
            {[
              { key: 'fridge', icon: 'camera', label: 'Scan my fridge', screen: 'ScanMain' },
              { key: 'type', icon: 'create', label: 'Type ingredients', screen: 'ManualInput' },
              { key: 'suggest', icon: 'sparkles', label: 'Suggest a meal', screen: 'ManualInput', params: { autoSubmit: true, mode: 'surprise', source: 'recipes_hub_surprise' } },
            ].map((m) => (
              <TouchableOpacity key={m.key} style={styles.make} onPress={() => open(m.key, m.screen, m.params)} activeOpacity={0.88}>
                <View style={styles.makeIcon}>
                  <Ionicons name={m.icon} size={20} color={Colors.primary} />
                </View>
                <Text style={styles.makeText} numberOfLines={2}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.section}>Your recipes and tools</Text>
          <View style={styles.list}>
            {rows.map((r, i) => (
              <TouchableOpacity
                key={r.key}
                style={[styles.row, i < rows.length - 1 && styles.rowBorder]}
                onPress={r.onPress}
                activeOpacity={0.85}
              >
                <View style={[styles.rowIcon, { backgroundColor: r.color }]}>
                  <Ionicons name={r.icon} size={18} color="white" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{r.title}</Text>
                  <Text style={styles.rowSub}>{r.sub}</Text>
                </View>
                {r.premium ? (
                  <View style={styles.lock}>
                    <Ionicons name="lock-closed" size={11} color="#6B46C1" />
                    <Text style={styles.lockText}>Premium</Text>
                  </View>
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={Colors.textLight} />
                )}
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.brandCream },
  pad: { paddingHorizontal: 18 },
  title: { fontSize: 26, fontWeight: '900', color: Colors.brandNavy },
  subtitle: { fontSize: 14, color: '#4A5568', marginTop: 2, marginBottom: 16 },
  browse: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20 },
  browseIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  browseTitle: { fontSize: 17, fontWeight: '900', color: 'white' },
  browseText: { fontSize: 12.5, fontWeight: '700', color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  section: { fontSize: 16, fontWeight: '900', color: Colors.brandNavy, marginTop: 22, marginBottom: 10 },
  makeRow: { flexDirection: 'row', gap: 8 },
  make: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 16, backgroundColor: 'white', borderWidth: 1, borderColor: '#E9ECE4' },
  makeIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#E8F4F3', alignItems: 'center', justifyContent: 'center' },
  makeText: { fontSize: 12.5, fontWeight: '800', color: Colors.brandNavy, textAlign: 'center' },
  list: { backgroundColor: 'white', borderRadius: 18, borderWidth: 1, borderColor: '#E9ECE4', paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: '#F0F1EC' },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, fontWeight: '800', color: Colors.brandNavy },
  rowSub: { fontSize: 12, color: Colors.textLight, marginTop: 1 },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: '#F1ECFC' },
  lockText: { fontSize: 11, fontWeight: '900', color: '#6B46C1' },
});
