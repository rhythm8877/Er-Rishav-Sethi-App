import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { createUserWithEmailAndPassword, updateProfile } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Keyboard,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';
import AuthScreenLayout from './AuthScreenLayout';
import { useUser } from './context/UserContext';
import { auth, db, storage } from './firebaseConfig';

const PRIMARY_PURPLE = '#7C3AED';

export default function SignupScreen({ navigateToLogin, navigateToHome }) {
  const { setSkipStatus } = useUser();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [image, setImage] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isPhoneFocused, setIsPhoneFocused] = useState(false);
  const scrollViewRef = useRef(null);

  const ensurePermissions = async (fromCamera) => {
    try {
      if (fromCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert('Permission required', 'Camera permission is needed to take a profile photo.', [{ text: 'OK' }]);
          return false;
        }
      } else {
        // On Android, don't request media library permissions - use Android Photo Picker instead
        // On iOS, still request permissions
        if (Platform.OS === 'ios') {
          const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (status !== 'granted') {
            Alert.alert('Permission required', 'Photos permission is needed to pick an image from your library.', [{ text: 'OK' }]);
            return false;
          }
        }
        // On Android, expo-image-picker will automatically use Android Photo Picker
        // No permission request needed
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  const pickImage = async (fromCamera) => {
    const permitted = await ensurePermissions(fromCamera);
    if (!permitted) return;

    let result;
    if (fromCamera) {
      result = await ImagePicker.launchCameraAsync({ 
        mediaTypes: ImagePicker.MediaTypeOptions.Images, 
        allowsEditing: true, 
        aspect: [1, 1], 
        quality: 0.5 
      });
    } else {
      result = await ImagePicker.launchImageLibraryAsync({ 
        mediaTypes: ImagePicker.MediaTypeOptions.Images, 
        allowsEditing: true, 
        aspect: [1, 1], 
        quality: 0.5 
      });
    }
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setImage(result.assets[0].uri);
    }
    setModalVisible(false);
  };

  const removeImage = () => setImage(null);

  const validateEmail = (email) => {
    const re = /^(([^<>()\[\]\\.,;:\s@\"]+(\.[^<>()\[\]\\.,;:\s@\"]+)*)|(".+"))@(([^<>()[\]\\.,;:\s@\"]+\.)+[^<>()[\]\\.,;:\s@\"]{2,})$/i;
    return re.test(String(email).toLowerCase());
  };

  const handleRegister = async () => {
    // Validate form
    if (!fullName.trim()) {
      setError('Please enter your full name');
      return;
    }
    
    if (!validateEmail(email)) {
      setError('Please enter a valid email address');
      return;
    }
    
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    
    if (phone && phone.length !== 0 && phone.length !== 10) {
      setError('Please enter a valid 10-digit phone number or leave it empty');
      return;
    }
    
    setError('');
    setLoading(true);

    try {
      // Create user account with Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;

      // Upload profile image if exists
      let profileImageUrl = '';
      if (image) {
        try {
          // Convert image URI to blob
          const response = await fetch(image);
          const blob = await response.blob();
          
          // Create storage reference with path: profileImages/{uid}/profile.jpg
          const imageRef = ref(storage, `profileImages/${firebaseUser.uid}/profile.jpg`);
          
          // Upload image with metadata
          const metadata = {
            contentType: 'image/jpeg',
            customMetadata: {
              uploadedAt: new Date().toISOString(),
              userId: firebaseUser.uid
            }
          };
          
          await uploadBytes(imageRef, blob, metadata);
          
          // Get download URL
          profileImageUrl = await getDownloadURL(imageRef);
          
          // Update user profile with photoURL
          await updateProfile(firebaseUser, {
            displayName: fullName,
            photoURL: profileImageUrl
          });
        } catch (imageError) {
          console.error('Error uploading image:', imageError);
          // Continue registration even if image upload fails
        }
      } else {
        // Update display name even without image
        await updateProfile(firebaseUser, {
          displayName: fullName
        });
      }

      // Store user data in Firestore with exact structure required
      const userData = {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || '', // Store only 10 digits, no +91
        gender: gender === 'male' ? 'Male' : (gender === 'female' ? 'Female' : ''), // "Male", "Female", or empty string
        profileImageUrl: profileImageUrl || '', // From Firebase Storage path profileImages/
        createdAt: new Date() // Timestamp
      };

      await setDoc(doc(db, 'users', firebaseUser.uid), userData);

      // Navigation will happen automatically via auth state change
      navigateToHome();
    } catch (error) {
      console.error('Registration error:', error);
      setLoading(false);
      
      // Handle specific errors
      switch (error.code) {
        case 'auth/email-already-in-use':
          setError('This email is already registered. Please sign in instead.');
          break;
        case 'auth/invalid-email':
          setError('Please enter a valid email address.');
          break;
        case 'auth/weak-password':
          setError('Please choose a stronger password (at least 6 characters).');
          break;
        case 'auth/network-request-failed':
          setError('Network error. Please check your connection and try again.');
          break;
        default:
          setError('Registration failed. Please try again.');
      }
    }
  };

  const handlePhoneChange = (text) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    if (cleaned.length <= 10) setPhone(cleaned);
  };

  // Handle keyboard visibility to enable/disable scrolling
  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        setIsKeyboardVisible(true);
        // Scroll to show buttons only when phone field is focused
        if (isPhoneFocused) {
          setTimeout(() => {
            scrollViewRef.current?.scrollToEnd({ animated: true });
          }, 100);
        }
      }
    );
    const keyboardDidHideListener = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setIsKeyboardVisible(false);
        // Reset scroll position when keyboard closes
        setTimeout(() => {
          scrollViewRef.current?.scrollTo({ y: 0, animated: true });
        }, 100);
      }
    );

    return () => {
      keyboardDidShowListener.remove();
      keyboardDidHideListener.remove();
    };
  }, [isPhoneFocused]);

  const handlePhoneFocus = () => {
    setIsPhoneFocused(true);
    // Scroll to show buttons when phone field is focused
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 150);
  };

  const handlePhoneBlur = () => {
    setIsPhoneFocused(false);
  };

  return (
    <AuthScreenLayout>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 40}
      >
        <ScrollView 
          ref={scrollViewRef}
          style={styles.scrollView} 
          contentContainerStyle={[
            styles.contentContainer,
            isPhoneFocused && isKeyboardVisible && styles.contentContainerWithKeyboard
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.formContainer}>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>Make sure you have access to the entered Email ID / Phone Number.</Text>
            
            <View style={styles.imageContainer}>
              <TouchableOpacity onPress={() => setModalVisible(true)}>
                {image ? (
                  <View>
                    <Image source={{ uri: image }} style={styles.image} />
                    <TouchableOpacity style={styles.crossBtn} onPress={removeImage}>
                      <Ionicons name="close-circle" size={28} color={PRIMARY_PURPLE} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.placeholderImg}>
                    <MaterialCommunityIcons name="image-plus" size={40} color={PRIMARY_PURPLE} />
                    <Text style={styles.placeholderText}>IMG</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
            
            <View style={styles.genderRow}>
              <TouchableOpacity
                style={[styles.genderBtn, gender === 'male' && styles.genderBtnActive]}
                onPress={() => setGender(gender === 'male' ? '' : 'male')}
              >
                <Ionicons name="male" size={20} color={gender === 'male' ? '#fff' : PRIMARY_PURPLE} />
                <Text style={[styles.genderText, gender === 'male' && { color: '#fff' }]}>Male</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.genderBtn, gender === 'female' && styles.genderBtnActive]}
                onPress={() => setGender(gender === 'female' ? '' : 'female')}
              >
                <Ionicons name="female" size={20} color={gender === 'female' ? '#fff' : PRIMARY_PURPLE} />
                <Text style={[styles.genderText, gender === 'female' && { color: '#fff' }]}>Female</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Full Name</Text>
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder="Enter your full name"
                placeholderTextColor="#C4C4C4"
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Email ID</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="Enter your email"
                placeholderTextColor="#C4C4C4"
              />
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Password</Text>
              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  placeholder="Enter your password"
                  placeholderTextColor="#C4C4C4"
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeIcon}>
                  <Ionicons name={showPassword ? 'eye' : 'eye-off'} size={22} color="#A78BFA" />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Phone Number (Optional)</Text>
              <View style={styles.phoneRow}>
                <View style={styles.phonePrefix}>
                  <Text style={styles.phonePrefixText}>+91 |</Text>
                </View>
                <TextInput
                  style={styles.phoneInput}
                  value={phone}
                  onChangeText={handlePhoneChange}
                  keyboardType="number-pad"
                  maxLength={10}
                  placeholder="Enter your phone number (optional)"
                  placeholderTextColor="#C4C4C4"
                  onFocus={handlePhoneFocus}
                  onBlur={handlePhoneBlur}
                />
              </View>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.buttonRow}>
              <TouchableOpacity 
                style={styles.loginBtn} 
                onPress={navigateToLogin}
                disabled={loading}
              >
                <Text style={styles.loginText}>Login</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.registerBtn, loading && styles.disabledBtn]} 
                onPress={handleRegister}
                disabled={loading}
              >
                {loading ? (
                  <View style={styles.loaderContainer}>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.registerText}>Registering...</Text>
                  </View>
                ) : (
                  <Text style={styles.registerText}>Register</Text>
                )}
              </TouchableOpacity>
            </View>

            <TouchableOpacity 
              style={styles.skipBtn} 
              onPress={() => {
                setSkipStatus(true);
                navigateToHome();
              }}
              disabled={loading}
            >
              <Text style={styles.skipText}>Skip</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <TouchableOpacity style={styles.modalBtn} onPress={() => pickImage(true)}>
              <Ionicons name="camera" size={24} color={PRIMARY_PURPLE} />
              <Text style={styles.modalBtnText}>Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalBtn} onPress={() => pickImage(false)}>
              <Ionicons name="image" size={24} color={PRIMARY_PURPLE} />
              <Text style={styles.modalBtnText}>Gallery</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.modalCancel} onPress={() => setModalVisible(false)}>
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 50,
  },
  contentContainerWithKeyboard: {
    paddingBottom: 150,
  },
  formContainer: {
    flex: 1,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 25,
  },
  imageContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  image: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
    borderColor: PRIMARY_PURPLE,
  },
  placeholderImg: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#f0e7ff',
    borderWidth: 1,
    borderColor: '#d8c8ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: PRIMARY_PURPLE,
    marginTop: 4,
    fontSize: 16,
    fontWeight: '600',
  },
  crossBtn: {
    position: 'absolute',
    top: -10,
    right: -10,
    backgroundColor: '#fff',
    borderRadius: 14,
    elevation: 2,
  },
  genderRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 25,
  },
  genderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PRIMARY_PURPLE,
    borderRadius: 30,
    paddingVertical: 10,
    paddingHorizontal: 30,
    marginHorizontal: 10,
    backgroundColor: '#fff',
  },
  genderBtnActive: {
    backgroundColor: PRIMARY_PURPLE,
    borderColor: PRIMARY_PURPLE,
  },
  genderText: {
    marginLeft: 8,
    color: PRIMARY_PURPLE,
    fontWeight: '600',
    fontSize: 16,
  },
  inputContainer: {
    marginBottom: 25,
  },
  inputLabel: {
    fontSize: 16,
    color: '#555',
    marginBottom: 10,
    fontWeight: '500',
  },
  input: {
    fontSize: 16,
    color: '#222',
    borderBottomWidth: 1.5,
    borderBottomColor: '#ccc',
    paddingVertical: 10,
    paddingRight: 30,
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1.5,
    borderBottomColor: '#ccc',
  },
  passwordInput: {
    flex: 1,
    fontSize: 16,
    color: '#222',
    paddingVertical: 10,
    paddingRight: 30,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1.5,
    borderBottomColor: '#ccc',
  },
  phonePrefix: {
    paddingVertical: 10,
    paddingRight: 10,
  },
  phonePrefixText: {
    fontSize: 16,
    color: '#555',
    fontWeight: '500',
  },
  phoneInput: {
    flex: 1,
    fontSize: 16,
    color: '#222',
    paddingVertical: 10,
    paddingRight: 10,
  },
  eyeIcon: {
    padding: 8,
  },
  errorText: {
    color: 'red',
    fontSize: 14,
    marginBottom: 15,
    textAlign: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 30,
    marginBottom: 10,
  },
  loginBtn: {
    flex: 1,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: PRIMARY_PURPLE,
    backgroundColor: '#fff',
    marginRight: 10,
  },
  loginText: {
    color: PRIMARY_PURPLE,
    fontWeight: '600',
    fontSize: 16,
  },
  registerBtn: {
    flex: 1,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: PRIMARY_PURPLE,
    marginLeft: 10,
  },
  registerText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  skipBtn: {
    alignItems: 'center',
    padding: 12,
  },
  skipText: {
    color: '#A78BFA',
    fontSize: 15,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: 280,
    alignItems: 'center',
  },
  modalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: 16,
  },
  modalBtnText: {
    marginLeft: 12,
    color: PRIMARY_PURPLE,
    fontSize: 16,
    fontWeight: '600',
  },
  modalCancel: {
    marginTop: 8,
    paddingVertical: 8,
  },
  modalCancelText: {
    color: '#A78BFA',
    fontSize: 15,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  disabledBtn: {
    opacity: 0.7,
  },
  loaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
