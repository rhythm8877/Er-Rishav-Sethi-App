import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Image, StyleSheet, Text, View } from 'react-native';

const { width } = Dimensions.get('window');

export default function SplashScreen({ navigateToLogin, navigateToHome }) {
  // Animation values
  const logoAnim = useRef(new Animated.Value(width)).current;
  const textAnim = useRef(new Animated.Value(-width)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const [animationComplete, setAnimationComplete] = useState(false);
  const animationTimer = useRef(null);
  const navigationTimer = useRef(null);

  // Run the splash screen animations
  useEffect(() => {
    // Start animations
    Animated.sequence([
      // Fade in first
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      // Then slide in logo and text
      Animated.parallel([
        Animated.spring(logoAnim, {
          toValue: 0,
          tension: 50,
          friction: 7,
          useNativeDriver: true,
        }),
        Animated.spring(textAnim, {
          toValue: 0,
          tension: 50,
          friction: 7,
          useNativeDriver: true,
        }),
      ]),
    ]).start(() => {
      // Set state when animation completes
      setAnimationComplete(true);
    });

    // Minimum display time for splash (short, snappy)
    animationTimer.current = setTimeout(() => {
      setAnimationComplete(true);
    }, 1500);
    
    return () => {
      if (animationTimer.current) {
        clearTimeout(animationTimer.current);
      }
      if (navigationTimer.current) {
        clearTimeout(navigationTimer.current);
      }
    };
  }, [logoAnim, textAnim, fadeAnim]);

  // Navigation is handled by App.js based on auth state
  // This component just displays the splash

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <Animated.View 
        style={[
          styles.animatedContainer, 
          { 
            opacity: fadeAnim,
            transform: [{ translateX: logoAnim }] 
          }
        ]}
      >
        <View style={styles.imageContainer}>
          <Image 
            source={require('../assets/rishavsethi.jpeg')} 
            style={styles.image} 
            resizeMode="cover"
          />
        </View>
      </Animated.View>
      
      <Animated.View 
        style={[
          styles.animatedContainer, 
          { 
            opacity: fadeAnim,
            transform: [{ translateX: textAnim }] 
          }
        ]}
      >
        <Text style={styles.textLine}>Welcome to</Text>
        <Text style={styles.textLine}>Er. Rishav Sethi App</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  animatedContainer: {
    marginVertical: 20,
    alignItems: 'center',
  },
  imageContainer: {
    width: 180,
    height: 180,
    borderRadius: 90,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '130%',
    marginTop: 0,
    resizeMode: 'cover',
  },
  textLine: {
    fontSize: 28,
    color: '#7C3AED',
    fontWeight: 'bold',
    textAlign: 'center',
    maxWidth: width * 0.8,
    marginVertical: 5,
  },
});
