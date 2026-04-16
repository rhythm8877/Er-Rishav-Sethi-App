import { Ionicons } from '@expo/vector-icons';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Keyboard,
    KeyboardAvoidingView,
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
import { auth } from './firebaseConfig';

const PRIMARY_PURPLE = '#7C3AED';

export default function LoginScreen({ navigateToSignup, navigateToHome, isVisible = true }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetPasswordLoading, setResetPasswordLoading] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const { setSkipStatus, isAuthenticated, loading: authLoading } = useUser();
  const scrollViewRef = useRef(null);

  // Reset form when screen becomes visible and user is not authenticated (after logout)
  useEffect(() => {
    if (isVisible && !authLoading && !isAuthenticated) {
      // Reset all state when screen becomes visible after logout
      setEmail('');
      setPassword('');
      setShowPassword(false);
      setError('');
      setLoading(false);
      setResetPasswordLoading(false);
      setIsPasswordFocused(false);
    }
  }, [isVisible, isAuthenticated, authLoading]);

  // Handle keyboard visibility to enable/disable scrolling
  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        setIsKeyboardVisible(true);
        // Scroll to show login button only when password field is focused
        if (isPasswordFocused) {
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
  }, [isPasswordFocused]);

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      setError('Please enter your email address first');
      return;
    }

    setResetPasswordLoading(true);
    setError('');

    try {
      await sendPasswordResetEmail(auth, email);
      Alert.alert(
        'Password Reset Email Sent',
        'Please check your email for password reset instructions.',
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Password reset error:', error);
      if (error.code === 'auth/user-not-found') {
        setError('No account found with this email address');
      } else if (error.code === 'auth/invalid-email') {
        setError('Please enter a valid email address');
      } else {
        setError('Failed to send password reset email. Please try again.');
      }
    } finally {
      setResetPasswordLoading(false);
    }
  };

  const handleLogin = async () => {
    if (!email || !password) {
      setError('Please fill in all fields');
      return;
    }
    
    // Prevent multiple simultaneous login attempts
    if (loading) {
      return;
    }
    
    setError('');
    setLoading(true);

    try {
      await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      // On successful login, navigate to home
      // Use setTimeout to ensure auth state updates before navigation
      setTimeout(() => {
        setLoading(false);
        navigateToHome();
      }, 100);
    } catch (error) {
      console.error('Login error:', error);
      setLoading(false);
      
      // Handle specific errors
      switch (error.code) {
        case 'auth/user-not-found':
          setError('No account found with this email. Please register first.');
          break;
        case 'auth/wrong-password':
          setError('Incorrect password. Please try again.');
          break;
        case 'auth/invalid-credential':
          setError('Invalid email or password. Please try again.');
          break;
        case 'auth/invalid-email':
          setError('Invalid email format. Please check your email.');
          break;
        case 'auth/network-request-failed':
          setError('Network error. Please check your internet connection and try again.');
          break;
        case 'auth/too-many-requests':
          setError('Too many failed login attempts. Please try again later.');
          break;
        default:
          setError('Login failed. Please try again.');
      }
    }
  };

  const handleSkip = () => {
    setSkipStatus(true);
    navigateToHome();
  };

  const handlePasswordFocus = () => {
    setIsPasswordFocused(true);
    // Scroll to show login button when password field is focused
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 150);
  };

  const handlePasswordBlur = () => {
    setIsPasswordFocused(false);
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
            isPasswordFocused && isKeyboardVisible && styles.contentContainerWithKeyboard
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEnabled={isPasswordFocused && isKeyboardVisible}
        >
          <View style={styles.formContainer}>
            <Text style={styles.loginTitle}>Login</Text>
            
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Email ID</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!loading}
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
                  editable={!loading}
                  placeholder="Enter your password"
                  placeholderTextColor="#C4C4C4"
                  onFocus={handlePasswordFocus}
                  onBlur={handlePasswordBlur}
                />
                <TouchableOpacity 
                  style={styles.eyeIcon} 
                  onPress={() => setShowPassword(!showPassword)} 
                  disabled={loading}
                >
                  <Ionicons 
                    name={showPassword ? 'eye-off' : 'eye'} 
                    size={22} 
                    color="#9CA3AF" 
                  />
                </TouchableOpacity>
              </View>
              <TouchableOpacity 
                style={styles.forgotPasswordBtn} 
                onPress={handleForgotPassword}
                disabled={resetPasswordLoading || loading}
              >
                {resetPasswordLoading ? (
                  <ActivityIndicator size="small" color="#7C3AED" />
                ) : (
                  <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
                )}
              </TouchableOpacity>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.buttonRow}>
              <TouchableOpacity 
                style={[styles.registerBtn, loading && styles.disabledBtn]} 
                onPress={navigateToSignup}
                disabled={loading}
              >
                <Text style={[styles.registerText, loading && styles.disabledText]}>Register</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.loginBtn, loading && styles.disabledBtn]}
                onPress={handleLogin}
                disabled={loading}
              >
                {loading ? (
                  <View style={styles.loaderContainer}>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.loginText}>Logging in...</Text>
                  </View>
                ) : (
                  <Text style={styles.loginText}>Log In</Text>
                )}
              </TouchableOpacity>
            </View>

            <TouchableOpacity 
              style={styles.skipBtn} 
              onPress={handleSkip}
              disabled={loading}
            >
              <Text style={[styles.skipText, loading && styles.disabledText]}>Skip</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AuthScreenLayout>
  );
}

const styles = StyleSheet.create({
  formContainer: {
    flex: 1,
  },
  loginTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 40,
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
    marginTop: 40,
    marginBottom: 10,
  },
  registerBtn: {
    flex: 1,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: PRIMARY_PURPLE,
    marginRight: 10,
  },
  registerText: {
    color: PRIMARY_PURPLE,
    fontWeight: '600',
    fontSize: 16,
  },
  loginBtn: {
    flex: 1,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: PRIMARY_PURPLE,
    marginLeft: 10,
  },
  loginText: {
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
  disabledBtn: {
    opacity: 0.7,
  },
  disabledText: {
    opacity: 0.5,
  },
  loaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 20,
  },
  contentContainerWithKeyboard: {
    paddingBottom: 150,
  },
  forgotPasswordBtn: {
    alignSelf: 'flex-end',
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  forgotPasswordText: {
    color: '#7C3AED',
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
