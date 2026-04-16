import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const { width } = Dimensions.get('window');

const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

export default function OfflineScreen({ onRetry }) {
  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#F8FAF9" />
      
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Ionicons name="cloud-offline-outline" size={120} color="#7C3AED" />
        </View>
        
        <Text style={styles.title}>You're Offline</Text>
        
        <Text style={styles.subtitle}>
          Please check your internet connection and try again.
        </Text>
        
        <TouchableOpacity 
          style={styles.retryButton} 
          onPress={onRetry}
          activeOpacity={0.8}
        >
          <Ionicons name="refresh" size={24} color="#fff" style={styles.retryIcon} />
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAF9',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: 400,
  },
  iconContainer: {
    marginBottom: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: scaledFontSize(32),
    fontWeight: 'bold',
    color: '#111',
    marginBottom: 16,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: scaledFontSize(16),
    color: '#666',
    textAlign: 'center',
    marginBottom: 40,
    lineHeight: scaledFontSize(24),
    paddingHorizontal: 20,
  },
  retryButton: {
    backgroundColor: '#7C3AED',
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 150,
    elevation: 2,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  retryIcon: {
    marginRight: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: scaledFontSize(18),
    fontWeight: '600',
  },
});

