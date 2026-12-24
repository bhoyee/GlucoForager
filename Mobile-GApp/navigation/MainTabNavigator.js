// navigation/MainTabNavigator.js - PRODUCTION FIXED VERSION
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/Colors';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from '../utils/api';
import { API_URL } from '../config/api';

// Import all screens
import HomeScreen from '../screens/main/HomeScreen';
import ScanScreen from '../screens/main/ScanScreen';
import FavoritesScreen from '../screens/main/FavoritesScreen';
import ProfileScreen from '../screens/main/ProfileScreen';
import PersonalInfoScreen from '../screens/main/PersonalInfoScreen';
import PrivacyPolicyScreen from '../screens/main/PrivacyPolicyScreen';
import TermsScreen from '../screens/main/TermsScreen';
import DebugLogsScreen from '../screens/main/DebugLogsScreen';
import ManualInputScreen from '../screens/main/ManualInputScreen';
import RecipeDetailScreen from '../screens/main/RecipeDetailScreen';
import RecipeResultsScreen from '../screens/main/RecipeResultsScreen';
import ScanResultsScreen from '../screens/main/ScanResultsScreen';
import ScanProcessingScreen from '../screens/main/ScanProcessingScreen';
import StartCookingScreen from '../screens/main/StartCookingScreen';
import RecentRecipesScreen from '../screens/main/RecentRecipesScreen';
import EatNowScreen from '../screens/main/EatNowScreen';
import MenuScanScreen from '../screens/main/MenuScanScreen';
import CarbSwapsScreen from '../screens/main/CarbSwapsScreen';
import ChallengeScreen from '../screens/main/ChallengeScreen';
import LogMealScreen from '../screens/main/LogMealScreen';
import LogGlucoseScreen from '../screens/main/LogGlucoseScreen';
import BarcodeScanScreen from '../screens/main/BarcodeScanScreen';
import PhotoScanScreen from '../screens/main/PhotoScanScreen';
import FoodLogScreen from '../screens/main/FoodLogScreen';
import GlucoseInsightsScreen from '../screens/main/GlucoseInsightsScreen';
import CarbGoalScreen from '../screens/main/CarbGoalScreen';
import GlucoseTargetsScreen from '../screens/main/GlucoseTargetsScreen';
import TodayTipScreen from '../screens/main/TodayTipScreen';
import TipsArchiveScreen from '../screens/main/TipsArchiveScreen';
import FoodPreferencesScreen from '../screens/main/FoodPreferencesScreen';
import DailyPlanScreen from '../screens/main/DailyPlanScreen';
import GlucoGuideScreen from '../screens/main/GlucoGuideScreen';
import ShoppingListScreen from '../screens/main/ShoppingListScreen';
import RecipeLibraryScreen from '../screens/main/RecipeLibraryScreen';
import WeeklyRecapScreen from '../screens/main/WeeklyRecapScreen';
import NotificationSettingsScreen from '../screens/main/NotificationSettingsScreen';
import RecipesHubScreen from '../screens/main/RecipesHubScreen';
import LogSheet from '../components/LogSheet';
import { trackEvent } from '../utils/analytics';

// Tabs kept for links and notifications that still open them, but not shown in the bar.
const HIDDEN_TAB = { tabBarButton: () => null, tabBarItemStyle: { display: 'none' } };
const EmptyScreen = () => null;

const Tab = createBottomTabNavigator();

// Home Stack
const HomeStack = createNativeStackNavigator();
function HomeStackNavigator() {
  return (
    <HomeStack.Navigator 
      screenOptions={{ 
        headerShown: false,
        animation: 'slide_from_right'
      }}
    >
      <HomeStack.Screen name="HomeMain" component={HomeScreen} />
      <HomeStack.Screen name="ManualInput" component={ManualInputScreen} />
      <HomeStack.Screen name="ScanProcessing" component={ScanProcessingScreen} />
      <HomeStack.Screen name="ScanResults" component={ScanResultsScreen} />
      <HomeStack.Screen name="RecipeResults" component={RecipeResultsScreen} />
      <HomeStack.Screen name="RecipeDetail" component={RecipeDetailScreen} />
      <HomeStack.Screen name="StartCooking" component={StartCookingScreen} />
      <HomeStack.Screen name="RecentRecipes" component={RecentRecipesScreen} />
      <HomeStack.Screen name="RecipeLibrary" component={RecipeLibraryScreen} />
      <HomeStack.Screen name="EatNow" component={EatNowScreen} />
      <HomeStack.Screen name="CarbSwaps" component={CarbSwapsScreen} />
      <HomeStack.Screen name="Challenge" component={ChallengeScreen} />
      <HomeStack.Screen name="LogMeal" component={LogMealScreen} />
      <HomeStack.Screen name="WeeklyRecap" component={WeeklyRecapScreen} />
      <HomeStack.Screen name="LogGlucose" component={LogGlucoseScreen} />
      <HomeStack.Screen name="FoodLog" component={FoodLogScreen} />
      <HomeStack.Screen name="GlucoseInsights" component={GlucoseInsightsScreen} />
      <HomeStack.Screen name="CarbGoal" component={CarbGoalScreen} />
      <HomeStack.Screen name="GlucoseTargets" component={GlucoseTargetsScreen} />
      <HomeStack.Screen name="TodayTip" component={TodayTipScreen} />
      <HomeStack.Screen name="TipsArchive" component={TipsArchiveScreen} />
      <HomeStack.Screen name="PhotoScan" component={PhotoScanScreen} />
      <HomeStack.Screen name="BarcodeScan" component={BarcodeScanScreen} />
      <HomeStack.Screen name="MenuScan" component={MenuScanScreen} />
      <HomeStack.Screen name="ScanMain" component={ScanScreen} />
    </HomeStack.Navigator>
  );
}

// Scan Stack
const ScanStack = createNativeStackNavigator();
function ScanStackNavigator() {
  return (
    <ScanStack.Navigator 
      screenOptions={{ 
        headerShown: false,
        animation: 'slide_from_right'
      }}
    >
      <ScanStack.Screen name="ScanMain" component={ScanScreen} />
      <ScanStack.Screen name="BarcodeScan" component={BarcodeScanScreen} />
      <ScanStack.Screen name="PhotoScan" component={PhotoScanScreen} />
      <ScanStack.Screen name="MenuScan" component={MenuScanScreen} />
      <ScanStack.Screen name="LogMeal" component={LogMealScreen} />
      <ScanStack.Screen name="ScanProcessing" component={ScanProcessingScreen} />
      <ScanStack.Screen name="ScanResults" component={ScanResultsScreen} />
      <ScanStack.Screen name="RecipeResults" component={RecipeResultsScreen} />
      <ScanStack.Screen name="RecipeDetail" component={RecipeDetailScreen} />
      <ScanStack.Screen name="StartCooking" component={StartCookingScreen} />
    </ScanStack.Navigator>
  );
}

// Recipes Stack: browse, saved, recent, meal plan, swaps and the recipe makers.
const RecipesStack = createNativeStackNavigator();
function RecipesStackNavigator() {
  return (
    <RecipesStack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <RecipesStack.Screen name="RecipesHub" component={RecipesHubScreen} />
      <RecipesStack.Screen name="RecipeLibrary" component={RecipeLibraryScreen} />
      <RecipesStack.Screen name="SavedRecipes" component={FavoritesScreen} />
      <RecipesStack.Screen name="RecentRecipes" component={RecentRecipesScreen} />
      <RecipesStack.Screen name="MealPlan" component={DailyPlanScreen} />
      <RecipesStack.Screen name="CarbSwaps" component={CarbSwapsScreen} />
      <RecipesStack.Screen name="ShoppingList" component={ShoppingListScreen} />
      <RecipesStack.Screen name="ManualInput" component={ManualInputScreen} />
      <RecipesStack.Screen name="ScanMain" component={ScanScreen} />
      <RecipesStack.Screen name="MenuScan" component={MenuScanScreen} />
      <RecipesStack.Screen name="ScanProcessing" component={ScanProcessingScreen} />
      <RecipesStack.Screen name="ScanResults" component={ScanResultsScreen} />
      <RecipesStack.Screen name="RecipeResults" component={RecipeResultsScreen} />
      <RecipesStack.Screen name="RecipeDetail" component={RecipeDetailScreen} />
      <RecipesStack.Screen name="StartCooking" component={StartCookingScreen} />
    </RecipesStack.Navigator>
  );
}

// Centre tab button: a raised "+" that opens the log sheet.
function LogTabButton({ onPress }) {
  return (
    <View style={tabStyles.logWrap} pointerEvents="box-none">
      <TouchableOpacity
        style={tabStyles.logButton}
        onPress={onPress}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Log a meal or glucose"
      >
        <Ionicons name="add" size={32} color="white" />
      </TouchableOpacity>
    </View>
  );
}

// Favorites Stack
const FavoritesStack = createNativeStackNavigator();
function FavoritesStackNavigator() {
  return (
    <FavoritesStack.Navigator 
      screenOptions={{ 
        headerShown: false,
        animation: 'slide_from_right'
      }}
    >
      <FavoritesStack.Screen name="FavoritesMain" component={FavoritesScreen} />
      <FavoritesStack.Screen name="RecipeDetail" component={RecipeDetailScreen} />
      <FavoritesStack.Screen name="StartCooking" component={StartCookingScreen} />
    </FavoritesStack.Navigator>
  );
}

// Profile Stack
const ProfileStack = createNativeStackNavigator();
function ProfileStackNavigator() {
  return (
    <ProfileStack.Navigator 
      screenOptions={{ 
        headerShown: false,
        animation: 'slide_from_right'
      }}
    >
      <ProfileStack.Screen name="ProfileMain" component={ProfileScreen} />
      <ProfileStack.Screen name="PersonalInfo" component={PersonalInfoScreen} />
      <ProfileStack.Screen name="FoodPreferences" component={FoodPreferencesScreen} />
      <ProfileStack.Screen name="GlucoseTargets" component={GlucoseTargetsScreen} />
      <ProfileStack.Screen name="ShoppingList" component={ShoppingListScreen} />
      <ProfileStack.Screen name="WeeklyRecap" component={WeeklyRecapScreen} />
      <ProfileStack.Screen name="GlucoseInsights" component={GlucoseInsightsScreen} />
      <ProfileStack.Screen name="FoodLog" component={FoodLogScreen} />
      <ProfileStack.Screen name="LogMeal" component={LogMealScreen} />
      <ProfileStack.Screen name="LogGlucose" component={LogGlucoseScreen} />
      <ProfileStack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
      <ProfileStack.Screen name="Terms" component={TermsScreen} />
      <ProfileStack.Screen name="NotificationSettings" component={NotificationSettingsScreen} />
      <ProfileStack.Screen name="DebugLogs" component={DebugLogsScreen} />
    </ProfileStack.Navigator>
  );
}

export default function MainTabNavigator() {
  const insets = useSafeAreaInsets();
  const [isPremium, setIsPremium] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  // The root stack (this navigator is its "MainTabs" screen). Used by the + sheet: screen
  // listeners only run when a tab fires an event, and the + button never does.
  const rootNavigation = useNavigation();

  const openLogSheet = () => {
    trackEvent('log_sheet_opened');
    setLogOpen(true);
  };
  const handleLogSelect = (option) => {
    setLogOpen(false);
    trackEvent('log_sheet_selected', { method: option.key });
    rootNavigation.navigate('MainTabs', {
      screen: 'Home',
      params: { screen: option.screen, params: option.params, initial: false },
    });
  };

  useEffect(() => {
    let cancelled = false;
    const loadTier = async () => {
      try {
        const token = await AsyncStorage.getItem('userToken');
        if (!token) return;
        const response = await apiFetch(
          `${API_URL}/api/subscriptions/me`,
          { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
          { timeoutMs: 6000 }
        );
        if (!response.ok) return;
        const data = await response.json();
        const status = String(data?.status || '').toLowerCase();
        const premiumNow =
          data?.plan === 'premium' && ['active', 'trialing', 'cancelled', 'canceled'].includes(status);
        if (!cancelled) {
          setIsPremium(Boolean(premiumNow));
        }
      } catch {
        // Ignore.
      }
    };
    loadTier();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textLight,
        tabBarStyle: {
          backgroundColor: Colors.surface,
          borderTopColor: Colors.border,
          paddingTop: 8,
          paddingBottom: Math.max(18, insets.bottom + 14),
          height: 72 + Math.max(0, insets.bottom + 14),
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '500',
        },
        headerShown: false,
        // Optional: Hide tab bar on specific screens
        tabBarHideOnKeyboard: true,
      })}
    >
      <Tab.Screen 
        name="Home" 
        component={HomeStackNavigator}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color} />
          ),
        }}
      />
      
      <Tab.Screen
        name="Recipes"
        component={RecipesStackNavigator}
        options={{
          tabBarLabel: 'Recipes',
          popToTopOnBlur: true,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="restaurant-outline" size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="LogTab"
        component={EmptyScreen}
        options={{
          tabBarLabel: () => null,
          tabBarButton: () => <LogTabButton onPress={openLogSheet} />,
        }}
        listeners={({ navigation }) => {
          return { tabPress: (e) => e.preventDefault() };
        }}
      />

      <Tab.Screen
        name="Guide"
        component={GlucoGuideScreen}
        options={{
          tabBarLabel: 'Guide',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="sparkles-outline" size={size} color={color} />
          ),
        }}
      />
      
      <Tab.Screen 
        name="Profile" 
        component={ProfileStackNavigator}
        options={{
          tabBarLabel: 'Profile',
          popToTopOnBlur: true,
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person-outline" size={size} color={color} />
          ),
        }}
        listeners={({ navigation, route }) => ({
          tabPress: (e) => {
            // Always land on the Profile page itself - also when another tab opened a Profile
            // sub-screen (e.g. Shopping list) as the first screen of this stack.
            const state = route?.state;
            const offTop = state && typeof state.index === 'number' && state.index > 0;
            const wrongRoot = state?.routes?.[0]?.name && state.routes[0].name !== 'ProfileMain';
            if (wrongRoot) {
              e.preventDefault();
              navigation.navigate('Profile', { state: { index: 0, routes: [{ name: 'ProfileMain' }] } });
            } else if (offTop) {
              e.preventDefault();
              navigation.navigate('Profile', { screen: 'ProfileMain' });
            }
          },
        })}
      />

      <Tab.Screen name="Scan" component={ScanStackNavigator} options={HIDDEN_TAB} />
      <Tab.Screen name="Favorites" component={FavoritesStackNavigator} options={HIDDEN_TAB} />
      {isPremium ? <Tab.Screen name="DailyPlan" component={DailyPlanScreen} options={HIDDEN_TAB} /> : null}
    </Tab.Navigator>
    <LogSheet visible={logOpen} onClose={() => setLogOpen(false)} onSelect={handleLogSelect} />
    </>
  );
}

const tabStyles = StyleSheet.create({
  logWrap: { flex: 1, alignItems: 'center' },
  logButton: {
    width: 58,
    height: 58,
    borderRadius: 29,
    marginTop: -20,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: Colors.surface,
    shadowColor: Colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
