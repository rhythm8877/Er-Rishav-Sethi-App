import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { addDoc, collection } from 'firebase/firestore';
import React, { memo, useEffect, useMemo, useState } from 'react';
import { Alert, Dimensions, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUser } from './context/UserContext';
import { db } from './firebaseConfig';

const { width } = Dimensions.get('window');

const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

// Memoized User Avatar component - MUST be outside component to maintain stable reference
const UserAvatarMemo = memo(({ source, showImage, containerStyle, imageStyle }) => {
  if (showImage && source) {
    return (
      <View 
        style={containerStyle}
        collapsable={false}
        removeClippedSubviews={false}
        renderToHardwareTextureAndroid={Platform.OS === 'android'}
        needsOffscreenAlphaCompositing={Platform.OS === 'android'}
      >
        <Image 
          source={source}
          key={source.uri}
          style={imageStyle}
          contentFit="cover"
          transition={0}
          cachePolicy="memory-disk"
          priority="high"
        />
      </View>
    );
  }
  return <Ionicons name="person-circle-outline" size={40} color="#7C3AED" />;
}, (prevProps, nextProps) => {
  // Enhanced comparison - ensure URI string matches, not just object reference
  const prevUri = prevProps.source?.uri;
  const nextUri = nextProps.source?.uri;
  
  return prevProps.showImage === nextProps.showImage &&
         prevUri === nextUri &&
         (prevUri !== undefined && nextUri !== undefined || prevUri === nextUri);
});

const ConnectScreen = ({ navigateToHome, navigateToBlogs, navigateToProfile, isVisible = true }) => {
  const { firstName, profileImageUrl, isAuthenticated, isSkipped, userData, user } = useUser();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Auto-fill user data when authenticated
  useEffect(() => {
    if (isAuthenticated && userData) {
      setName(userData.fullName || user?.displayName || '');
      // Accept multiple possible phone keys
      const phoneVal = userData.phone || userData.phoneNumber || userData.contact || '';
      setContact(String(phoneVal || '').replace(/[^0-9]/g, '').slice(0, 10));
      setEmail(userData.email || user?.email || '');
    } else if (isAuthenticated && user) {
      // Fallback to Firebase Auth user data if Firestore data not available
      setName(user.displayName || '');
      setEmail(user.email || '');
      setContact('');
    } else {
      // Clear fields when not authenticated
      setName('');
      setContact('');
      setEmail('');
    }
  }, [isAuthenticated, userData, user]);

  const wordCount = useMemo(() => {
    const words = message.trim().split(/\s+/).filter(Boolean);
    return words.length;
  }, [message]);

  const handleMessageChange = (text) => {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length <= 100) {
      setMessage(text);
    } else {
      setMessage(words.slice(0, 100).join(' '));
    }
  };

  // Validate form - all fields are mandatory
  const validateForm = () => {
    const trimmedName = name.trim();
    const trimmedContact = contact.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (!trimmedName) {
      Alert.alert('Validation Error', 'Please enter your name');
      return false;
    }

    // Contact is optional, but if provided, must be valid
    if (trimmedContact && trimmedContact.length !== 10) {
      Alert.alert('Validation Error', 'Please enter a valid 10-digit contact number or leave it empty');
      return false;
    }

    if (!trimmedEmail) {
      Alert.alert('Validation Error', 'Please enter your email address');
      return false;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      Alert.alert('Validation Error', 'Please enter a valid email address');
      return false;
    }

    if (!trimmedMessage) {
      Alert.alert('Validation Error', 'Please enter your message');
      return false;
    }

    return true;
  };

  // Handle form submission
  const handleSubmit = async () => {
    // Validate all fields
    if (!validateForm()) {
      return;
    }

    // Check if message has at least one word
    if (wordCount === 0) {
      Alert.alert('Validation Error', 'Please enter your message');
      return;
    }

    try {
      setIsSubmitting(true);

      // Prepare form data
      const formData = {
        name: name.trim(),
        contact: contact.trim(),
        email: email.trim().toLowerCase(),
        message: message.trim(),
        submittedAt: new Date(),
        userId: isAuthenticated && user ? user.uid : null,
      };

      // Store in Firestore connectForm collection
      await addDoc(collection(db, 'connectForm'), formData);

      // Success feedback
      Alert.alert('Success', 'Your form has been submitted successfully!', [
        {
          text: 'OK',
          onPress: () => {
            // Clear fields based on authentication status
            if (isAuthenticated) {
              // If authenticated/logged in, clear only message field
              // Name, contact, and email remain (they're auto-filled from profile)
              setMessage('');
            } else {
              // If not authenticated, clear all fields
              setName('');
              setContact('');
              setEmail('');
              setMessage('');
            }
          },
        },
      ]);
    } catch (error) {
      console.error('Error submitting form:', error);
      Alert.alert('Error', 'Failed to submit form. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inactiveColor = '#666';
  const activeColor = '#7C3AED';

  // Determine greeting text and avatar
  // Show first name only if user is authenticated (logged in/signed up), not if just skipped
  const greetingName = isAuthenticated && firstName ? firstName : 'User';
  // Show user image only if authenticated and has a valid profileImageUrl (not empty string), otherwise show icon
  const showUserImage = isAuthenticated && profileImageUrl && profileImageUrl.trim() !== '';

  // Memoize image source to prevent unnecessary reloads
  const imageSource = useMemo(() => {
    if (showUserImage && profileImageUrl) {
      return { uri: profileImageUrl };
    }
    return null;
  }, [showUserImage, profileImageUrl]);

  useEffect(() => {
    const showSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setIsKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#F8FAF9" />

      {/* Header (matches Home/Blogs) */}
      <View style={styles.header}>
        <View style={styles.userInfo}>
          <View style={styles.headerImageContainer}>
            <Image 
              source={require('../assets/rishavsethi.jpeg')} 
              style={styles.profileImage} 
              contentFit="cover"
              cachePolicy="memory-disk"
              priority="high"
            />
          </View>
          <View style={styles.userTextContainer}>
            <Text style={styles.userName}>Er. Rishav Sethi</Text>
          </View>
        </View>
      </View>

      {/* Greeting row */}
      <View 
        style={styles.welcomeRow}
        collapsable={false}
        removeClippedSubviews={false}
        renderToHardwareTextureAndroid={Platform.OS === 'android'}
      >
        <View style={{ flex: 1 }}>
          <View style={styles.greetingRow}>
            <Text style={styles.greeting}>Hey {greetingName}</Text>
            <Text style={styles.waveIcon}>👋</Text>
          </View>
          <Text style={styles.subtitle}>Connect with Er. Rishav Sethi</Text>
        </View>
        <View 
          style={styles.userAvatarContainer}
          collapsable={false}
          removeClippedSubviews={false}
          renderToHardwareTextureAndroid={Platform.OS === 'android'}
          needsOffscreenAlphaCompositing={Platform.OS === 'android'}
        >
          <UserAvatarMemo 
            source={imageSource} 
            showImage={showUserImage}
            containerStyle={styles.userAvatarImageContainer}
            imageStyle={styles.userAvatarImage}
          />
        </View>
      </View>

      {/* Single-screen form card */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled style={styles.formWrapper} keyboardVerticalOffset={0}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: isKeyboardVisible ? 12 : 0 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.formCard}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Enter your name"
              placeholderTextColor="#A3A3A3"
              style={[styles.input, isAuthenticated && styles.inputDisabled]}
              editable={!isAuthenticated}
              returnKeyType="next"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Contact (Optional)</Text>
            <TextInput
              value={contact}
              onChangeText={(t) => setContact(t.replace(/[^0-9]/g, '').slice(0, 10))}
              placeholder="Enter 10-digit contact number (optional)"
              placeholderTextColor="#A3A3A3"
              style={[styles.input, isAuthenticated && styles.inputDisabled]}
              keyboardType="number-pad"
              maxLength={10}
              editable={!isAuthenticated}
              returnKeyType="next"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email ID</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Enter your email"
              placeholderTextColor="#A3A3A3"
              style={[styles.input, isAuthenticated && styles.inputDisabled]}
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!isAuthenticated}
              returnKeyType="done"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>What difference would you like to bring?</Text>
            <View style={styles.textAreaWrap}>
              <TextInput
                value={message}
                onChangeText={handleMessageChange}
                placeholder="Type here (max 100 words)"
                placeholderTextColor="#A3A3A3"
                style={styles.textArea}
                multiline
                textAlignVertical="top"
              />
              <Text style={styles.counter}>{wordCount}/100 words</Text>
            </View>
          </View>

          <TouchableOpacity 
            style={[styles.submitButton, (isSubmitting || wordCount === 0) && styles.submitButtonDisabled]} 
            onPress={handleSubmit}
            disabled={isSubmitting || wordCount === 0}
          >
            <Text style={styles.submitText}>
              {isSubmitting ? 'Submitting...' : 'Submit'}
            </Text>
          </TouchableOpacity>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Bottom navigation */}
      {!isKeyboardVisible && (
      <View style={[styles.bottomNav, { paddingBottom: insets.bottom + 20 }]}>
        <TouchableOpacity style={styles.navItem} onPress={navigateToHome}>
          <Ionicons name="home" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToBlogs}>
          <Ionicons name="book-outline" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Blogs</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem}>
          <Ionicons name="people" size={24} color={activeColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: activeColor }]}>Connect</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToProfile}>
          <Ionicons name="person-outline" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Profile</Text>
        </TouchableOpacity>
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAF9', paddingHorizontal: 18 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 50, paddingHorizontal: 0, paddingBottom: 0, marginBottom: 8 },
  userInfo: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  headerImageContainer: { width: 50, height: 50, borderRadius: 25, marginRight: 10, overflow: 'hidden', position: 'relative' },
  profileImage: { width: '100%', height: '150%', position: 'absolute', top: 0, alignSelf: 'center' },
  userTextContainer: { flex: 1 },
  userName: { fontSize: scaledFontSize(18), fontWeight: 'bold', color: '#222', marginBottom: 4 },
  welcomeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 0, marginTop: 8, marginBottom: 8 },
  greetingRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  greeting: { fontSize: scaledFontSize(18), fontWeight: 'bold', color: '#222' },
  waveIcon: { fontSize: scaledFontSize(18), marginLeft: 4 },
  subtitle: { fontSize: scaledFontSize(20), fontWeight: 'bold', color: '#111', marginTop: 2 },
  userAvatarContainer: { alignItems: 'center', justifyContent: 'center' },
  userAvatarImageContainer: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: '#7C3AED' },
  userAvatarImage: { width: '100%', height: '100%' },

  formWrapper: { flex: 1 },
  formCard: { backgroundColor: '#fff', borderRadius: 18, padding: 16, marginTop: 6, marginBottom: 12, elevation: 1, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  inputGroup: { marginBottom: 14 },
  label: { fontSize: scaledFontSize(16), color: '#222', marginBottom: 8, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, paddingHorizontal: 12, paddingVertical: Platform.OS === 'ios' ? 14 : 10, fontSize: scaledFontSize(15), color: '#111', backgroundColor: '#fff' },
  inputDisabled: { backgroundColor: '#F3F4F6', color: '#6B7280', borderColor: '#D1D5DB' },
  textAreaWrap: { position: 'relative' },
  textArea: { borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, minHeight: 110, fontSize: scaledFontSize(15), color: '#111', backgroundColor: '#fff' },
  counter: { position: 'absolute', right: 10, bottom: 8, color: '#777', fontSize: 12 },
  submitButton: { backgroundColor: '#7C3AED', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  submitButtonDisabled: { backgroundColor: '#A78BFA', opacity: 0.6 },
  submitText: { color: '#fff', fontSize: scaledFontSize(16), fontWeight: '700' },

  bottomNav: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', backgroundColor: '#ffffff', paddingVertical: 14, paddingBottom: Platform.OS === 'android' ? 60 : 28, borderTopWidth: 1, borderTopColor: '#E0E0E0', borderTopLeftRadius: 0, borderTopRightRadius: 0, overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: -2 }, shadowOpacity: 0.1, shadowRadius: 4, elevation: 12, zIndex: 100 },
  navItem: { alignItems: 'center' },
  navText: { fontSize: 12, fontWeight: '600', marginTop: 4 },
});

export default memo(ConnectScreen);
