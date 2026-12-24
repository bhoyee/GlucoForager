// App.js - COMPLETE FIXED VERSION
import React, { useEffect, useRef, useState } from 'react';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, Animated, DeviceEventEmitter, Linking, LogBox, Modal, Platform, Pressable, StyleSheet, View, Text } from 'react-native';
import { onHomeReady } from './utils/appReady';
import { PostHogProvider } from 'posthog-react-native';

// Import Auth Provider
import { AuthProvider, useAuth } from './context/authContext';
import { configureRevenueCat } from './utils/revenuecat';
import { posthog } from './utils/analytics';
import { startMobileLogUploader } from './utils/mobileLogUploader';
import {
  configureMealReminderNotificationHandler,
  getMealRemindersEnabled,
  syncMealRemindersOnAppStart,
} from './utils/mealReminders';
import { checkForAppUpdate, dismissUpdateForVersion, openStoreForUpdate } from './utils/appUpdate';
import ServiceStatusBanner from './components/ServiceStatusBanner';
import RatingPrompt from './components/RatingPrompt';
import { AFTER_MEAL_CHECK_TYPE } from './utils/afterMealCheck';
import NotificationPrompt, { NOTIFICATION_PROMPT_KEY } from './components/NotificationPrompt';
import { FIRST_MEAL_EVENT, takeFirstMealStep } from './utils/firstMeal';
import HeardFromPrompt, { shouldAskHeardFrom } from './components/HeardFromPrompt';
import { markNotificationsReasked, shouldReaskNotifications } from './utils/comebackPrompt';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Import screens
import SplashScreen from './screens/SplashScreen';
import OnboardingScreen from './screens/onboarding/OnboardingScreen';
import LoginScreen from './screens/auth/LoginScreen';
import SignUpScreen from './screens/auth/SignUpScreen';
import ForgotPasswordScreen from './screens/auth/ForgotPasswordScreen';
import PremiumDetailsScreen from './screens/auth/PremiumDetailsScreen';
import TermsScreen from './screens/main/TermsScreen';
import PrivacyPolicyScreen from './screens/main/PrivacyPolicyScreen';
import FoodPreferencesScreen from './screens/main/FoodPreferencesScreen';

// Import main app
import MainTabNavigator from './navigation/MainTabNavigator';

const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef();

// "Time for a glucose check" notification -> Log glucose, pre-tagged as after a meal.
// Meal reminder -> log a meal; evening summary / server pushes -> the screen they name.
const NOTIFICATION_SCREENS = new Set(['LogMeal', 'FoodLog', 'LogGlucose', 'PhotoScan', 'HomeMain', 'Challenge', 'WeeklyRecap']);
function openFromNotification(response) {
  const data = response?.notification?.request?.content?.data || {};
  if (!navigationRef.isReady()) return false;
  const openInHome = (screen, params) =>
    navigationRef.navigate('MainTabs', { screen: 'Home', params: { screen, params, initial: false } });
  if (data.type === AFTER_MEAL_CHECK_TYPE) {
    openInHome('LogGlucose', { context: 'after_meal' });
    return true;
  }
  if (data.kind === 'meal_reminder') {
    openInHome('LogMeal');
    return true;
  }
  if (typeof data.deeplink === 'string' && NOTIFICATION_SCREENS.has(data.deeplink)) {
    openInHome(data.deeplink);
    return true;
  }
  return false;
}

// Universal Links / App Links config - lets a tapped https://www.glucoforager.com/resubscribe
// link (e.g. from the win-back email sequence) open straight to the in-app paywall instead of
// a browser, once the native associatedDomains/intentFilters (app.json) verify against the
// .well-known files hosted on the site. Only takes effect for users on a build that includes
// those native entries - see app.json for the Team ID / signing fingerprint that still need
// filling in before verification will actually pass.
const linking = {
  prefixes: ['https://www.glucoforager.com', 'https://glucoforager.com'],
  config: {
    screens: {
      MainTabs: {
        screens: {
          Profile: {
            screens: {
              ProfileMain: 'resubscribe',
            },
          },
        },
      },
    },
  },
};

// PostHog's screen-autocapture hook reads React Navigation's context, so this must
// wrap content INSIDE <NavigationContainer>, not around it. Skips wrapping entirely
// when analytics isn't configured (posthog is null) rather than constructing a
// client with an empty API key.
function AnalyticsBoundary({ children }) {
  if (!posthog) return children;
  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}

const devLog = (...args) => {
  if (!__DEV__) return;
  // eslint-disable-next-line no-console
  console.log(...args);
};

function AuthStack() {
  devLog('Rendering AuthStack');
  return (
    <Stack.Navigator 
      initialRouteName="Onboarding"
      screenOptions={{ headerShown: false }}
    >
      <Stack.Screen name="Onboarding" component={OnboardingScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="SignUp" component={SignUpScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="PremiumDetails" component={PremiumDetailsScreen} />
      <Stack.Screen name="Terms" component={TermsScreen} />
      <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
    </Stack.Navigator>
  );
}

function AppNavigator() {
  devLog('AppNavigator rendering');
  
  // Add safety check for useAuth
  let authContext;
  try {
    authContext = useAuth();
  } catch (error) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.error('Error accessing auth context:', error);
    }
    // Return a fallback UI or null
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Text>Error loading app</Text>
      </View>
    );
  }

  const {
    userToken,
    isLoading,
    needsFoodProfileOnboarding,
    hasFeatureAccess,
    daysSinceLastVisit,
  } = authContext || {};
  const [minimumSplashDone, setMinimumSplashDone] = useState(false);
  const [updatePrompt, setUpdatePrompt] = useState(null);
  const [mealPromptVisible, setMealPromptVisible] = useState(false);
  const [comebackPrompt, setComebackPrompt] = useState(false);
  // First open after sign-up: "How did you hear about us?", then the notification prompt.
  const [heardFromVisible, setHeardFromVisible] = useState(false);
  const [promptStep, setPromptStep] = useState(0);
  // New users: heard-from -> "Log your first meal" -> notification prompt (with that meal).
  const [firstMealDone, setFirstMealDone] = useState(null);
  const firstMealOpened = useRef(false);
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(FIRST_MEAL_EVENT, (event) => {
      // Let the meal screen close before the prompt opens.
      setTimeout(() => setFirstMealDone({ meal: event?.outcome === 'logged' ? event.meal : null }), 500);
    });
    return () => sub.remove();
  }, []);

  // Handles taps while the app is running, and the tap that cold-started it.
  useEffect(() => {
    if (!userToken || isLoading || !minimumSplashDone) return undefined;
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    const pending = Platform.OS === 'web' ? null : Notifications.getLastNotificationResponse?.();
    if (pending && openFromNotification(pending)) Notifications.clearLastNotificationResponse?.();
    return () => sub.remove();
  }, [userToken, isLoading, minimumSplashDone]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMinimumSplashDone(true);
    }, 1200);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isLoading || !minimumSplashDone) return;
    let cancelled = false;
    const run = async () => {
      try {
        devLog('[AppUpdate] Checking for app update...');
        const result = await checkForAppUpdate();
        devLog('[AppUpdate] Update check result', result);
        if (!cancelled && result?.available) {
          setUpdatePrompt(result);
        }
      } catch {
        // Ignore.
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [isLoading, minimumSplashDone]);

  useEffect(() => {
    if (isLoading || !minimumSplashDone) return;
    if (!userToken) return;
    if (needsFoodProfileOnboarding) return;
    if (updatePrompt?.available) return;
    let cancelled = false;

    const run = async () => {
      try {
        if (promptStep === 0) {
          const ask = await shouldAskHeardFrom().catch(() => false);
          if (cancelled) return;
          if (ask) {
            setHeardFromVisible(true);
            return;
          }
        }
        if (!firstMealDone) {
          if (firstMealOpened.current) return; // still on the first-meal screen
          const step = await takeFirstMealStep();
          if (cancelled) return;
          if (step === 'show' && navigationRef.isReady()) {
            firstMealOpened.current = true;
            navigationRef.navigate('MainTabs', {
              screen: 'Home',
              params: { screen: 'LogMeal', params: { firstMeal: true }, initial: false },
            });
            return; // the notification prompt comes after the first meal
          }
        }
        const [enabled, prompted] = await Promise.all([
          getMealRemindersEnabled(),
          AsyncStorage.getItem(NOTIFICATION_PROMPT_KEY).then((v) => v === '1'),
        ]);
        // Back after 30+ days without notifications on: ask once more ("Welcome back").
        const comeback = !enabled && prompted && !firstMealDone && (await shouldReaskNotifications(daysSinceLastVisit));
        if (!cancelled && !enabled && (!prompted || comeback)) {
          if (comeback) {
            await markNotificationsReasked();
            setComebackPrompt(true);
          }
          setMealPromptVisible(true);
        } else if (!cancelled && firstMealDone) {
          // Notifications already answered: just confirm the first meal.
          const meal = firstMealDone.meal;
          setFirstMealDone(null);
          if (meal) {
            Alert.alert(
              `Logged: ${meal.name}`,
              meal.carbs != null ? `${meal.carbsEstimated ? 'About ' : ''}${Math.round(meal.carbs)}g carbs added to today.` : 'Added to your food log.'
            );
          }
        }
      } catch {
        // Ignore.
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [daysSinceLastVisit, firstMealDone, isLoading, minimumSplashDone, needsFoodProfileOnboarding, promptStep, updatePrompt?.available, userToken]);

  // Cold start: keep the branded splash over the app until Home has its first data (max 5s),
  // then fade it out - no blank "Loading..." screen in between.
  const [splashOverlay, setSplashOverlay] = useState(true);
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (isLoading || !minimumSplashDone || !splashOverlay) return undefined;
    if (!userToken || needsFoodProfileOnboarding) {
      setSplashOverlay(false);
      return undefined;
    }
    let done = false;
    const hide = () => {
      if (done) return;
      done = true;
      Animated.timing(overlayOpacity, { toValue: 0, duration: 300, useNativeDriver: true }).start(() =>
        setSplashOverlay(false)
      );
    };
    const unsubscribe = onHomeReady(hide);
    const fallback = setTimeout(hide, 5000);
    return () => {
      unsubscribe();
      clearTimeout(fallback);
    };
  }, [isLoading, minimumSplashDone, needsFoodProfileOnboarding, overlayOpacity, splashOverlay, userToken]);

  devLog('AppNavigator state:', { isLoading, hasToken: Boolean(userToken), hasAuthContext: !!authContext });

  if (isLoading || !minimumSplashDone) {
    devLog('Showing SplashScreen');
    return <SplashScreen />;
  }

  devLog('Showing main navigation. User token:', userToken ? 'Present' : 'None');

  return (
    <View style={{ flex: 1, backgroundColor: '#FEFDF3' }}>
    <NavigationContainer
      linking={linking}
      ref={navigationRef}
      onReady={() => {
        const pending = userToken && Platform.OS !== 'web' ? Notifications.getLastNotificationResponse?.() : null;
        if (pending && openFromNotification(pending)) Notifications.clearLastNotificationResponse?.();
      }}
    >
    <AnalyticsBoundary>
      <HeardFromPrompt
        visible={heardFromVisible}
        onClose={() => {
          setHeardFromVisible(false);
          // Give the first sheet time to fade before the notification prompt.
          setTimeout(() => setPromptStep(1), 600);
        }}
      />
      <NotificationPrompt
        visible={mealPromptVisible}
        meal={firstMealDone?.meal || null}
        comeback={comebackPrompt}
        onClose={() => {
          setMealPromptVisible(false);
          setComebackPrompt(false);
          setFirstMealDone(null);
        }}
      />
      <Modal
        transparent
        visible={Boolean(updatePrompt?.available)}
        animationType="fade"
        onRequestClose={() => {
          if (updatePrompt?.latestVersion) {
            dismissUpdateForVersion(updatePrompt.latestVersion);
          }
          setUpdatePrompt(null);
        }}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 }}
          onPress={() => {
            if (updatePrompt?.latestVersion) {
              dismissUpdateForVersion(updatePrompt.latestVersion);
            }
            setUpdatePrompt(null);
          }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: 'white',
              borderRadius: 16,
              padding: 18,
              maxWidth: 520,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: '700', color: '#0C1824' }}>Update available</Text>
            <Text style={{ marginTop: 8, color: '#374151', lineHeight: 20 }}>
              A newer version of GlucoForager is available. Please update to get the latest fixes and improvements.
            </Text>
            <Text style={{ marginTop: 10, color: '#6B7280' }}>
              Current: {updatePrompt?.currentVersion || '--'} • Latest: {updatePrompt?.latestVersion || '--'}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
              <Pressable
                onPress={() => {
                  if (updatePrompt?.latestVersion) {
                    dismissUpdateForVersion(updatePrompt.latestVersion);
                  }
                  setUpdatePrompt(null);
                }}
                style={{
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  backgroundColor: '#F3F4F6',
                }}
              >
                <Text style={{ fontWeight: '700', color: '#111827' }}>Later</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await openStoreForUpdate(updatePrompt?.storeUrl);
                }}
                style={{
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  backgroundColor: '#1D7C7A',
                }}
              >
                <Text style={{ fontWeight: '700', color: 'white' }}>Update</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {userToken ? (
          needsFoodProfileOnboarding ? (
            <>
              <Stack.Screen
                name="FoodPreferencesOnboarding"
                component={FoodPreferencesScreen}
                initialParams={{ forced: true }}
              />
              <Stack.Screen name="Terms" component={TermsScreen} />
              <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
            </>
          ) : (
            <>
              <Stack.Screen name="MainTabs" component={MainTabNavigator} />
              <Stack.Screen name="Terms" component={TermsScreen} />
              <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
            </>
          )
        ) : (
          <Stack.Screen name="Auth" component={AuthStack} />
        )}
      </Stack.Navigator>
    </AnalyticsBoundary>
    </NavigationContainer>
    {splashOverlay ? (
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: overlayOpacity }]}>
        <SplashScreen continued />
      </Animated.View>
    ) : null}
    </View>
  );
}

function RevenueCatBootstrap() {
  useEffect(() => {
    // Configure RevenueCat exactly once per session (anonymous).
    // Logged-in identity is linked later when needed (e.g. before purchase/customer center).
    const boot = async () => {
      try {
        await configureRevenueCat();
      } catch (error) {
        // Never crash the app if RevenueCat fails in review/sandbox.
      }
    };
    boot();
  }, []);

  return null;
}

function MealRemindersBootstrap() {
  useEffect(() => {
    configureMealReminderNotificationHandler();
    const boot = async () => {
      try {
        await syncMealRemindersOnAppStart();
      } catch {
        // Never crash the app if scheduling fails.
      }
    };
    boot();
  }, []);

  return null;
}

export default function App() {
  devLog('App component rendering');

  useEffect(() => {
    LogBox.ignoreLogs(['[RevenueCat]']);
  }, []);

  useEffect(() => {
    const stopUploader = startMobileLogUploader();
    return () => {
      if (typeof stopUploader === 'function') {
        stopUploader();
      }
    };
  }, []);
  
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RevenueCatBootstrap />
        <MealRemindersBootstrap />
        <AppNavigator />
        <ServiceStatusBanner />
        <RatingPrompt />
      </AuthProvider>
    </SafeAreaProvider>
  );
}


