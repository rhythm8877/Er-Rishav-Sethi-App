import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { signOut } from 'firebase/auth';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUser } from './context/UserContext';
import { auth } from './firebaseConfig';

const { width } = Dimensions.get('window');
const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

const IS_TABLET = width >= 768;

export default function ProfileScreen({ navigateToHome, navigateToBlogs, navigateToConnect, navigateToLogin, navigateToSignup, navigateToEditProfile }) {
  const { user, userData, isAuthenticated, profileImageUrl, loading: authLoading } = useUser();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState(false);

  const inactiveColor = '#666';
  const activeColor = '#7C3AED';

  // Reset loading state appropriately based on auth state
  useEffect(() => {
    if (isAuthenticated && userData) {
      // Reset image loading error state when new profile data is loaded
      if (userData.profileImageUrl || profileImageUrl || user?.photoURL) {
        setImageError(false);
      }
      setLoading(false);
    } else if (!isAuthenticated && !authLoading) {
      // User is not authenticated (guest user) - stop loading immediately
      // Don't wait for userData, just show the guest profile screen
      setLoading(false);
    }
  }, [isAuthenticated, userData, profileImageUrl, user?.photoURL, authLoading]);

  // Also clear loading on initial mount if user is already a guest
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setLoading(false);
    }
  }, [authLoading, isAuthenticated]);
  
  // Reset image error when profile image URL changes
  useEffect(() => {
    if (profileImageUrl_memo) {
      setImageError(false);
    }
  }, [profileImageUrl_memo]);

  const handleSignOut = async () => {
    try {
      // Don't set loading here - let the auth state change handle it
      // Setting loading here causes the profile screen to show loading even for guest users
      await signOut(auth);
      // Don't navigate manually - let App.js handle navigation via auth state change
      // This ensures LoginScreen gets proper reset
      // The loading state will be cleared by the useEffect when auth state updates
    } catch (error) {
      console.error('Error signing out:', error);
      setLoading(false);
      Alert.alert("Error", "Failed to sign out. Please try again.");
    }
  };

  const handleEditProfile = () => {
    navigateToEditProfile();
  };

  const handlePrivacyPolicy = async () => {
    try {
      const url = 'https://nititechnologies.in/er-rishav-sethi/privacy-policy';
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Error', 'Unable to open the privacy policy page.');
      }
    } catch (error) {
      console.error('Error opening privacy policy:', error);
      Alert.alert('Error', 'Unable to open the privacy policy page.');
    }
  };

  const handleAccountDeletion = async () => {
    try {
      const url = 'https://nititechnologies.in/er-rishav-sethi/account-deletion';
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Error', 'Unable to open the account deletion page.');
      }
    } catch (error) {
      console.error('Error opening account deletion:', error);
      Alert.alert('Error', 'Unable to open the account deletion page.');
    }
  };

  // Get the best profile image available - memoized to prevent unnecessary recalculations
  const profileImageUrl_memo = useMemo(() => {
    if (userData?.profileImageUrl && userData.profileImageUrl.trim() !== '') {
      return userData.profileImageUrl;
    } else if (profileImageUrl) {
      return profileImageUrl;
    } else if (user?.photoURL) {
      return user.photoURL;
    }
    return null;
  }, [userData?.profileImageUrl, profileImageUrl, user?.photoURL]);

  // Memoize image source to prevent object recreation on each render
  const avatarImageSource = useMemo(() => {
    if (profileImageUrl_memo) {
      return { uri: profileImageUrl_memo };
    }
    return null;
  }, [profileImageUrl_memo]);

  // Render different content based on login state
  const renderContent = () => {
    if (isAuthenticated) {
      // User is authenticated - show profile with available data
      const displayData = userData ? {
        ...userData,
        // Normalize phone field across possible keys
        phone: userData.phone || userData.phoneNumber || userData.contact || '',
      } : {
        fullName: user?.displayName || 'User',
        email: user?.email || '',
        phone: '',
        gender: 'Male',
      };
      
      return (
        <View style={styles.profileContainer}>
          <View style={styles.avatarContainer}>
            {profileImageUrl_memo ? (
              <View 
                style={styles.avatarWrapper}
                collapsable={false}
                removeClippedSubviews={false}
                renderToHardwareTextureAndroid={Platform.OS === 'android'}
                needsOffscreenAlphaCompositing={Platform.OS === 'android'}
              >
                <Image 
                  source={avatarImageSource}
                  style={styles.avatar}
                  contentFit="cover"
                  transition={0}
                  cachePolicy="memory-disk"
                  priority="high"
                  onError={() => {
                    setImageError(true);
                    console.log('Failed to load profile image:', profileImageUrl_memo);
                  }}
                  key={profileImageUrl_memo || 'profile-placeholder'}
                />
                {imageError && (
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarPlaceholderText}>
                      {displayData.fullName ? displayData.fullName.charAt(0).toUpperCase() : 'U'}
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarPlaceholderText}>
                  {displayData.fullName ? displayData.fullName.charAt(0).toUpperCase() : 'U'}
                </Text>
              </View>
            )}
          </View>
          
          <View style={styles.infoContainer}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Name</Text>
              <Text style={styles.infoValue}>{displayData.fullName || ''}</Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Email</Text>
              <Text style={styles.infoValue}>{displayData.email || ''}</Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Phone</Text>
              <Text style={styles.infoValue}>{displayData.phone || ''}</Text>
            </View>
            
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Gender</Text>
              <Text style={styles.infoValue}>{displayData.gender || ''}</Text>
            </View>
          </View>
          
          <View style={styles.buttonContainer}>
            <TouchableOpacity style={styles.editButton} onPress={handleEditProfile}>
              <Ionicons name="pencil" size={18} color="#fff" />
              <Text style={styles.editButtonText}>Edit Profile</Text>
            </TouchableOpacity>
            
            <TouchableOpacity style={styles.signOutButton} onPress={handleSignOut}>
              <Ionicons name="log-out-outline" size={18} color="#fff" />
              <Text style={styles.signOutButtonText}>Sign Out</Text>
            </TouchableOpacity>
            
            <View style={styles.linkButtonsContainer}>
              <TouchableOpacity style={styles.linkButton} onPress={handlePrivacyPolicy}>
                <Text style={styles.linkButtonText}>Privacy Policy</Text>
              </TouchableOpacity>
              
              <TouchableOpacity style={styles.linkButton} onPress={handleAccountDeletion}>
                <Text style={styles.linkButtonText}>Account Deletion</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      );
    } else {
      // User is not logged in
      return (
        <View style={styles.notLoggedInContainer}>
          <View style={styles.notLoggedInContent}>
            <View style={styles.iconContainer}>
              <Ionicons name="person-circle" size={IS_TABLET ? 140 : 120} color="#7C3AED" />
            </View>
            
            <View style={styles.textContainer}>
              <Text style={styles.notLoggedInText}>
                Welcome to Profile
              </Text>
              <Text style={styles.notLoggedInSubText}>
                Sign in to access your personal profile and manage your account settings
              </Text>
            </View>
            
            <View style={styles.authButtonsContainer}>
              <TouchableOpacity style={styles.primaryAuthButton} onPress={navigateToLogin}>
                <Text style={styles.primaryAuthButtonText}>Sign In</Text>
              </TouchableOpacity>
              
              <View style={styles.orContainer}>
                <View style={styles.orLine} />
                <Text style={styles.orText}>or</Text>
                <View style={styles.orLine} />
              </View>
              
              <TouchableOpacity style={styles.secondaryAuthButton} onPress={navigateToSignup}>
                <Text style={styles.secondaryAuthButtonText}>Create Account</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.loggedOutLinkContainer}>
              <TouchableOpacity style={styles.linkButton} onPress={handlePrivacyPolicy}>
                <Text style={styles.linkButtonText}>Privacy Policy</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      );
    }
  };

  // Show loading screen while authentication state is being determined
  if (authLoading) {
    return (
      <View style={styles.container}>
        <StatusBar style="dark" backgroundColor="#F8FAF9" />
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.userInfo}>
            <View 
              style={styles.headerImageContainer}
              collapsable={false}
              removeClippedSubviews={false}
              renderToHardwareTextureAndroid={Platform.OS === 'android'}
            >
              <Image
                source={require('../assets/rishavsethi.jpeg')}
                style={styles.profileImage}
                contentFit="cover"
                cachePolicy="memory-disk"
                priority="high"
                transition={0}
              />
            </View>
            <View style={styles.userTextContainer}>
              <Text style={styles.userName}>Er. Rishav Sethi</Text>
            </View>
          </View>
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#7C3AED" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#F8FAF9" />
      
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.userInfo}>
          <View style={styles.headerImageContainer}>
            <Image
              source={require('../assets/rishavsethi.jpeg')}
              style={styles.profileImage}
              resizeMode="cover"
            />
          </View>
          <View style={styles.userTextContainer}>
            <Text style={styles.userName}>Er. Rishav Sethi</Text>
          </View>
        </View>
      </View>

      {isAuthenticated && !loading ? (
        <View style={styles.greetingRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileText}>Your Profile</Text>
          </View>
        </View>
      ) : null}
      
      <ScrollView 
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#7C3AED" />
            <Text style={styles.loadingText}>Loading profile...</Text>
          </View>
        ) : (
          renderContent()
        )}
      </ScrollView>

      {/* Bottom Navigation Bar */}
      <View style={[styles.bottomNav, { paddingBottom: insets.bottom + 20 }]}>
        <TouchableOpacity style={styles.navItem} onPress={navigateToHome}>
          <Ionicons name="home" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToBlogs}>
          <Ionicons name="book-outline" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Blogs</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToConnect}>
          <Ionicons name="people-outline" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Connect</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem}>
          <Ionicons name="person" size={24} color={activeColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: activeColor }]}>Profile</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAF9',
    paddingHorizontal: IS_TABLET ? 36 : 18,
    paddingTop: 0,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 50,
    paddingHorizontal: 0,
    paddingBottom: 0,
    marginBottom: 8,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerImageContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginRight: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  profileImage: {
    width: '100%',
    height: '150%',
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
  },
  userTextContainer: {
    flex: 1,
  },
  userName: {
    fontSize: scaledFontSize(18),
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 4,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: IS_TABLET ? 6 : 4,
    marginBottom: IS_TABLET ? 10 : 6,
  },
  profileText: {
    fontSize: scaledFontSize(22),
    fontWeight: 'bold',
    color: '#111',
    marginTop: 2,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 100,
  },
  profileContainer: {
    alignItems: 'center',
    paddingTop: 8,
    minHeight: '100%',
  },
  avatarContainer: {
    marginBottom: 16,
  },
  avatar: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: '#7C3AED',
  },
  avatarWrapper: {
    position: 'relative',
    width: 120,
    height: 120,
    borderRadius: 60,
    overflow: 'hidden',
  },
  avatarPlaceholder: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#E9D5FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#7C3AED',
  },
  avatarPlaceholderText: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#7C3AED',
  },
  imageLoadingContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(243, 232, 255, 0.7)',
    zIndex: 1,
  },
  infoContainer: {
    width: '100%',
    backgroundColor: '#F3E8FF',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  infoRow: {
    paddingVertical: 12,
    borderBottomColor: '#E9D5FF',
    borderBottomWidth: 1,
  },
  infoLabel: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 16,
    color: '#111',
    fontWeight: '500',
  },
  buttonContainer: {
    width: '100%',
    paddingTop: 8,
  },
  editButton: {
    flexDirection: 'row',
    backgroundColor: '#7C3AED',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    width: '100%',
  },
  editButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  signOutButton: {
    flexDirection: 'row',
    backgroundColor: '#F87171',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    marginBottom: 10,
  },
  signOutButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  linkButtonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 10,
    paddingHorizontal: IS_TABLET ? 20 : 10,
    marginBottom: 20,
  },
  loggedOutLinkContainer: {
    alignItems: 'center',
    marginTop: IS_TABLET ? 40 : 32,
  },
  linkButton: {
    alignItems: 'center',
    paddingVertical: IS_TABLET ? 12 : 10,
    paddingHorizontal: IS_TABLET ? 8 : 4,
  },
  linkButtonText: {
    color: '#7C3AED',
    fontSize: scaledFontSize(15),
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  notLoggedInContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: IS_TABLET ? 60 : 30,
    paddingVertical: IS_TABLET ? 40 : 20,
  },
  notLoggedInContent: {
    alignItems: 'center',
    paddingVertical: IS_TABLET ? 30 : 20,
    width: '100%',
  },
  iconContainer: {
    marginBottom: IS_TABLET ? 30 : 24,
  },
  textContainer: {
    alignItems: 'center',
    marginBottom: IS_TABLET ? 40 : 32,
    width: '100%',
  },
  notLoggedInText: {
    fontSize: scaledFontSize(24),
    fontWeight: 'bold',
    color: '#111',
    marginBottom: IS_TABLET ? 16 : 12,
    textAlign: 'center',
  },
  notLoggedInSubText: {
    fontSize: scaledFontSize(16),
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: scaledFontSize(22),
    paddingHorizontal: IS_TABLET ? 20 : 10,
  },
  authButtonsContainer: {
    flexDirection: 'column',
    alignItems: 'center',
    width: '100%',
    maxWidth: IS_TABLET ? 400 : 280,
  },
  primaryAuthButton: {
    backgroundColor: '#7C3AED',
    paddingVertical: IS_TABLET ? 16 : 14,
    paddingHorizontal: IS_TABLET ? 32 : 24,
    borderRadius: IS_TABLET ? 12 : 10,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    marginBottom: IS_TABLET ? 12 : 8,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryAuthButtonText: {
    color: '#fff',
    fontSize: scaledFontSize(16),
    fontWeight: '600',
  },
  secondaryAuthButton: {
    backgroundColor: '#F3E8FF',
    paddingVertical: IS_TABLET ? 16 : 14,
    paddingHorizontal: IS_TABLET ? 32 : 24,
    borderRadius: IS_TABLET ? 12 : 10,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  secondaryAuthButtonText: {
    color: '#7C3AED',
    fontSize: scaledFontSize(16),
    fontWeight: '600',
  },
  orContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: IS_TABLET ? 20 : 16,
    width: '100%',
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E0E0E0',
  },
  orText: {
    fontSize: scaledFontSize(14),
    color: '#9CA3AF',
    marginHorizontal: IS_TABLET ? 16 : 12,
    fontWeight: '500',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 50,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#7C3AED',
  },
  bottomNav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    paddingVertical: 14,
    paddingBottom: Platform.OS === 'android' ? 60 : 28,
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 12,
    zIndex: 100,
  },
  navItem: {
    alignItems: 'center',
  },
  navText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
});
