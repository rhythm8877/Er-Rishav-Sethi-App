import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, Dimensions, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { db } from './firebaseConfig';

const { width } = Dimensions.get('window');
const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

// Helper function to extract storage path from Firebase Storage URL (removes expired tokens)
const extractStoragePathFromUrl = (url) => {
  if (!url || typeof url !== 'string') return null;
  
  try {
    // Pattern: https://firebasestorage.googleapis.com/v0/b/{bucket}/o/{encodedPath}?alt=media&token=...
    // Example: .../o/eventImages%2Fdefault.jpg?alt=media&token=...
    // We need: eventImages/default.jpg
    const match = url.match(/\/o\/([^?&]+)/);
    if (match && match[1]) {
      // Decode the path (may be URL encoded)
      try {
        let decoded = decodeURIComponent(match[1]);
        // Try decoding again if it still looks encoded
        if (decoded.includes('%')) {
          decoded = decodeURIComponent(decoded);
        }
        return decoded;
      } catch (e) {
        // If decoding fails completely, return as-is
        return match[1];
      }
    }
  } catch (error) {
    // Silent fail
  }
  return null;
};

export default function EventDetailScreen({ event, onBack }) {
  const [isDarkMode, setIsDarkMode] = useState(false);

  const toggleDarkMode = () => setIsDarkMode((v) => !v);

  // Handle Android back button
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true; // Prevent default back behavior
    });

    return () => backHandler.remove();
  }, [onBack]);

  const eventInfo = useMemo(() => {
    if (!event) return { location: '', date: '' };
    if (event.desc && event.desc.includes(' | ')) {
      const [location, date] = event.desc.split(' | ');
      return { location, date };
    }
    return { location: event.location || '', date: event.dateDisplay || event.date || '' };
  }, [event]);

  // Construct image source - EXACTLY like blogs (construct public URL directly)
  const imageSource = useMemo(() => {
    if (!event?.imageUrl) {
      return require('../assets/cards.png');
    }
    
    let storagePath = null;
    
    // Extract storage path from Firebase URL (handles expired tokens) or use path directly
    if (event.imageUrl.includes('firebasestorage.googleapis.com')) {
      storagePath = extractStoragePathFromUrl(event.imageUrl);
      if (!storagePath) {
        // If extraction fails, try using URL directly (will likely fail with expired token)
        return { uri: event.imageUrl };
      }
    } else if (event.imageUrl.startsWith('http://') || event.imageUrl.startsWith('https://')) {
      // Non-Firebase URL, use directly
      return { uri: event.imageUrl };
    } else {
      // It's already a path
      storagePath = event.imageUrl;
    }
    
    // Construct public URL directly (EXACTLY like blogs do)
    const path = storagePath.startsWith('eventImages/') ? storagePath : `eventImages/${storagePath}`;
    const encodedPath = encodeURIComponent(path);
    const bucket = db.app.options.storageBucket;
    const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media`;
    
    return { uri: publicUrl };
  }, [event?.imageUrl]);

  const styles = useMemo(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: isDarkMode ? '#1a1a1a' : '#F8FAF9' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 34,
      paddingBottom: 14,
      backgroundColor: isDarkMode ? '#1a1a1a' : '#F8FAF9',
    },
    iconButton: { padding: 8 },
    scrollContent: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28 },
    title: { fontSize: scaledFontSize(26), fontWeight: 'bold', color: isDarkMode ? '#fff' : '#111', marginBottom: 8 },
    location: { fontSize: scaledFontSize(16), color: isDarkMode ? '#e0e0e0' : '#444', marginBottom: 4 },
    date: { fontSize: scaledFontSize(14), color: isDarkMode ? '#aaa' : '#666', marginBottom: 16 },
    image: { width: '100%', height: 220, borderRadius: 16, marginBottom: 20, backgroundColor: isDarkMode ? '#333' : '#f0e7ff' },
    paragraph: { fontSize: scaledFontSize(16), lineHeight: scaledFontSize(24), color: isDarkMode ? '#e0e0e0' : '#333', textAlign: 'justify', marginBottom: 16 },
  }), [isDarkMode]);

  const content = useMemo(() => {
    // Use event description from database if available, otherwise use default content
    if (event?.description) {
      // Split description by paragraphs (double newlines) or by single newlines
      return event.description.split(/\n\n|\n/).filter(p => p.trim().length > 0);
    }
    // Fallback to default content if no description in database
    return [
      'A Parent–Teacher Association (PTA) meeting is a collaborative gathering between parents and teachers that focuses on the holistic growth and development of students. The meeting usually begins with a warm welcome and an outline of the agenda. Teachers share insights about students’ academic performance, classroom behavior, and participation in extracurricular activities.',
      'Parents are encouraged to voice their observations from home, which helps in understanding the child’s progress from multiple perspectives. The discussions often extend to discipline, attendance, overall learning environment, and suggestions for improvement. The goal is to strengthen the partnership between home and school.',
    ];
  }, [event?.description]);

  return (
    <View style={styles.container}>
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={onBack}>
          <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#fff' : '#7C3AED'} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.iconButton} onPress={toggleDarkMode}>
          <Ionicons name={isDarkMode ? 'sunny' : 'moon'} size={24} color={isDarkMode ? '#FFA500' : '#7C3AED'} />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.title}>{event?.title || 'Event'}</Text>
        <Text style={styles.location}>{eventInfo.location}</Text>
        <Text style={styles.date}>{eventInfo.date}</Text>
        <View 
          collapsable={false}
          removeClippedSubviews={false}
          renderToHardwareTextureAndroid={Platform.OS === 'android'}
        >
          <Image
            source={imageSource}
            style={styles.image}
            contentFit="cover"
            transition={0}
            cachePolicy="memory-disk"
            priority="high"
          />
        </View>
        {content.map((p, i) => (
          <Text key={i} style={styles.paragraph}>{p}</Text>
        ))}
      </ScrollView>
    </View>
  );
}


