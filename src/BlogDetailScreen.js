import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, Dimensions, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useUser } from './context/UserContext';
import { db } from './firebaseConfig';

const { width } = Dimensions.get('window');
const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

export default function BlogDetailScreen({ blog, onBack }) {
  const { isAuthenticated, user } = useUser();
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [bookmarkLoading, setBookmarkLoading] = useState(false);

  // Load bookmark status with real-time updates using onSnapshot
  useEffect(() => {
    if (!isAuthenticated || !user || !blog?.id) {
      setBookmarked(false);
      return;
    }

    try {
      const bookmarkRef = doc(db, 'users', user.uid, 'bookmarks', String(blog.id));
      const unsubscribe = onSnapshot(bookmarkRef, (snap) => {
        setBookmarked(snap.exists());
      }, (error) => {
        console.error('Error checking bookmark:', error);
        setBookmarked(false);
      });

      return () => {
        if (unsubscribe) unsubscribe();
      };
    } catch (error) {
      console.error('Error setting up bookmark listener:', error);
      setBookmarked(false);
    }
  }, [isAuthenticated, user, blog?.id]);

  const toggleDarkMode = () => setIsDarkMode((v) => !v);

  const toggleBookmark = async () => {
    if (!isAuthenticated || !user || !blog?.id) return;

    setBookmarkLoading(true);
    try {
      const bookmarkRef = doc(db, 'users', user.uid, 'bookmarks', String(blog.id));
      const next = !bookmarked;
      
      // Optimistic update
      setBookmarked(next);
      
      if (next) {
        await setDoc(bookmarkRef, {
          createdAt: new Date().toISOString(),
          title: blog.title,
        });
      } else {
        await deleteDoc(bookmarkRef);
      }
      // State will update automatically via onSnapshot
    } catch (error) {
      // Revert on error
      setBookmarked((prev) => !prev);
      console.error('Error toggling bookmark:', error);
    } finally {
      setBookmarkLoading(false);
    }
  };

  // Handle Android back button
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true; // Prevent default back behavior
    });

    return () => backHandler.remove();
  }, [onBack]);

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
    headerControls: { flexDirection: 'row', alignItems: 'center' },
    iconButton: { padding: 8, marginLeft: 8 },
    scroll: { flex: 1 },
    content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28 },
    title: { fontSize: scaledFontSize(26), fontWeight: 'bold', color: isDarkMode ? '#fff' : '#111', marginBottom: 8 },
    date: { fontSize: scaledFontSize(14), color: isDarkMode ? '#aaa' : '#666', marginBottom: 16 },
    image: { width: '100%', height: 220, borderRadius: 16, marginBottom: 20, backgroundColor: isDarkMode ? '#333' : '#f0e7ff' },
    paragraph: { fontSize: scaledFontSize(16), lineHeight: scaledFontSize(24), color: isDarkMode ? '#e0e0e0' : '#333', textAlign: 'justify', marginBottom: 16 },
  }), [isDarkMode]);

  // Construct image source - handle both URL and path formats
  const imageSource = useMemo(() => {
    if (!blog?.imgFullUrl && !blog?.imageUrl) {
      return require('../assets/blogs.png');
    }

    const imgUrl = blog.imgFullUrl || blog.imageUrl;
    
    // If it's already a full HTTP URL, use it directly
    if (imgUrl.startsWith('http://') || imgUrl.startsWith('https://')) {
      return { uri: imgUrl };
    }
    
    // Otherwise, construct Firebase Storage URL
    const encodedPath = encodeURIComponent(imgUrl.startsWith('blogImages/') ? imgUrl : `blogImages/${imgUrl}`);
    const bucket = db.app.options.storageBucket;
    return { uri: `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media` };
  }, [blog?.imgFullUrl, blog?.imageUrl]);

  const content = useMemo(() => (
    blog?.blog_content
      ? blog.blog_content.split('\n\n').filter(p => p.trim().length > 0)
      : [
          'Micro-relaxation exercises are quick, focused activities that encourage relaxation, mindfulness, and mental clarity. Unlike long breaks or extensive self-care routines, these activities can be easily introduced into your workday without interfering with productivity.',
          'Deep breathing is one of the simplest yet most effective micro-relaxation techniques. Taking a minute to practice deep, controlled breaths calms the nervous system and sharpens focus for the next task.',
        ]
  ), [blog?.blog_content]);

  return (
    <View style={styles.container}>
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={onBack}>
          <Ionicons name="arrow-back" size={24} color={isDarkMode ? '#fff' : '#7C3AED'} />
        </TouchableOpacity>
        <View style={styles.headerControls}>
          {isAuthenticated && (
            <TouchableOpacity 
              style={styles.iconButton} 
              onPress={toggleBookmark}
              disabled={bookmarkLoading}
            >
              <Ionicons 
                name={bookmarked ? 'bookmark' : 'bookmark-outline'} 
                size={24} 
                color={isDarkMode ? (bookmarked ? '#7C3AED' : '#fff') : '#7C3AED'} 
              />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.iconButton} onPress={toggleDarkMode}>
            <Ionicons name={isDarkMode ? 'sunny' : 'moon'} size={24} color={isDarkMode ? '#FFA500' : '#7C3AED'} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Text style={styles.title}>{blog?.title || 'Blog'}</Text>
        <Text style={styles.date}>{blog?.dateDisplay || blog?.date_created || ''}</Text>
        <Image 
          source={imageSource} 
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
        />
        {content.map((p, i) => (
          <Text key={i} style={styles.paragraph}>{p}</Text>
        ))}
      </ScrollView>
    </View>
  );
}
