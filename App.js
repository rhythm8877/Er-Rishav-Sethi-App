import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, ToastAndroid, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import BlogDetailScreen from './src/BlogDetailScreen';
import BlogsScreen from './src/BlogsScreen';
import ConnectScreen from './src/ConnectScreen';
import { UserProvider, useUser } from './src/context/UserContext';
import EditProfileScreen from './src/EditProfileScreen';
import EventDetailScreen from './src/EventDetailScreen';
import HomeScreen from './src/HomeScreen';
import LoginScreen from './src/LoginScreen';
import OfflineScreen from './src/OfflineScreen';
import ProfileScreen from './src/ProfileScreen';
import SignupScreen from './src/SignupScreen';
import SplashScreen from './src/SplashScreen';

function AppContent() {
  const [currentScreen, setCurrentScreen] = useState('Splash');
  const { isAuthenticated, isSkipped, loading } = useUser();
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [selectedBlog, setSelectedBlog] = useState(null);
  const [previousScreen, setPreviousScreen] = useState(null);
  const [isOffline, setIsOffline] = useState(false);
  const [hasCheckedNetwork, setHasCheckedNetwork] = useState(false);
  const [isFirstLaunch, setIsFirstLaunch] = useState(null); // null = checking, true/false = determined
  const backPressCount = useRef(0);
  const backPressTimer = useRef(null);
  // Use ref to track currentScreen without making navigateToScreen depend on it
  const currentScreenRef = useRef('Splash');
  const isRetryingRef = useRef(false); // Prevent multiple simultaneous retry attempts
  const hasNavigatedFromOfflineRef = useRef(false); // Track if we've already navigated from offline screen
  
  // Screen persistence: Keep screens mounted but hidden to preserve state on iOS
  // For iOS, we keep all main screens mounted to prevent remounting
  const [mountedScreens, setMountedScreens] = useState(new Set(['Splash']));
  const screensRef = useRef({});
  
  // Main screens that should persist (not detail screens)
  const MAIN_SCREENS = ['Home', 'Blogs', 'Connect', 'Profile'];
  
  // Keep main screens always mounted on both iOS and Android to prevent remounting
  // This ensures state persistence when navigating between tabs
  useEffect(() => {
    setMountedScreens(prev => {
      const newSet = new Set(prev);
      MAIN_SCREENS.forEach(screen => newSet.add(screen));
      return newSet;
    });
  }, []);

  // Check if this is the first app launch
  useEffect(() => {
    const checkFirstLaunch = async () => {
      try {
        const hasLaunched = await AsyncStorage.getItem('hasLaunchedApp');
        setIsFirstLaunch(hasLaunched === null);
        
        // Mark app as launched if it's the first time
        if (hasLaunched === null) {
          await AsyncStorage.setItem('hasLaunchedApp', 'true');
        }
      } catch (error) {
        console.error('Error checking first launch:', error);
        setIsFirstLaunch(false); // Default to false on error
      }
    };
    checkFirstLaunch();
  }, []);

  // Handle retry connection from offline screen
  const handleRetryConnectionRef = useRef(null);
  const handleRetryConnection = useCallback(async () => {
    // Prevent multiple simultaneous retry attempts
    if (isRetryingRef.current) {
      return;
    }
    
    // Prevent navigation if we've already navigated from offline screen
    if (hasNavigatedFromOfflineRef.current && currentScreen !== 'Offline') {
      return;
    }
    
    isRetryingRef.current = true;
    
    try {
      const state = await NetInfo.fetch();
      if (state.isConnected) {
        // Only navigate if we're still on the offline screen
        if (currentScreen === 'Offline' && !hasNavigatedFromOfflineRef.current) {
          hasNavigatedFromOfflineRef.current = true;
          
          // Set offline state to false AFTER navigation decision to prevent triggering other effects
          setIsOffline(false);
          
          // Return user to the screen they were on before going offline
          const target = currentScreenRef.current && currentScreenRef.current !== 'Offline' && currentScreenRef.current !== 'Splash'
            ? currentScreenRef.current
            : (isFirstLaunch === true ? 'Login' : (isAuthenticated || isSkipped ? 'Home' : 'Login'));
          navigateToScreen(target);
        }
      } else {
        // Still offline, show alert
        if (Platform.OS === 'android') {
          ToastAndroid.show('No internet connection', ToastAndroid.SHORT);
        } else {
          // iOS - could use Alert here if needed, but ToastAndroid is Android-only
          console.log('No internet connection');
        }
      }
    } finally {
      // Reset retry flag after a delay to allow navigation to complete
      setTimeout(() => {
        isRetryingRef.current = false;
      }, 1000);
    }
  }, [isFirstLaunch, navigateToScreen, currentScreen]);

  // Update ref whenever handleRetryConnection changes
  useEffect(() => {
    handleRetryConnectionRef.current = handleRetryConnection;
  }, [handleRetryConnection]);

  // Check network connectivity and monitor changes
  useEffect(() => {
    // Initial network check
    const checkNetwork = async () => {
      const state = await NetInfo.fetch();
      setIsOffline(!state.isConnected);
      setHasCheckedNetwork(true);
    };
    
    checkNetwork();

    // Subscribe to network state changes
    const unsubscribe = NetInfo.addEventListener(state => {
      const offline = !state.isConnected;
      setIsOffline(offline);
      
      // If network comes back while on offline screen, auto-retry (but only once)
      // Store screen before going offline so we can return to it
      if (!offline && currentScreen === 'Offline' && handleRetryConnectionRef.current && !hasNavigatedFromOfflineRef.current && !isRetryingRef.current) {
        // Use a small delay to ensure state is stable and prevent race conditions
        setTimeout(() => {
          if (currentScreen === 'Offline' && handleRetryConnectionRef.current && !hasNavigatedFromOfflineRef.current && !isRetryingRef.current) {
            handleRetryConnectionRef.current();
          }
        }, 300);
      }
      
      // If network is lost while using the app, show offline screen
      // Store the current screen before going offline so we can return to it
      if (offline && currentScreen !== 'Splash' && currentScreen !== 'Offline') {
        // Store the current screen before going offline
        const screenToRestore = currentScreen;
        currentScreenRef.current = screenToRestore;
        hasNavigatedFromOfflineRef.current = false; // Reset flag when going offline
        navigateToScreen('Offline');
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScreen]);

  // Update ref whenever currentScreen changes
  useEffect(() => {
    currentScreenRef.current = currentScreen;
    
    // Reset navigation flag when leaving offline screen naturally (not through retry)
    if (currentScreen !== 'Offline' && currentScreen !== 'Splash') {
      // Only reset if we're navigating to a different screen (not from retry)
      // The retry function sets hasNavigatedFromOfflineRef, so we won't reset in that case
      if (!hasNavigatedFromOfflineRef.current) {
        // This means we navigated away from offline screen through normal flow
        // No need to reset as it's already false
      }
    }
  }, [currentScreen]);

  // Memoize navigateToScreen to ensure stable reference for callback dependencies
  // Uses ref for currentScreen to avoid dependency that would recreate callbacks
  const navigateToScreen = useCallback((screen) => {
    // Reset back press counter when navigating
    backPressCount.current = 0;
    if (backPressTimer.current) {
      clearTimeout(backPressTimer.current);
      backPressTimer.current = null;
    }

    const prevScreen = currentScreenRef.current;

    // Track previous screen for detail screens
    if (screen === 'EventDetail' || screen === 'BlogDetail') {
      setPreviousScreen(prevScreen);
    } else {
      // Clear previous screen when navigating away from detail screens
      if (prevScreen === 'EventDetail' || prevScreen === 'BlogDetail') {
        setPreviousScreen(null);
      }
    }
    
    // Keep screen mounted for persistence (both iOS and Android)
    // Always keep main screens mounted to prevent remounting and state loss
    if (MAIN_SCREENS.includes(screen)) {
      setMountedScreens(prev => {
        const newSet = new Set(prev);
        newSet.add(screen);
        return newSet;
      });
    } else {
      setMountedScreens(prev => new Set([...prev, screen]));
    }
    currentScreenRef.current = screen;
    setCurrentScreen(screen);
  }, []); // No dependencies - uses ref for currentScreen

  // Handle Android back button
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      // Detail screens: navigate back to previous screen
      if (currentScreen === 'EventDetail' || currentScreen === 'BlogDetail') {
        if (previousScreen) {
          navigateToScreen(previousScreen);
          return true; // Prevent default back behavior
        }
        return false; // Allow default if no previous screen
      }

      // Main screens: double-tap to exit
      if (currentScreen === 'Splash') {
        return true; // Prevent exit from splash
      }

      // Double-tap to exit logic for all main screens
      backPressCount.current += 1;

      if (backPressCount.current === 1) {
        // First press - show toast message and set timer to reset counter
        ToastAndroid.show('Press again to exit', ToastAndroid.SHORT);
        if (backPressTimer.current) {
          clearTimeout(backPressTimer.current);
        }
        backPressTimer.current = setTimeout(() => {
          backPressCount.current = 0;
        }, 2000); // 2 second window for double-tap
        return true; // Prevent default on first press
      } else if (backPressCount.current === 2) {
        // Second press within 2 seconds - exit app
        if (backPressTimer.current) {
          clearTimeout(backPressTimer.current);
        }
        backPressCount.current = 0;
        BackHandler.exitApp();
        return true;
      }

      return false;
    });

    return () => {
      backHandler.remove();
      if (backPressTimer.current) {
        clearTimeout(backPressTimer.current);
      }
    };
  }, [currentScreen, previousScreen]);

  // Check auth state and navigate accordingly after splash
  useEffect(() => {
    // Only navigate from Splash screen, and don't navigate if we're in the middle of retrying from offline
    if (!loading && currentScreen === 'Splash' && hasCheckedNetwork && isFirstLaunch !== null && !isRetryingRef.current) {
      // Wait briefly for splash animation (handled by SplashScreen)
      const splashTimer = setTimeout(() => {
        // Don't navigate if we've already navigated from offline screen (user might have retried)
        if (hasNavigatedFromOfflineRef.current) {
          return;
        }
        
        // Check network before navigation
        if (isOffline) {
          // Reset navigation flag when showing offline screen from splash
          hasNavigatedFromOfflineRef.current = false;
          // Show offline screen (will handle navigation on retry)
          navigateToScreen('Offline');
        } else {
          // Network is available - navigate normally based on auth state
          // Reset navigation flag when navigating normally
          hasNavigatedFromOfflineRef.current = false;
          if (isAuthenticated || isSkipped) {
            navigateToScreen('Home');
          } else {
            navigateToScreen('Login');
          }
        }
      }, 1500);
      
      return () => clearTimeout(splashTimer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, isAuthenticated, isSkipped, currentScreen, isOffline, hasCheckedNetwork, isFirstLaunch]);

  // Handle auth state changes - navigate to Login when user signs out
  useEffect(() => {
    // Only handle logout navigation - Login/Signup screens handle their own navigation on login
    // Don't navigate if we're on Offline screen (handled separately)
    // Don't navigate if we're currently retrying from offline (would cause flickering)
    if (!loading && 
        currentScreen !== 'Splash' && 
        currentScreen !== 'Login' && 
        currentScreen !== 'Signup' && 
        currentScreen !== 'Offline' &&
        !isRetryingRef.current &&
        !hasNavigatedFromOfflineRef.current) {
      if (!isAuthenticated && !isSkipped) {
        // User logged out - navigate to Login screen
        navigateToScreen('Login');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, isSkipped, loading, currentScreen]);

  // Memoize navigation callbacks to prevent unnecessary re-renders of memoized screens
  // These stable references ensure HomeScreen and other screens don't re-render when props don't actually change
  const handleNavigateToBlogs = useCallback(() => navigateToScreen('Blogs'), [navigateToScreen]);
  const handleNavigateToConnect = useCallback(() => navigateToScreen('Connect'), [navigateToScreen]);
  const handleNavigateToProfile = useCallback(() => navigateToScreen('Profile'), [navigateToScreen]);
  const handleNavigateToHome = useCallback(() => navigateToScreen('Home'), [navigateToScreen]);
  const handleNavigateToLogin = useCallback(() => navigateToScreen('Login'), [navigateToScreen]);
  const handleNavigateToSignup = useCallback(() => navigateToScreen('Signup'), [navigateToScreen]);
  const handleNavigateToEditProfile = useCallback(() => navigateToScreen('EditProfile'), [navigateToScreen]);
  
  // For event detail, need to wrap with setSelectedEvent
  const handleNavigateToEventDetail = useCallback((ev) => {
    setSelectedEvent(ev);
    navigateToScreen('EventDetail');
  }, [navigateToScreen]);
  
  // For blog detail, need to wrap with setSelectedBlog
  const handleNavigateToBlogDetail = useCallback((blog) => {
    setSelectedBlog(blog);
    navigateToScreen('BlogDetail');
  }, [navigateToScreen]);

  // Render screen component with persistence
  const renderScreenComponent = (screenName) => {
    const isVisible = screenName === currentScreen;
    
    // Use absolute positioning for cross-platform compatibility
    // Use opacity with collapsable={false} to prevent view recycling on both platforms
    // The key is to keep the view in the hierarchy but hidden
    const containerStyle = {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      flex: 1,
      opacity: isVisible ? 1 : 0,
      zIndex: isVisible ? 1 : 0,
      // Prevent view recycling on both platforms
      overflow: !isVisible ? 'hidden' : 'visible',
      // Android-specific: Prevent view detachment and maintain hardware acceleration
      ...(Platform.OS === 'android' && !isVisible
        ? {
            // Keep view attached to view hierarchy even when hidden
            elevation: 0,
            backgroundColor: 'transparent',
            // Prevent Android from recycling this view
            transform: [{ scale: 1 }],
          }
        : {}
      ),
    };
    
    switch (screenName) {
      case 'Splash':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <SplashScreen navigateToLogin={handleNavigateToLogin} navigateToHome={handleNavigateToHome} />
          </View>
        );
      case 'Offline':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <OfflineScreen onRetry={handleRetryConnection} />
          </View>
        );
      case 'Login':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <LoginScreen 
              navigateToSignup={handleNavigateToSignup} 
              navigateToHome={handleNavigateToHome}
              isVisible={isVisible}
            />
          </View>
        );
      case 'Signup':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <SignupScreen navigateToLogin={handleNavigateToLogin} navigateToHome={handleNavigateToHome} />
          </View>
        );
      case 'Home':
        return (
          <View 
            key={screenName} 
            style={containerStyle} 
            pointerEvents={isVisible ? 'auto' : 'none'} 
            collapsable={false}
            removeClippedSubviews={false}
            renderToHardwareTextureAndroid={Platform.OS === 'android'}
            needsOffscreenAlphaCompositing={Platform.OS === 'android'}
          >
            <HomeScreen 
              navigateToBlogs={handleNavigateToBlogs} 
              navigateToConnect={handleNavigateToConnect} 
              navigateToProfile={handleNavigateToProfile} 
              navigateToEventDetail={handleNavigateToEventDetail}
              isVisible={isVisible}
            />
          </View>
        );
      case 'Blogs':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <BlogsScreen 
              navigateToHome={handleNavigateToHome} 
              navigateToConnect={handleNavigateToConnect} 
              navigateToProfile={handleNavigateToProfile} 
              navigateToBlogDetail={handleNavigateToBlogDetail}
              isVisible={isVisible}
            />
          </View>
        );
      case 'Connect':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <ConnectScreen 
              navigateToHome={handleNavigateToHome} 
              navigateToBlogs={handleNavigateToBlogs} 
              navigateToProfile={handleNavigateToProfile}
              isVisible={isVisible}
            />
          </View>
        );
      case 'Profile':
        return (
          <View 
            key={screenName} 
            style={containerStyle} 
            pointerEvents={isVisible ? 'auto' : 'none'} 
            collapsable={false}
            removeClippedSubviews={false}
            renderToHardwareTextureAndroid={Platform.OS === 'android'}
            needsOffscreenAlphaCompositing={Platform.OS === 'android'}
          >
            <ProfileScreen
              navigateToHome={handleNavigateToHome}
              navigateToBlogs={handleNavigateToBlogs}
              navigateToConnect={handleNavigateToConnect}
              navigateToLogin={handleNavigateToLogin}
              navigateToSignup={handleNavigateToSignup}
              navigateToEditProfile={handleNavigateToEditProfile}
            />
          </View>
        );
      case 'EditProfile':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <EditProfileScreen
              onBack={handleNavigateToProfile}
            />
          </View>
        );
      case 'EventDetail':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <EventDetailScreen
              event={selectedEvent}
              onBack={handleNavigateToHome}
            />
          </View>
        );
      case 'BlogDetail':
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <BlogDetailScreen
              blog={selectedBlog}
              onBack={handleNavigateToBlogs}
            />
          </View>
        );
      default:
        return (
          <View key={screenName} style={containerStyle} pointerEvents={isVisible ? 'auto' : 'none'} collapsable={false}>
            <LoginScreen navigateToSignup={handleNavigateToSignup} navigateToHome={handleNavigateToHome} />
          </View>
        );
    }
  };

  // Render all mounted screens, but only show the current one
  // Always include Offline screen in mounted screens
  const allMountedScreens = new Set(mountedScreens);
  allMountedScreens.add('Offline');
  
  return (
    <View style={{ flex: 1 }} collapsable={false}>
      {Array.from(allMountedScreens).map((screenName) => renderScreenComponent(screenName))}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <UserProvider>
        <AppContent />
      </UserProvider>
    </SafeAreaProvider>
  );
}
