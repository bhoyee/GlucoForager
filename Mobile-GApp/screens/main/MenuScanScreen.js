import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, Image, ScrollView,
} from 'react-native';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Colors } from '../../constants/Colors';
import { apiFetch } from '../../utils/api';
import { confirmMealLogged } from '../../utils/mealLogConfirm';
import { API_URL } from '../../config/api';
import { trackEvent } from '../../utils/analytics';
import { isFreeLimitDetail, showFreeLimitAlert } from '../../utils/freeTier';

let Camera;
let CameraView;
try {
  const CameraModule = require('expo-camera');
  Camera = CameraModule?.Camera ?? CameraModule ?? null;
  CameraView = CameraModule?.CameraView ?? CameraModule?.Camera ?? null;
} catch (error) {
  Camera = null;
  CameraView = null;
}

const MAX_PAGES = 4;
// Menus are small text: sharper than the food photo scan (768px), still well under the upload limit.
const PAGE_WIDTH = 1280;

const GROUPS = [
  { key: 'best', title: 'Best picks for you', icon: 'checkmark-circle', color: '#2F855A', bg: '#F0FFF4', border: '#C6F6D5' },
  { key: 'tweak', title: 'Okay with a tweak', icon: 'alert-circle', color: '#B7791F', bg: '#FFFAF0', border: '#FBD38D' },
  { key: 'skip', title: 'Best to skip tonight', icon: 'close-circle', color: '#C53030', bg: '#FFF5F5', border: '#FEB2B2' },
];

const localDayStart = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

async function toBase64(uri) {
  const out = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: PAGE_WIDTH } }], {
    compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true,
  });
  return out?.base64 || null;
}

function DishCard({ dish, onHaveIt, saving }) {
  return (
    <View style={styles.dish}>
      <View style={styles.dishTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.dishName}>{dish.name}</Text>
          {dish.english_name || dish.description ? (
            <Text style={styles.dishDesc}>
              {dish.english_name ? `${dish.english_name}${dish.description ? ' · ' : ''}` : ''}
              {dish.description || ''}
            </Text>
          ) : null}
        </View>
        <View style={styles.carbPill}>
          <Text style={styles.carbPillText}>
            {dish.carbs_min_g === dish.carbs_max_g ? `~${dish.carbs_g}` : `${dish.carbs_min_g}–${dish.carbs_max_g}`} g
          </Text>
          <Text style={styles.carbPillSub}>est. carbs</Text>
        </View>
      </View>
      {dish.tip ? (
        <View style={styles.tipRow}>
          <Ionicons name="bulb-outline" size={14} color="#975A16" />
          <Text style={styles.tipText}>{dish.tip}</Text>
        </View>
      ) : null}
      <TouchableOpacity style={styles.haveBtn} onPress={() => onHaveIt(dish)} disabled={saving} activeOpacity={0.85}>
        <Ionicons name="add-circle-outline" size={16} color={Colors.primary} />
        <Text style={styles.haveText}>I'm having this</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function MenuScanScreen() {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [hasPermission, setHasPermission] = useState(null);
  const [cameraRef, setCameraRef] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [focusSettled, setFocusSettled] = useState(false);
  const [pages, setPages] = useState([]); // [{ uri, base64 }]
  const [busy, setBusy] = useState(false); // capturing or preparing a page
  const [phase, setPhase] = useState('camera'); // 'camera' | 'reading' | 'result'
  const [result, setResult] = useState(null);
  const [savingName, setSavingName] = useState(null);

  // Same grace period as the other camera screens: let the previous camera let go first.
  useEffect(() => {
    if (!isFocused) { setFocusSettled(false); return undefined; }
    const t = setTimeout(() => setFocusSettled(true), 500);
    return () => clearTimeout(t);
  }, [isFocused]);

  useEffect(() => {
    (async () => {
      const request = Camera?.requestCameraPermissionsAsync ?? Camera?.Camera?.requestCameraPermissionsAsync;
      if (!request) { setHasPermission(false); return; }
      const { status } = await request();
      setHasPermission(status === 'granted');
    })();
  }, []);

  const addPage = (uri, base64) => {
    setPages((cur) => (cur.length >= MAX_PAGES ? cur : [...cur, { uri, base64 }]));
  };

  const snapPage = async () => {
    if (!cameraRef || busy || pages.length >= MAX_PAGES) return;
    setBusy(true);
    try {
      const photo = await cameraRef.takePictureAsync({ quality: 0.8, skipProcessing: true, base64: false });
      const b64 = await toBase64(photo.uri);
      if (b64) addPage(photo.uri, b64);
    } catch {
      Alert.alert('Photo failed', "Couldn't take the photo - try again.");
    } finally {
      setBusy(false);
    }
  };

  const pickPhotos = async () => {
    const left = MAX_PAGES - pages.length;
    if (left <= 0 || busy) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert('Photos access needed', 'Allow access to your photos to choose a menu picture.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: left,
      quality: 0.9,
    });
    if (picked.canceled) return;
    setBusy(true);
    try {
      for (const asset of (picked.assets || []).slice(0, left)) {
        const b64 = await toBase64(asset.uri);
        if (b64) addPage(asset.uri, b64);
      }
    } finally {
      setBusy(false);
    }
  };

  const readMenu = async () => {
    if (!pages.length) return;
    setPhase('reading');
    trackEvent('menu_scan_started', { pages: pages.length });
    try {
      const token = await AsyncStorage.getItem('userToken');
      const response = await apiFetch(
        `${API_URL}/api/app/menu-scan`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ images_base64: pages.map((p) => p.base64), local_day_start: localDayStart() }),
        },
        { timeoutMs: 90000 }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 402 && isFreeLimitDetail(data?.detail)) {
          showFreeLimitAlert(data.detail, () =>
            navigation.navigate('Profile', { screen: 'ProfileMain', params: { openPremium: true } })
          );
        } else {
          Alert.alert('Menu scan', data?.detail?.message || 'Couldn\'t read the menu. Please try again.');
        }
        setPhase('camera');
        return;
      }
      if (!data?.is_menu || !data?.dish_count) {
        Alert.alert(
          'Couldn\'t find a menu',
          'We couldn\'t read any dishes. Try a closer, well-lit photo of the menu page.'
        );
        setPhase('camera');
        return;
      }
      setResult(data);
      setPhase('result');
    } catch {
      Alert.alert('Menu scan', 'Network request failed. Please check your connection.');
      setPhase('camera');
    }
  };

  const haveIt = async (dish) => {
    setSavingName(dish.name);
    try {
      const token = await AsyncStorage.getItem('userToken');
      const response = await apiFetch(
        `${API_URL}/api/app/meals`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            description: (dish.english_name ? `${dish.name} (${dish.english_name})` : dish.name).slice(0, 200),
            source: 'photo',
            food_name: (dish.english_name || dish.name).slice(0, 80),
            carbs_g: dish.carbs_g,
            carbs_estimated: true,
          }),
        },
        { timeoutMs: 8000 }
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        Alert.alert('Unable to log meal', data?.detail?.message || 'Please try again.');
        return;
      }
      const saved = await response.json().catch(() => ({}));
      trackEvent('menu_scan_dish_logged', { verdict: dish.verdict });
      navigation.navigate('Home', { screen: 'HomeMain' });
      if (saved?.meal && !saved.duplicate) {
        await confirmMealLogged({ name: dish.name, loggedAt: saved.meal.logged_at, carbs: dish.carbs_g, carbsEstimated: true, navigation });
      }
    } catch {
      Alert.alert('Unable to log meal', 'Network request failed. Please check your connection.');
    } finally {
      setSavingName(null);
    }
  };

  const startOver = () => { setPages([]); setResult(null); setPhase('camera'); };

  if (phase === 'result' && result) {
    const left = result.carbs_left_g;
    return (
      <View style={[styles.resultWrap, { paddingTop: insets.top }]}>
        <View style={styles.resultHeader}>
          <TouchableOpacity style={styles.resBack} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={22} color={Colors.brandNavy} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.resTitle} numberOfLines={1}>{result.restaurant || 'Your menu picks'}</Text>
            <Text style={styles.resSub}>
              {result.pages} {result.pages === 1 ? 'page' : 'pages'} read · {result.dish_count} dishes
              {left != null ? ` · ${left} g carbs left today` : ''}
            </Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }}>
          <View style={styles.estNote}>
            <Ionicons name="information-circle-outline" size={17} color="#2B6CB0" />
            <Text style={styles.estText}>
              Carbs are <Text style={{ fontWeight: '800' }}>estimates</Text> for a typical restaurant portion. Portions vary.
            </Text>
          </View>
          {result.unreadable_pages?.length ? (
            <View style={styles.warn}>
              <Ionicons name="eye-off-outline" size={16} color="#975A16" />
              <Text style={styles.warnText}>
                Page {result.unreadable_pages.join(', ')} wasn't clear. Retake it for a fuller list.
              </Text>
            </View>
          ) : null}
          {GROUPS.map((g) => {
            const items = result.groups?.[g.key] || [];
            if (!items.length) return null;
            const more = result.more?.[g.key] || 0;
            return (
              <View key={g.key} style={[styles.group, { backgroundColor: g.bg, borderColor: g.border }]}>
                <View style={styles.groupHead}>
                  <Ionicons name={g.icon} size={18} color={g.color} />
                  <Text style={[styles.groupTitle, { color: g.color }]}>{g.title}</Text>
                </View>
                {items.map((d) => (
                  <DishCard key={d.name} dish={d} onHaveIt={haveIt} saving={savingName != null} />
                ))}
                {more ? <Text style={styles.more}>+{more} more like these</Text> : null}
              </View>
            );
          })}
          <Text style={styles.disclaimer}>
            Estimates only, not medical advice. Check with your care team about your own needs.
          </Text>
          <TouchableOpacity style={styles.againBtn} onPress={startOver}>
            <Ionicons name="camera-outline" size={18} color={Colors.primary} />
            <Text style={styles.againText}>Scan another menu</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  const full = pages.length >= MAX_PAGES;
  return (
    <View style={styles.container}>
      <View style={[styles.header, { top: insets.top + 12 }]}>
        <TouchableOpacity style={styles.headerButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color="white" />
        </TouchableOpacity>
        <View style={styles.modeSwitcher}>
          <TouchableOpacity style={styles.modeOption} onPress={() => navigation.replace('ScanMain')}>
            <Text style={styles.modeOptionText}>Ingredients</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.modeOption} onPress={() => navigation.replace('BarcodeScan')}>
            <Text style={styles.modeOptionText}>Barcode</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.modeOption} onPress={() => navigation.replace('PhotoScan')}>
            <Text style={styles.modeOptionText}>Photo</Text>
          </TouchableOpacity>
          <View style={[styles.modeOption, styles.modeOptionActive]}>
            <Text style={styles.modeOptionTextActive}>Menu</Text>
          </View>
        </View>
        <View style={styles.headerButton} />
      </View>

      {hasPermission === false || !CameraView ? (
        <View style={styles.centerMessage}>
          <Ionicons name="camera-outline" size={40} color="rgba(255,255,255,0.6)" />
          <Text style={styles.centerMessageText}>
            Camera access is off. You can still choose a photo of a menu below.
          </Text>
        </View>
      ) : isFocused && focusSettled && phase === 'camera' ? (
        <CameraView ref={(r) => setCameraRef(r)} style={StyleSheet.absoluteFill} facing="back"
          onCameraReady={() => setCameraReady(true)} />
      ) : pages.length ? (
        <Image source={{ uri: pages[pages.length - 1].uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : null}

      {phase === 'reading' ? (
        <View style={styles.readingOverlay}>
          <ActivityIndicator size="large" color="white" />
          <Text style={styles.readingTitle}>Reading your menu...</Text>
          <Text style={styles.readingSub}>Finding your best picks. This can take up to 30 seconds.</Text>
        </View>
      ) : (
        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <Text style={styles.hint}>
            {pages.length
              ? full ? 'That\'s 4 pages - show your picks.' : `Page ${pages.length} added. Add another page, or show your picks.`
              : 'Snap the menu one page at a time (up to 4). Starters and mains are enough.'}
          </Text>
          {pages.length ? (
            <View style={styles.thumbs}>
              {pages.map((p, i) => (
                <View key={p.uri} style={styles.thumbWrap}>
                  <Image source={{ uri: p.uri }} style={styles.thumb} />
                  <TouchableOpacity style={styles.thumbX} hitSlop={8}
                    onPress={() => setPages((cur) => cur.filter((_, j) => j !== i))}>
                    <Ionicons name="close" size={12} color="white" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.controls}>
            <TouchableOpacity style={styles.sideBtn} onPress={pickPhotos} disabled={busy || full}>
              <Ionicons name="images-outline" size={22} color={full ? 'rgba(255,255,255,0.35)' : 'white'} />
              <Text style={styles.sideText}>Photos</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.shutter, (full || !cameraReady || !hasPermission) && { opacity: 0.4 }]}
              onPress={snapPage}
              disabled={busy || full || !cameraReady || !hasPermission}
              activeOpacity={0.8}
            >
              {busy ? <ActivityIndicator color={Colors.primary} /> : <View style={styles.shutterInner} />}
            </TouchableOpacity>
            <View style={styles.sideBtn} />
          </View>
          {pages.length ? (
            <TouchableOpacity style={styles.showBtn} onPress={readMenu} disabled={busy} activeOpacity={0.9}>
              <Ionicons name="restaurant" size={18} color="white" />
              <Text style={styles.showText}>Show my picks ({pages.length} {pages.length === 1 ? 'page' : 'pages'})</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'black' },
  header: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, zIndex: 10 },
  headerButton: { width: 40, height: 44, justifyContent: 'center', alignItems: 'center' },
  modeSwitcher: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 999, padding: 3 },
  modeOption: { paddingHorizontal: 9, paddingVertical: 8, borderRadius: 999 },
  modeOptionActive: { backgroundColor: 'white' },
  modeOptionText: { color: 'rgba(255,255,255,0.75)', fontSize: 12, fontWeight: '700' },
  modeOptionTextActive: { color: Colors.primaryDark, fontSize: 12, fontWeight: '800' },
  centerMessage: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 14 },
  centerMessageText: { color: 'rgba(255,255,255,0.85)', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 16, backgroundColor: 'rgba(0,0,0,0.55)' },
  hint: { color: 'white', fontSize: 13.5, textAlign: 'center', lineHeight: 19, marginBottom: 12 },
  thumbs: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 12 },
  thumbWrap: { width: 48, height: 64 },
  thumb: { width: 48, height: 64, borderRadius: 8, borderWidth: 2, borderColor: 'white' },
  thumbX: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: '#C53030', alignItems: 'center', justifyContent: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  sideBtn: { width: 64, alignItems: 'center', gap: 4 },
  sideText: { color: 'white', fontSize: 11.5, fontWeight: '700' },
  shutter: { width: 74, height: 74, borderRadius: 37, backgroundColor: 'white', alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: 'rgba(255,255,255,0.45)' },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: 'white', borderWidth: 2, borderColor: Colors.primary },
  showBtn: { marginTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Colors.primary, borderRadius: 14, paddingVertical: 14 },
  showText: { color: 'white', fontSize: 15.5, fontWeight: '900' },
  readingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 10 },
  readingTitle: { color: 'white', fontSize: 18, fontWeight: '900', marginTop: 8 },
  readingSub: { color: 'rgba(255,255,255,0.85)', fontSize: 13.5, textAlign: 'center' },
  resultWrap: { flex: 1, backgroundColor: '#FFFEF5' },
  resultHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#EDF2F7' },
  resBack: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  resTitle: { fontSize: 18, fontWeight: '900', color: Colors.brandNavy },
  resSub: { fontSize: 12.5, color: '#4A5568', marginTop: 2 },
  estNote: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#EBF4FF', borderWidth: 1, borderColor: '#BEE3F8', marginBottom: 12 },
  estText: { flex: 1, fontSize: 13, color: '#2A4365', lineHeight: 18 },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#FFF8E1', borderWidth: 1, borderColor: '#F6E05E', marginBottom: 12 },
  warnText: { flex: 1, fontSize: 13, color: '#744210' },
  group: { borderRadius: 18, borderWidth: 1, padding: 12, marginBottom: 14 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, paddingHorizontal: 2 },
  groupTitle: { fontSize: 15.5, fontWeight: '900' },
  dish: { backgroundColor: 'white', borderRadius: 14, padding: 12, marginTop: 8, borderWidth: 1, borderColor: '#EDF2F7' },
  dishTop: { flexDirection: 'row', gap: 10 },
  dishName: { fontSize: 15, fontWeight: '800', color: Colors.brandNavy },
  dishDesc: { fontSize: 12.5, color: '#4A5568', marginTop: 2 },
  carbPill: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: '#F7FAFC', minWidth: 64 },
  carbPillText: { fontSize: 13.5, fontWeight: '900', color: Colors.brandNavy },
  carbPillSub: { fontSize: 10.5, color: '#718096' },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 8 },
  tipText: { flex: 1, fontSize: 12.5, color: '#744210', lineHeight: 17 },
  haveBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', marginTop: 8, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#E8F4F3' },
  haveText: { fontSize: 12.5, fontWeight: '800', color: Colors.primary },
  more: { fontSize: 12.5, color: '#718096', marginTop: 8, textAlign: 'center' },
  disclaimer: { fontSize: 11.5, color: '#718096', textAlign: 'center', marginTop: 4, lineHeight: 16 },
  againBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: '#BFE0DD', backgroundColor: 'white' },
  againText: { fontSize: 14.5, fontWeight: '800', color: Colors.primary },
});
