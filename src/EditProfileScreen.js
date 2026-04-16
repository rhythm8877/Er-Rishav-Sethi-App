import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { updateProfile } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    BackHandler,
    Dimensions,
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
import { useUser } from './context/UserContext';
import { db, storage } from './firebaseConfig';

const { width } = Dimensions.get('window');

const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

const IS_TABLET = width >= 768;
const PRIMARY_PURPLE = '#7C3AED';

const EditProfileScreen = ({ onBack }) => {
  const { user, userData, isAuthenticated, refreshUserData } = useUser();
  
  const [fullName, setFullName] = useState(userData?.fullName || '');
  const [email, setEmail] = useState(userData?.email || user?.email || '');
  const [phone, setPhone] = useState(userData?.phone ? userData.phone.replace(/^\+91/, '') : '');
  const [image, setImage] = useState(userData?.profileImageUrl || null);
  const [originalImage] = useState(userData?.profileImageUrl || null);
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Update form when userData changes
  useEffect(() => {
    if (userData) {
      setFullName(userData.fullName || '');
      setEmail(userData.email || user?.email || '');
      setPhone(userData.phone ? userData.phone.replace(/^\+91/, '') : '');
      setImage(userData.profileImageUrl || null);
    }
  }, [userData, user]);

  // Handle Android back button
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (modalVisible) {
        setModalVisible(false);
        return true;
      }
      onBack();
      return true;
    });

    return () => backHandler.remove();
  }, [onBack, modalVisible]);

  const ensurePermissions = async (fromCamera) => {
    try {
      if (fromCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(
            'Permission required',
            'Camera permission is needed to take a profile photo.',
            [{ text: 'OK' }]
          );
          return false;
        }
      } else {
        // On Android, don't request media library permissions - use Android Photo Picker instead
        // On iOS, still request permissions
        if (Platform.OS === 'ios') {
          const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (status !== 'granted') {
            Alert.alert(
              'Permission required',
              'Photos permission is needed to pick an image from your library.',
              [{ text: 'OK' }]
            );
            return false;
          }
        }
        // On Android, expo-image-picker will automatically use Android Photo Picker
        // No permission request needed
      }
      return true;
    } catch (e) {
      console.error('Permission error:', e);
      return false;
    }
  };

  const pickImage = async (fromCamera) => {
    const permitted = await ensurePermissions(fromCamera);
    if (!permitted) return;

    let result;
    try {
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
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to pick image. Please try again.');
    } finally {
      setModalVisible(false);
    }
  };

  const removeImage = () => {
    setImage(null);
    setModalVisible(false);
  };

  const validateEmail = (email) => {
    const re = /^(([^<>()\[\]\\.,;:\s@\"]+(\.[^<>()\[\]\\.,;:\s@\"]+)*)|(".+"))@(([^<>()[\]\\.,;:\s@\"]+\.)+[^<>()[\]\\.,;:\s@\"]{2,})$/i;
    return re.test(String(email).toLowerCase());
  };

  const validateFullName = (name) => {
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      return false;
    }
    const nameRegex = /^[a-zA-Z\s\-\.\']+$/;
    return nameRegex.test(trimmedName);
  };

  const validatePhone = (phoneNumber) => {
    const phoneRegex = /^\d{10}$/;
    return phoneRegex.test(phoneNumber);
  };

  const validateForm = () => {
    setError('');

    if (!fullName.trim()) {
      setError('Full name is required');
      return false;
    }
    
    if (!validateFullName(fullName)) {
      setError('Please enter a valid full name (minimum 2 characters, letters only)');
      return false;
    }

    // Phone is optional, but if provided, must be valid
    if (phone.trim() && !validatePhone(phone)) {
      setError('Please enter a valid 10-digit phone number or leave it empty');
      return false;
    }
    
    return true;
  };

  const handleSave = async () => {
    if (!validateForm()) {
      return;
    }
    
    if (!isAuthenticated || !user) {
      Alert.alert('Error', 'You must be logged in to edit your profile.');
      return;
    }
    
    try {
      setLoading(true);
      setError('');
      
      const userRef = doc(db, 'users', user.uid);
      
      // Build updates object
      // Store phone without +91 prefix to match SignupScreen format
      const updates = {
        fullName: fullName.trim(),
        phone: phone.trim() || '',
        updatedAt: new Date(),
      };
      
      // Handle profile image update if changed
      if (image !== originalImage) {
        if (image) {
          let profileImageUrl = null;
          
          try {
            // Upload new image
            const imageRef = ref(storage, `profileImages/${user.uid}/profile.jpg`);
            
            // Convert uri to blob
            const response = await fetch(image);
            if (!response.ok) {
              throw new Error(`Failed to fetch image: ${response.status}`);
            }
            
            const blob = await response.blob();
            
            // Upload image with metadata
            const metadata = {
              contentType: 'image/jpeg',
              customMetadata: {
                userId: user.uid,
                uploadedAt: new Date().toISOString()
              }
            };
            
            await uploadBytes(imageRef, blob, metadata);
            profileImageUrl = await getDownloadURL(imageRef);
            
            updates.profileImageUrl = profileImageUrl;
            
            // Update Firebase Auth profile
            await updateProfile(user, {
              displayName: fullName.trim(),
              photoURL: profileImageUrl
            });
          } catch (imageError) {
            console.error('Image upload error:', imageError);
            // Continue with profile update even if image upload fails
            if (updates.profileImageUrl) {
              delete updates.profileImageUrl;
            }
          }
        } else {
          // User removed the image
          updates.profileImageUrl = '';
          
          // Update Firebase Auth profile
          try {
            await updateProfile(user, {
              displayName: fullName.trim(),
              photoURL: null
            });
          } catch (authError) {
            console.error('Error updating auth profile:', authError);
          }
        }
      } else {
        // Image not changed, but update displayName in Auth if name changed
        if (fullName.trim() !== userData?.fullName) {
          try {
            await updateProfile(user, {
              displayName: fullName.trim()
            });
          } catch (authError) {
            console.error('Error updating auth profile:', authError);
          }
        }
      }
      
      // Update Firestore
      await updateDoc(userRef, updates);
      
      // Email is not editable via this screen; skip updating Auth/Firestore email
      
      // Refresh user data to reflect changes immediately
      await refreshUserData();
      
      Alert.alert(
        "Success",
        "Your profile has been updated successfully!",
        [{ text: "OK", onPress: () => onBack() }]
      );
    } catch (error) {
      console.error('Profile update error:', error);
      setError(`Update failed: ${error.message || 'Please try again.'}`);
    } finally {
      setLoading(false);
    }
  };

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

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={0}
      >
        <ScrollView 
          style={styles.scrollView}
          contentContainerStyle={styles.scrollViewContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.greetingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.editText}>Edit Profile</Text>
            </View>
          </View>
          
          <View style={styles.formContainer}>
            <View style={styles.imageContainer}>
              <TouchableOpacity onPress={() => setModalVisible(true)}>
                {image ? (
                  <View style={styles.imageWrapper}>
                    <Image 
                      source={{ uri: image }} 
                      style={styles.image}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                    <TouchableOpacity 
                      style={styles.crossBtn} 
                      onPress={(e) => {
                        e.stopPropagation();
                        removeImage();
                      }}
                    >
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
            
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Full Name</Text>
              <TextInput
                style={[styles.input, !validateFullName(fullName) && fullName.length > 0 && styles.inputError]}
                value={fullName}
                onChangeText={(text) => {
                  const cleanedText = text.replace(/[^a-zA-Z\s\-\.\']/g, '');
                  setFullName(cleanedText);
                  if (error && error.includes('name')) {
                    setError('');
                  }
                }}
                placeholderTextColor="#C4C4C4"
                placeholder="Enter your full name"
                editable={!loading}
              />
            </View>
            
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Email</Text>
              <TextInput
                style={[styles.input, styles.inputDisabled]}
                value={email}
                editable={false}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholderTextColor="#C4C4C4"
              />
            </View>
            
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>Phone (Optional)</Text>
              <View style={styles.phoneRow}>
                <View style={styles.phonePrefix}>
                  <Text style={styles.phonePrefixText}>+91 |</Text>
                </View>
                <TextInput
                  style={[styles.phoneInput, !validatePhone(phone) && phone.length > 0 && styles.inputError]}
                  value={phone}
                  onChangeText={(text) => {
                    const cleaned = text.replace(/[^0-9]/g, '');
                    if (cleaned.length <= 10) {
                      setPhone(cleaned);
                      if (error && error.includes('phone')) {
                        setError('');
                      }
                    }
                  }}
                  keyboardType="numeric"
                  maxLength={10}
                  placeholder="Enter phone number (optional)"
                  placeholderTextColor="#C4C4C4"
                  editable={!loading}
                />
              </View>
            </View>
            
            {error ? (
              <Text style={styles.errorText}>{error}</Text>
            ) : null}
            
            <View style={styles.buttonContainer}>
              <TouchableOpacity 
                style={[styles.cancelButton, loading && styles.disabledButton]} 
                onPress={onBack}
                disabled={loading}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.saveButton, loading && styles.disabledButton]} 
                onPress={handleSave}
                disabled={loading}
              >
                {loading ? (
                  <View style={styles.loaderContainer}>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.saveButtonText}>Saving...</Text>
                  </View>
                ) : (
                  <Text style={styles.saveButtonText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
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
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAF9',
    paddingHorizontal: 18,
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
  scrollView: {
    flex: 1,
  },
  scrollViewContent: {
    flexGrow: 1,
    paddingBottom: 20,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 16,
  },
  editText: {
    fontSize: scaledFontSize(22),
    fontWeight: 'bold',
    color: '#111',
    marginTop: 2,
  },
  formContainer: {
    flex: 1,
    padding: 0,
  },
  imageContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  imageWrapper: {
    position: 'relative',
  },
  image: {
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 3,
    borderColor: PRIMARY_PURPLE,
  },
  placeholderImg: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#F3E8FF',
    borderWidth: 3,
    borderColor: PRIMARY_PURPLE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: PRIMARY_PURPLE,
    marginTop: 4,
    fontSize: scaledFontSize(14),
    fontWeight: '600',
  },
  crossBtn: {
    position: 'absolute',
    top: -10,
    right: -10,
    backgroundColor: '#fff',
    borderRadius: 14,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  inputContainer: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: scaledFontSize(16),
    color: '#444',
    marginBottom: 8,
    fontWeight: '500',
  },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    fontSize: scaledFontSize(16),
    backgroundColor: '#fff',
    color: '#222',
  },
  inputDisabled: {
    backgroundColor: '#F3F4F6',
    color: '#6B7280',
    borderColor: '#D1D5DB',
  },
  inputError: {
    borderColor: '#EF4444',
    borderWidth: 2,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  phonePrefix: {
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    borderRightWidth: 1,
    borderRightColor: '#D1D5DB',
    backgroundColor: '#F9FAFB',
  },
  phonePrefixText: {
    fontSize: scaledFontSize(16),
    color: '#444',
    fontWeight: '500',
  },
  phoneInput: {
    flex: 1,
    fontSize: scaledFontSize(16),
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    color: '#222',
  },
  errorText: {
    color: '#EF4444',
    fontSize: scaledFontSize(14),
    marginBottom: 16,
    textAlign: 'center',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  cancelButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: PRIMARY_PURPLE,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  cancelButtonText: {
    color: PRIMARY_PURPLE,
    fontSize: scaledFontSize(16),
    fontWeight: '600',
  },
  saveButton: {
    flex: 1,
    backgroundColor: PRIMARY_PURPLE,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: scaledFontSize(16),
    fontWeight: '600',
  },
  loaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.6,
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
    padding: 20,
    width: 280,
  },
  modalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  modalBtnText: {
    marginLeft: 10,
    fontSize: scaledFontSize(16),
    color: '#374151',
  },
  modalCancel: {
    marginTop: 10,
    paddingTop: 12,
    paddingBottom: 4,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  modalCancelText: {
    color: '#EF4444',
    fontSize: scaledFontSize(16),
    fontWeight: '500',
  },
});

export default EditProfileScreen;

