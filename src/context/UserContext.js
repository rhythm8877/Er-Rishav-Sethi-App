import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { auth, db } from '../firebaseConfig';

const UserContext = createContext();

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
};

export const UserProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isSkipped, setIsSkipped] = useState(false);

  // Load skip status from AsyncStorage
  useEffect(() => {
    const loadSkipStatus = async () => {
      try {
        const skipped = await AsyncStorage.getItem('userSkipped');
        setIsSkipped(skipped === 'true');
      } catch (error) {
        console.error('Error loading skip status:', error);
      }
    };
    loadSkipStatus();
  }, []);

  // Listen to auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        // Fetch user data from Firestore with offline support
        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          
          // Try to get document - Firestore will use cache automatically if offline
          // In React Native, offline persistence is enabled by default
          const userDoc = await getDoc(userDocRef);
          
          if (userDoc.exists()) {
            const data = userDoc.data();
            setUserData(data);
          } else {
            setUserData(null);
          }
        } catch (error) {
          console.error('Error fetching user data:', error);
          // For offline errors, try to get from cache
          if (error.code === 'unavailable' || error.message?.includes('offline') || error.message?.includes('Failed to get document')) {
            try {
              // Try cache as fallback
              const cachedDoc = await getDoc(userDocRef, { source: 'cache' });
              if (cachedDoc.exists()) {
                setUserData(cachedDoc.data());
              } else {
                // No cache, keep existing data if available
                if (!userData) {
                  setUserData(null);
                }
              }
            } catch (cacheError) {
              // No cache available, keep existing data or set to null
              if (!userData) {
                setUserData(null);
              }
            }
          } else {
            // Other errors - set to null
            setUserData(null);
          }
        }
        setIsSkipped(false); // Clear skip status when user logs in
        await AsyncStorage.removeItem('userSkipped');
      } else {
        setUser(null);
        setUserData(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const logout = async () => {
    try {
      await signOut(auth);
      setUser(null);
      setUserData(null);
      setIsSkipped(false);
      await AsyncStorage.removeItem('userSkipped');
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  const setSkipStatus = async (skip) => {
    setIsSkipped(skip);
    if (skip) {
      await AsyncStorage.setItem('userSkipped', 'true');
    } else {
      await AsyncStorage.removeItem('userSkipped');
    }
  };

  // Refresh user data from Firestore
  const refreshUserData = async () => {
    if (!user) return;
    
    try {
      const userDocRef = doc(db, 'users', user.uid);
      const userDoc = await getDoc(userDocRef);
      
      if (userDoc.exists()) {
        setUserData(userDoc.data());
      } else {
        setUserData(null);
      }
    } catch (error) {
      console.error('Error refreshing user data:', error);
      // Try cache as fallback
      try {
        const userDocRef = doc(db, 'users', user.uid);
        const cachedDoc = await getDoc(userDocRef, { source: 'cache' });
        if (cachedDoc.exists()) {
          setUserData(cachedDoc.data());
        }
      } catch (cacheError) {
        console.error('Cache refresh error:', cacheError);
      }
    }
  };

  // Memoize context value to prevent unnecessary re-renders
  const firstName = useMemo(() => {
    const name = userData?.fullName || user?.displayName || null;
    return name ? name.split(' ')[0] : null;
  }, [userData?.fullName, user?.displayName]);

  const profileImageUrl = useMemo(() => {
    if (userData?.profileImageUrl && userData.profileImageUrl.trim() !== '') {
      return userData.profileImageUrl;
    }
    if (user?.photoURL && user.photoURL.trim() !== '') {
      return user.photoURL;
    }
    return null;
  }, [userData?.profileImageUrl, user?.photoURL]);

  const isAuthenticated = useMemo(() => !!user, [user]);

  const value = useMemo(() => ({
    user,
    userData,
    loading,
    isSkipped,
    logout,
    setSkipStatus,
    isAuthenticated,
    firstName,
    profileImageUrl,
    refreshUserData,
  }), [user, userData, loading, isSkipped, isAuthenticated, firstName, profileImageUrl]);

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
};

