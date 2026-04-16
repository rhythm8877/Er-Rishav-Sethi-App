import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, initializeApp } from 'firebase/app';
import { getAuth, getReactNativePersistence, initializeAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import {
  FIREBASE_API_KEY,
  FIREBASE_AUTH_DOMAIN,
  FIREBASE_PROJECT_ID,
  FIREBASE_STORAGE_BUCKET,
  FIREBASE_MESSAGING_SENDER_ID,
  FIREBASE_APP_ID,
} from '@env';

// Firebase configuration loaded from environment variables (.env file)
const firebaseConfig = {
  apiKey: FIREBASE_API_KEY,
  authDomain: FIREBASE_AUTH_DOMAIN,
  projectId: FIREBASE_PROJECT_ID,
  storageBucket: FIREBASE_STORAGE_BUCKET,
  messagingSenderId: FIREBASE_MESSAGING_SENDER_ID,
  appId: FIREBASE_APP_ID,
};

// Initialize Firebase
let app;
let auth;
let db;
let storage;

try {
  // Check if app is already initialized
  try {
    app = initializeApp(firebaseConfig);
  } catch (initError) {
    // If app already exists, get the existing instance
    if (initError.code === 'app/already-initialized') {
      app = getApp();
    } else {
      throw initError;
    }
  }
  
  // Initialize Auth with AsyncStorage persistence
  try {
    auth = initializeAuth(app, {
      persistence: getReactNativePersistence(AsyncStorage)
    });
  } catch (authError) {
    // If auth already initialized, get existing instance
    if (authError.code === 'auth/already-initialized') {
      auth = getAuth(app);
    } else {
      throw authError;
    }
  }
  
  // Initialize Firestore
  // Note: In React Native, offline persistence is enabled by default
  db = getFirestore(app);
  
  // Initialize Storage
  storage = getStorage(app);
} catch (error) {
  console.error('Firebase initialization error:', error);
  // Fallback - try to get existing instances
  try {
    if (!app) {
      app = getApp();
    }
    if (!auth) {
      auth = getAuth(app);
    }
    if (!db) {
      db = getFirestore(app);
    }
    if (!storage) {
      storage = getStorage(app);
    }
  } catch (fallbackError) {
    console.error('Firebase fallback initialization error:', fallbackError);
  }
}

export { app, auth, db, storage };

