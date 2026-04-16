import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import NetInfo from '@react-native-community/netinfo';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { collection, getDocs, limit, orderBy, query, startAfter } from 'firebase/firestore';
import { listAll, ref as storageRef } from 'firebase/storage';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    Dimensions,
    FlatList,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUser } from './context/UserContext';
import { db, storage } from './firebaseConfig';
import { dataCache } from './utils/dataCache';

const { width } = Dimensions.get('window');

// Helper functions for responsive sizing
const responsiveDimension = (min, max) => {
  const scale = width / 375; // Base width
  return Math.round(min + (max - min) * Math.min(scale, 1.5));
};

const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

// Default fallback carousel image
const DEFAULT_CAROUSEL_IMG = require('../assets/cards.png');

const LOCAL_EVENT_IMG = require('../assets/cards.png');
const EVENTS_PER_PAGE = 10;

const SORT_OPTIONS = [
  { key: 'newest', label: 'Latest Events' },
  { key: 'oldest', label: 'Oldest Events'   },
];

// Helper function to extract storage path from Firebase Storage URL (removes expired tokens)
// This is needed because Firestore stores full URLs with tokens that expire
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
        if (__DEV__) {
          console.log('✓ Extracted path from Firebase URL:', decoded);
        }
        return decoded;
      } catch (e) {
        // If decoding fails completely, return as-is
        if (__DEV__) {
          console.warn('Failed to decode path, using as-is:', match[1]);
        }
        return match[1];
      }
    }
  } catch (error) {
    if (__DEV__) {
      console.error('Error extracting path from URL:', error);
    }
  }
  return null;
};

// Memoized Carousel Item Component - prevents image reloading on scroll
const CarouselItem = memo(({ item, height, containerStyle, imageStyle, storageBucket }) => {
  // Construct image source from Firebase Storage path or URL
  const imageSource = useMemo(() => {
    if (!item) {
      return DEFAULT_CAROUSEL_IMG;
    }
    
    // If it's already a Firebase Storage URL, use it directly
    if (typeof item === 'string' && (item.startsWith('http://') || item.startsWith('https://'))) {
      return { uri: item };
    }
    
    // If it's a path, construct public URL (like blogs)
    if (typeof item === 'string') {
      const path = item.startsWith('carouselImages/') ? item : `carouselImages/${item}`;
      const encodedPath = encodeURIComponent(path);
      const bucket = storageBucket || db.app.options.storageBucket;
      return { uri: `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media` };
    }
    
    // Fallback to default image
    return DEFAULT_CAROUSEL_IMG;
  }, [item, storageBucket]);
  
  return (
    <View 
      style={[containerStyle, { height }]} 
      collapsable={false}
      removeClippedSubviews={false}
      renderToHardwareTextureAndroid={Platform.OS === 'android'}
    >
      <Image 
        source={imageSource} 
        style={imageStyle} 
        contentFit="cover"
        transition={0}
        cachePolicy="memory-disk"
        priority="high"
      />
    </View>
  );
}, (prevProps, nextProps) => {
  // Only re-render if item reference actually changes
  return (
    prevProps.item === nextProps.item &&
    prevProps.height === nextProps.height &&
    prevProps.containerStyle === nextProps.containerStyle &&
    prevProps.imageStyle === nextProps.imageStyle &&
    prevProps.storageBucket === nextProps.storageBucket
  );
});

// Memoized User Avatar component - MUST be outside component to maintain stable reference
// Moving this outside prevents React from creating new component type on each render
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

// Memoized EventCard component - MUST be outside component to maintain stable reference
// Uses Firebase SDK getDownloadURL to get fresh URLs (bypasses 403 errors)
const EventCard = memo(({ event, height, navigate, styles: eventStyles }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const [imageError, setImageError] = useState(false);
  
  const handleLongPress = useCallback(() => {
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.97, duration: 90, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 6, useNativeDriver: true }),
    ]).start();
  }, [scale]);
  
  // Construct image source - EXACTLY like blogs (construct public URL directly)
  const imageSource = useMemo(() => {
    if (!event.imageUrl) {
      return LOCAL_EVENT_IMG;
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
  }, [event.imageUrl]);

  // Construct event object for navigation (matching EventDetailScreen expected format)
  const handlePress = useCallback(() => {
    navigate({
      ...event,
      desc: `${event.location} | ${event.dateDisplay || ''}`,
      imageUrl: event.imageUrl, // Pass the path/URL directly
    });
  }, [navigate, event]);

  return (
    <Animated.View 
      style={[eventStyles.eventCard, { height, transform: [{ scale }] }]} 
      collapsable={false}
      removeClippedSubviews={false}
      renderToHardwareTextureAndroid={Platform.OS === 'android'}
      needsOffscreenAlphaCompositing={Platform.OS === 'android'}
    >
      <TouchableOpacity activeOpacity={0.9} onPress={handlePress} onLongPress={handleLongPress} style={{ height }}>
        {imageError ? (
          <View style={[eventStyles.eventImage, { backgroundColor: '#F3E8FF', justifyContent: 'center', alignItems: 'center' }]}>
            <Ionicons name="image-outline" size={48} color="#7C3AED" />
          </View>
        ) : (
          <Image
            source={imageSource}
            key={`event-${event.id}-${event.imageUrl || 'no-img'}`}
            style={eventStyles.eventImage}
            contentFit="cover"
            transition={0}
            cachePolicy="memory-disk"
            priority="normal"
            onError={(error) => {
              if (__DEV__) {
                console.error('=== EventCard image load ERROR for event:', event.id, '===');
                console.error('  - Image source:', JSON.stringify(imageSource));
                console.error('  - Error object:', error);
                console.error('  - Platform:', Platform.OS);
                console.error('  - event.imageUrl was:', event.imageUrl);
                console.error('  - storageBucket was:', storageBucket);
              }
              setImageError(true);
            }}
            onLoad={() => {
              if (__DEV__) {
                console.log('✓ EventCard image loaded successfully for event:', event.id);
              }
              setImageError(false);
            }}
          />
        )}
        <View style={eventStyles.eventOverlay}>
          <Text style={eventStyles.eventTitle}>{event.title}</Text>
          <Text style={eventStyles.eventDesc}>{event.location} | {event.dateDisplay || ''}</Text>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}, (prevProps, nextProps) => {
  // Custom comparison to prevent unnecessary re-renders
  return (
    prevProps.event.id === nextProps.event.id &&
    prevProps.event.imageUrl === nextProps.event.imageUrl &&
    prevProps.event.title === nextProps.event.title &&
    prevProps.event.location === nextProps.event.location &&
    prevProps.event.dateDisplay === nextProps.event.dateDisplay &&
    prevProps.height === nextProps.height &&
    prevProps.navigate === nextProps.navigate
  );
});

const HomeScreen = ({ navigateToBlogs, navigateToConnect, navigateToProfile, navigateToEventDetail, isVisible = true }) => {
  const { firstName, profileImageUrl, isAuthenticated, isSkipped } = useUser();
  const [isAutoScrolling, setIsAutoScrolling] = useState(true);
  const [sortBy, setSortBy] = useState('newest');
  const [showSortOptions, setShowSortOptions] = useState(false);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [endReached, setEndReached] = useState(false);
  const [lastDoc, setLastDoc] = useState(null);
  const [carouselImages, setCarouselImages] = useState([]);
  const [carouselLoading, setCarouselLoading] = useState(true);
  
  // Safe area
  const insets = useSafeAreaInsets();

  // Carousel refs - clean and minimal
  const flatListRef = useRef(null);
  const carouselTimer = useRef(null);
  const isMounted = useRef(true);
  const carouselIndexRef = useRef(1); // Start at first real image (index 1)
  const isUserScrolling = useRef(false); // Track if user is manually scrolling
  const isBoundaryJumping = useRef(false); // Prevent race conditions during boundary jumps

  // Responsive dimensions (slightly tighter than reference)
  const carouselHeight = responsiveDimension(100, 160);
  const eventCardHeight = responsiveDimension(130, 180);
  
  // Fetch carousel images from Firestore (metadata) and Firebase Storage
  useEffect(() => {
    const loadCarouselImages = async () => {
      // Check cache first - use long TTL (1 hour) since carousel images don't change often
      const cacheKey = 'carouselImages';
      const cachedImages = dataCache.get(cacheKey);
      
      if (cachedImages) {
        if (__DEV__) {
          console.log('Using cached carousel images');
        }
        setCarouselImages(cachedImages);
        setCarouselLoading(false);
        return;
      }
      
      try {
        setCarouselLoading(true);
        
        // First, try to load image metadata from Firestore collection 'carousel'
        // Expected Firestore structure:
        // collection: 'carousel'
        // documents: { imagePath: string, displayOrder: number, isActive: boolean }
        let firestoreImages = [];
        try {
          const carouselQuery = query(
            collection(db, 'carousel'),
            orderBy('displayOrder', 'asc')
          );
          const carouselSnapshot = await getDocs(carouselQuery);
          
          firestoreImages = carouselSnapshot.docs
            .map(doc => {
              const data = doc.data();
              return {
                id: doc.id,
                imagePath: data.imagePath || data.path || '',
                displayOrder: data.displayOrder || 999,
                isActive: data.isActive !== false, // Default to true if not specified
              };
            })
            .filter(item => item.isActive && item.imagePath) // Only active images with valid paths
            .sort((a, b) => a.displayOrder - b.displayOrder); // Sort by displayOrder
        } catch (firestoreError) {
          if (__DEV__) {
            console.warn('Firestore carousel collection not found or error:', firestoreError.message);
            console.log('Falling back to Firebase Storage listing');
          }
        }
        
        // If Firestore data exists, use it; otherwise fall back to Storage listing
        let imagePaths = [];
        
        if (firestoreImages.length > 0) {
          // Use Firestore metadata for ordering
          imagePaths = firestoreImages.map(item => {
            // Ensure path includes 'carouselImages/' prefix if not already present
            const path = item.imagePath.startsWith('carouselImages/') 
              ? item.imagePath 
              : `carouselImages/${item.imagePath}`;
            return path;
          });
          
          if (__DEV__) {
            console.log('Carousel images loaded from Firestore:', imagePaths.length, 'images');
          }
        } else {
          // Fallback: List all images from Firebase Storage
          const carouselRef = storageRef(storage, 'carouselImages/');
          const result = await listAll(carouselRef);
          
          if (result.items.length > 0) {
            // Get full paths and sort alphabetically as fallback
            imagePaths = result.items
              .map(item => item.fullPath) // This gives us paths like "carouselImages/image1.jpg"
              .sort(); // Sort alphabetically for consistent ordering
            
            if (__DEV__) {
              console.log('Carousel images loaded from Storage (fallback):', imagePaths.length, 'images');
            }
          }
        }
        
        // Remove the 3-image limit - show all images
        // Only ensure minimum of 1 image for carousel functionality
        if (imagePaths.length === 0) {
          if (__DEV__) {
            console.warn('No carousel images found in Firestore or Firebase Storage');
          }
          setCarouselImages([]);
        } else {
          // Use all images without limiting to 3
          // Only duplicate if single image (for infinite loop requirement)
          let images = [...imagePaths];
          if (images.length === 1) {
            // If only 1 image, duplicate it 2 times for proper infinite looping (need at least 2)
            images = [images[0], images[0]];
          }
          // For 2+ images, use them all - no duplication needed
          
          if (__DEV__) {
            console.log('Carousel images after processing:', images.length, 'images');
          }
          
          // Cache the images for 1 hour (3600000 ms)
          dataCache.set(cacheKey, images, 3600000);
          setCarouselImages(images);
        }
      } catch (error) {
        console.error('Error loading carousel images:', error);
        if (__DEV__) {
          console.error('Carousel loading error details:', error.message, error.code);
        }
        // Don't set fallback on error - show empty state
        setCarouselImages([]);
      } finally {
        setCarouselLoading(false);
      }
    };
    
    if (isVisible) {
      loadCarouselImages();
    }
  }, [isVisible]);
  
  // Create infinite carousel array - for forward loop: [last, 1, 2, 3, first]
  // This allows seamless forward scrolling: 1 → 2 → 3 → 1 (jump from last duplicate to first real)
  const infiniteCarouselImages = useMemo(() => {
    if (carouselImages.length === 0) {
      // Return empty array while loading - will show nothing until images load
      return [];
    }
    
    const lastIndex = carouselImages.length - 1;
    const infiniteArray = [
      carouselImages[lastIndex], // Duplicate last image at start (for backward scroll boundary)
      ...carouselImages,          // All real images (1, 2, 3)
      carouselImages[0],          // Duplicate first image at end (for forward loop)
    ];
    
    if (__DEV__) {
      console.log('Infinite carousel array created:', infiniteArray.length, 'items');
    }
    
    return infiniteArray;
  }, [carouselImages]);
  
  // Memoize carousel data to prevent recreation
  const memoizedCarouselData = useMemo(() => infiniteCarouselImages, [infiniteCarouselImages]);
  
  // Memoize storage bucket to prevent recreation on every render
  const storageBucket = useMemo(() => db.app.options.storageBucket, []);
  
  // Move renderItem and keyExtractor callbacks to top level to fix hooks violation
  const renderCarouselItem = useCallback(({ item }) => (
    <CarouselItem 
      item={item} 
      height={carouselHeight} 
      containerStyle={styles.carouselImageContainer}
      imageStyle={styles.carouselImage}
      storageBucket={storageBucket}
    />
  ), [carouselHeight, storageBucket]);
  
  const carouselKeyExtractor = useCallback((_, idx) => idx.toString(), []);


  // Parse date from format dd/MM/yy (same as blogs)
  const parseEventDate = useCallback((dateString) => {
    if (!dateString || typeof dateString !== 'string') {
      return new Date(0);
    }
    try {
      const [dd, mm, yy] = dateString.trim().split('/');
      const year = Number(yy) + 2000;
      return new Date(year, Number(mm) - 1, Number(dd));
    } catch {
      return new Date(0);
    }
  }, []);

  // Load first page of events - simplified like blogs
  const loadFirstPage = useCallback(async () => {
    try {
      setLoading(true);
      setEndReached(false);
      
      // Use orderBy('__name__') for consistent pagination like blogs
      // We'll sort client-side by date
      const q = query(
        collection(db, 'events'),
        orderBy('__name__'),
        limit(EVENTS_PER_PAGE)
      );
      let snap;
      try {
        snap = await getDocs(q);
      } catch (err) {
        // Offline fallback: try cache
        try {
          snap = await getDocs(q, { source: 'cache' });
        } catch (_) {
          throw err;
        }
      }
      
      const items = snap.docs.map((docSnap) => {
        const data = docSnap.data();
        const dateString = data.date_visited || '';
        const imageUrl = data.event_img || null;
        
        // Debug logging to see what we're getting from Firestore
        if (__DEV__) {
          console.log('=== Event data for', docSnap.id, '(loadFirstPage) ===');
          console.log('  - event_img field:', imageUrl);
          console.log('  - Type:', typeof imageUrl);
          console.log('  - Is null:', imageUrl === null);
          console.log('  - Is empty string:', imageUrl === '');
          console.log('  - Length:', imageUrl ? imageUrl.length : 0);
        }
        
        return {
          id: docSnap.id,
          title: data.event_title || 'Event',
          location: data.location || '',
          dateDisplay: dateString,
          dateObj: dateString ? parseEventDate(dateString) : new Date(0),
          description: data.event_description || '',
          imageUrl: imageUrl, // Store path directly like blogs
        };
      });
      
      // Sort by date client-side
      items.sort((a, b) => {
        const dateA = a.dateObj.getTime();
        const dateB = b.dateObj.getTime();
        
        if (sortBy === 'newest') {
          return dateB - dateA; // Descending (newest first)
        } else {
          return dateA - dateB; // Ascending (oldest first)
        }
      });
      
      setEvents(items);
      setLastDoc(snap.docs.length ? snap.docs[snap.docs.length - 1] : null);
      
      if (snap.size < EVENTS_PER_PAGE) {
        setEndReached(true);
      }
    } catch (e) {
      console.error('Error loading events:', e);
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, [sortBy, parseEventDate]);

  // Load more events (pagination) - simplified like blogs
  const loadMore = useCallback(async () => {
    if (loadingMore || endReached) return;
    if (events.length < EVENTS_PER_PAGE) {
      setEndReached(true);
      return;
    }
    if (!lastDoc) return;

    try {
      setLoadingMore(true);
      const q = query(
        collection(db, 'events'),
        orderBy('__name__'),
        startAfter(lastDoc),
        limit(EVENTS_PER_PAGE)
      );
      let snap;
      try {
        snap = await getDocs(q);
      } catch (err) {
        // Offline fallback: try cache
        try {
          snap = await getDocs(q, { source: 'cache' });
        } catch (_) {
          throw err;
        }
      }
      
      if (snap.empty) {
        setEndReached(true);
        return;
      }
      
      const items = snap.docs.map((docSnap) => {
        const data = docSnap.data();
        const dateString = data.date_visited || '';
        const imageUrl = data.event_img || null;
        
        // Debug logging to see what we're getting from Firestore (loadMore)
        if (__DEV__) {
          console.log('=== Event data for', docSnap.id, '(loadMore) ===');
          console.log('  - event_img field:', imageUrl);
          console.log('  - Type:', typeof imageUrl);
        }
        
        return {
          id: docSnap.id,
          title: data.event_title || 'Event',
          location: data.location || '',
          dateDisplay: dateString,
          dateObj: dateString ? parseEventDate(dateString) : new Date(0),
          description: data.event_description || '',
          imageUrl: imageUrl, // Store path directly like blogs
        };
      });
      
      // Avoid duplicates
      setEvents(prev => {
        const existing = new Set(prev.map(e => e.id));
        const merged = [...prev];
        for (const it of items) {
          if (!existing.has(it.id)) {
            merged.push(it);
          }
        }
        
        // Re-sort entire list by date
        merged.sort((a, b) => {
          const dateA = a.dateObj.getTime();
          const dateB = b.dateObj.getTime();
          
          if (sortBy === 'newest') {
            return dateB - dateA;
          } else {
            return dateA - dateB;
          }
        });
        
        return merged;
      });
      
      setLastDoc(snap.docs.length ? snap.docs[snap.docs.length - 1] : null);
      if (snap.size < EVENTS_PER_PAGE) {
        setEndReached(true);
      }
    } catch (error) {
      console.error('Error loading more events:', error);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, endReached, lastDoc, events, sortBy, parseEventDate]);

  // Load events when component mounts, becomes visible, or sort order changes
  useEffect(() => {
    if (isVisible) {
      loadFirstPage();
    }
  }, [isVisible, sortBy, loadFirstPage]);

  // When network reconnects while on Home and list is empty, try loading
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      if (isVisible && state.isConnected && events.length === 0 && !loading) {
        loadFirstPage();
      }
    });
    return () => unsub();
  }, [isVisible, events.length, loading, loadFirstPage]);

  // Determine greeting text and avatar
  // Show first name only if user is authenticated (logged in/signed up), not if just skipped
  const greetingName = isAuthenticated && firstName ? firstName : 'User';
  // Memoize showUserImage to prevent recalculation on every render
  const showUserImage = useMemo(() => 
    isAuthenticated && profileImageUrl && profileImageUrl.trim() !== '',
    [isAuthenticated, profileImageUrl]
  );

  // Memoize image source to prevent unnecessary reloads
  const imageSource = useMemo(() => {
    if (showUserImage && profileImageUrl) {
      return { uri: profileImageUrl };
    }
    return null;
  }, [showUserImage, profileImageUrl]);

  // Removed old onViewableItemsChanged - not needed with clean approach

  // Clean auto-scroll management
  const stopAutoScroll = useCallback(() => {
    if (carouselTimer.current) {
      clearInterval(carouselTimer.current);
      carouselTimer.current = null;
    }
  }, []);

  const startAutoScroll = useCallback(() => {
    stopAutoScroll();
    
    if (!isMounted.current || !isVisible || isUserScrolling.current) {
      return;
    }
    
    // Only start if we have images
    if (infiniteCarouselImages.length === 0) {
      return;
    }
    
    const scrollInterval = Platform.OS === 'android' ? 3000 : 2500;
    
    carouselTimer.current = setInterval(() => {
      // Don't auto-scroll if user is scrolling or component unmounted
      if (!isMounted.current || isUserScrolling.current || !flatListRef.current) {
        stopAutoScroll();
        return;
      }
      
      // Get current index
      const currentIndex = carouselIndexRef.current;
      const lastRealIndex = infiniteCarouselImages.length - 2; // Last real image index
      
      // Calculate next index
      let nextIndex = currentIndex + 1;
      
      // If we've reached the end, loop to first real image
      if (nextIndex > lastRealIndex) {
        nextIndex = 1; // Loop back to first real image
      }
      
      // Update ref and scroll
      carouselIndexRef.current = nextIndex;
      
      // Platform-specific scroll method for reliability
      // Android: Use scrollToOffset (more reliable on Android)
      // iOS: Use scrollToIndex (works well on iOS)
      if (Platform.OS === 'android') {
        try {
          const carouselWidth = width - 36;
          const targetOffset = carouselWidth * nextIndex;
          flatListRef.current.scrollToOffset({
            offset: targetOffset,
            animated: true,
          });
        } catch (err) {
          // Fallback to scrollToIndex if scrollToOffset fails
          try {
            flatListRef.current.scrollToIndex({
              index: nextIndex,
              animated: true,
              viewPosition: 0.5
            });
          } catch (fallbackErr) {
            console.log('Auto-scroll error:', fallbackErr);
          }
        }
      } else {
        // iOS: Use scrollToIndex first (preferred on iOS)
        try {
          flatListRef.current.scrollToIndex({
            index: nextIndex,
            animated: true,
            viewPosition: 0.5
          });
        } catch (err) {
          // Fallback to scrollToOffset if scrollToIndex fails
          try {
            const carouselWidth = width - 36;
            const targetOffset = carouselWidth * nextIndex;
            flatListRef.current.scrollToOffset({
              offset: targetOffset,
              animated: true,
            });
          } catch (fallbackErr) {
            console.log('Auto-scroll error:', fallbackErr);
          }
        }
      }
    }, scrollInterval);
  }, [isVisible, infiniteCarouselImages, stopAutoScroll]);
  
  // Initialize carousel when images load
  useEffect(() => {
    isMounted.current = true;
    
    if (infiniteCarouselImages.length > 0 && flatListRef.current) {
      carouselIndexRef.current = 1; // Start at first real image
      
      // Initialize scroll position to first real image
      setTimeout(() => {
        if (flatListRef.current && isMounted.current) {
          try {
            flatListRef.current.scrollToIndex({
              index: 1,
              animated: false,
              viewPosition: 0.5
            });
          } catch (err) {
            // Ignore initialization errors
          }
        }
      }, 100);
    }
    
    return () => {
      isMounted.current = false;
      stopAutoScroll();
    };
  }, [infiniteCarouselImages, stopAutoScroll]);

  // Start auto-scroll when component is visible
  useEffect(() => {
    if (isVisible && isMounted.current && infiniteCarouselImages.length > 0) {
      const timeoutId = setTimeout(() => {
        if (isMounted.current && isVisible) {
          startAutoScroll();
        }
      }, 500); // Small delay to ensure screen is ready
      
      return () => {
        clearTimeout(timeoutId);
        stopAutoScroll();
      };
    } else {
      stopAutoScroll();
    }
  }, [isVisible, startAutoScroll, stopAutoScroll, infiniteCarouselImages]);

  // Handle auto-scrolling state changes
  useEffect(() => {
    if (isAutoScrolling && isVisible && isMounted.current && infiniteCarouselImages.length > 0) {
      const timeoutId = setTimeout(() => {
        if (isAutoScrolling && isMounted.current && isVisible) {
          startAutoScroll();
        }
      }, 300);
      
      return () => {
        clearTimeout(timeoutId);
        stopAutoScroll();
      };
    } else {
      stopAutoScroll();
    }
  }, [isAutoScrolling, isVisible, startAutoScroll, stopAutoScroll, infiniteCarouselImages]);

  // Clean touch handlers
  const handleTouchStart = useCallback(() => {
    isUserScrolling.current = true;
    setIsAutoScrolling(false);
    stopAutoScroll();
  }, [stopAutoScroll]);

  const handleTouchEnd = useCallback(() => {
    // Small delay before resuming auto-scroll to ensure user is done
    setTimeout(() => {
      isUserScrolling.current = false;
      setIsAutoScrolling(true);
    }, 2000); // Resume auto-scroll 2 seconds after user stops
  }, []);

  // Clean scroll handler - only for boundary detection during manual scroll
  const handleScroll = useCallback((event) => {
    if (!flatListRef.current || !isMounted.current || isBoundaryJumping.current) {
      return;
    }
    
    const offsetX = event.nativeEvent.contentOffset.x;
    const carouselWidth = width - 36;
    // Use Math.round on Android for better accuracy, Math.floor on iOS
    // Android reports scroll offsets slightly differently, so rounding works better
    const scrollIndex = Platform.OS === 'android' 
      ? Math.round(offsetX / carouselWidth) 
      : Math.floor(offsetX / carouselWidth);
    
    // Update index ref for valid real images only
    const lastRealIndex = infiniteCarouselImages.length - 2;
    
    if (scrollIndex >= 1 && scrollIndex <= lastRealIndex) {
      carouselIndexRef.current = scrollIndex;
    }
  }, [infiniteCarouselImages]);

  // Clean boundary correction - handles infinite loop seamlessly
  const handleMomentumScrollEnd = useCallback((event) => {
    if (!isMounted.current || !flatListRef.current || isBoundaryJumping.current) {
      return;
    }
    
    try {
      const offsetX = event.nativeEvent.contentOffset.x;
      const carouselWidth = width - 36;
      // Use Math.round on Android for better accuracy, Math.floor on iOS
      const scrollIndex = Platform.OS === 'android'
        ? Math.round(offsetX / carouselWidth)
        : Math.floor(offsetX / carouselWidth);
      const lastRealIndex = infiniteCarouselImages.length - 2;
      
      // Check if we're at a duplicate boundary
      if (scrollIndex === 0) {
        // At duplicate last image - jump to real last image
        isBoundaryJumping.current = true;
        carouselIndexRef.current = lastRealIndex;
        
        requestAnimationFrame(() => {
          if (flatListRef.current && isMounted.current) {
            const targetOffset = carouselWidth * lastRealIndex;
            
            // Platform-specific scroll method
            if (Platform.OS === 'android') {
              // Android: Prefer scrollToOffset for reliability
              try {
                flatListRef.current.scrollToOffset({
                  offset: targetOffset,
                  animated: false,
                });
              } catch (err) {
                try {
                  flatListRef.current.scrollToIndex({
                    index: lastRealIndex,
                    animated: false,
                    viewPosition: 0.5
                  });
                } catch (e) {
                  // Ignore errors
                }
              }
            } else {
              // iOS: Prefer scrollToIndex
              try {
                flatListRef.current.scrollToIndex({
                  index: lastRealIndex,
                  animated: false,
                  viewPosition: 0.5
                });
              } catch (err) {
                try {
                  flatListRef.current.scrollToOffset({
                    offset: targetOffset,
                    animated: false,
                  });
                } catch (e) {
                  // Ignore errors
                }
              }
            }
            isBoundaryJumping.current = false;
          }
        });
      } else if (scrollIndex >= infiniteCarouselImages.length - 1) {
        // At duplicate first image - jump to real first image
        isBoundaryJumping.current = true;
        carouselIndexRef.current = 1;
        
        requestAnimationFrame(() => {
          if (flatListRef.current && isMounted.current) {
            const targetOffset = carouselWidth * 1;
            
            // Platform-specific scroll method
            if (Platform.OS === 'android') {
              // Android: Prefer scrollToOffset for reliability
              try {
                flatListRef.current.scrollToOffset({
                  offset: targetOffset,
                  animated: false,
                });
              } catch (err) {
                try {
                  flatListRef.current.scrollToIndex({
                    index: 1,
                    animated: false,
                    viewPosition: 0.5
                  });
                } catch (e) {
                  // Ignore errors
                }
              }
            } else {
              // iOS: Prefer scrollToIndex
              try {
                flatListRef.current.scrollToIndex({
                  index: 1,
                  animated: false,
                  viewPosition: 0.5
                });
              } catch (err) {
                try {
                  flatListRef.current.scrollToOffset({
                    offset: targetOffset,
                    animated: false,
                  });
                } catch (e) {
                  // Ignore errors
                }
              }
            }
            isBoundaryJumping.current = false;
          }
        });
      } else {
        // Normal position - update index
        if (scrollIndex >= 1 && scrollIndex <= lastRealIndex) {
          carouselIndexRef.current = scrollIndex;
        }
      }
    } catch (err) {
      isBoundaryJumping.current = false;
    }
  }, [infiniteCarouselImages]);

  const getItemLayout = (_, index) => {
    const carouselWidth = width - 36;
    
    return {
      length: carouselWidth,
      offset: carouselWidth * index,
      index,
    };
  };

  const handleScrollToIndexFailed = (info) => {
    const wait = new Promise(resolve => setTimeout(resolve, 500));
    wait.then(() => {
      if (flatListRef.current && isMounted.current) {
        flatListRef.current.scrollToIndex({ 
          index: info.index, 
          animated: false,
          viewPosition: 0.5
        });
      }
    });
  };

  const handleSortChange = (option) => {
    setSortBy(option.key);
    setShowSortOptions(false);
  };

  // Handle scroll for events list pagination
  const handleEventsScroll = useCallback((event) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const paddingToBottom = 20;
    const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - paddingToBottom;
    
    if (isCloseToBottom && !loadingMore && !endReached) {
      loadMore();
    }
  }, [loadingMore, endReached, loadMore]);

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      
      {/* Top Header Section */}
      <View style={styles.header}>
        <View style={styles.userInfo}>
          <View 
            style={styles.imageContainer}
            collapsable={false}
            removeClippedSubviews={false}
            renderToHardwareTextureAndroid={Platform.OS === 'android'}
            needsOffscreenAlphaCompositing={Platform.OS === 'android'}
          >
            <Image
              source={require('../assets/rishavsethi.jpeg')}
              key="rishavsethi-header"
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

      {/* Greeting + User Icon row */}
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
          <Text style={styles.welcomeText}>Er. Rishav Sethi in Events</Text>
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

      {/* Carousel Section */}
      <View style={styles.carouselSection}>
        <View style={[styles.carouselContainer, { height: carouselHeight }]}>
          {carouselLoading ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <ActivityIndicator size="small" color="#7C3AED" />
            </View>
          ) : memoizedCarouselData.length === 0 ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F3E8FF', borderRadius: 16 }}>
              <Ionicons name="image-outline" size={48} color="#7C3AED" />
            </View>
          ) : (
            <FlatList
              ref={flatListRef}
              data={memoizedCarouselData}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScrollBeginDrag={handleTouchStart}
              onScrollEndDrag={handleTouchEnd}
              onScroll={handleScroll}
              scrollEventThrottle={16}
              onMomentumScrollEnd={handleMomentumScrollEnd}
              initialScrollIndex={1}
              getItemLayout={getItemLayout}
              onScrollToIndexFailed={handleScrollToIndexFailed}
              renderItem={renderCarouselItem}
              removeClippedSubviews={false}
              keyExtractor={carouselKeyExtractor}
              decelerationRate="fast"
              disableIntervalMomentum={true}
              maxToRenderPerBatch={Platform.OS === 'android' ? 10 : 5}
              windowSize={Platform.OS === 'android' ? 10 : 5}
              initialNumToRender={Platform.OS === 'android' ? 5 : 3}
              // iOS: Use snapToInterval for better snapping
              // Android: Don't use snapToInterval (conflicts with pagingEnabled)
              {...(Platform.OS === 'ios' && {
                snapToInterval: width - 36,
                snapToAlignment: 'start',
              })}
            />
          )}
        </View>
      </View>

      {/* Events Section */}
      <View style={styles.eventsSection}>
        {/* Events Header with sort button */}
        <View style={styles.eventsHeader}>
          <MaterialIcons name="event" size={22} color="#7C3AED" style={{ marginRight: 8 }} />
          <Text style={styles.eventsTitle}>Events</Text>
          <TouchableOpacity 
            style={styles.sortButton}
            onPress={() => setShowSortOptions(!showSortOptions)}
          >
            <Text style={styles.sortButtonText}>
              {SORT_OPTIONS.find(option => option.key === sortBy).label}
            </Text>
            <Ionicons 
              name={showSortOptions ? "chevron-up" : "chevron-down"} 
              size={16} 
              color="#7C3AED" 
            />
          </TouchableOpacity>
        </View>

        {/* Sort options dropdown */}
        {showSortOptions && (
          <View style={styles.sortDropdown}>
            {SORT_OPTIONS.map((option) => (
              <TouchableOpacity
                key={option.key}
                style={[
                  styles.sortOption,
                  sortBy === option.key && styles.sortOptionSelected
                ]}
                onPress={() => handleSortChange(option)}
              >
                <Text 
                  style={[
                    styles.sortOptionText,
                    sortBy === option.key && styles.sortOptionTextSelected
                  ]}
                >
                  {option.label}
                </Text>
                {sortBy === option.key && (
                  <Ionicons name="checkmark" size={16} color="#7C3AED" />
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Events List - Scrollable */}
        <ScrollView 
          showsVerticalScrollIndicator={false} 
          style={styles.eventsScrollView}
          contentContainerStyle={styles.eventsScrollContent}
          onScrollBeginDrag={() => setShowSortOptions(false)}
          onScroll={handleEventsScroll}
          scrollEventThrottle={400}
        >
          {loading && events.length === 0 ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#7C3AED" />
              <Text style={styles.loadingText}>Loading events...</Text>
            </View>
          ) : events.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="calendar-outline" size={48} color="#999" />
              <Text style={styles.emptyText}>No events available</Text>
            </View>
          ) : (
            <>
              {events.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  height={eventCardHeight}
                  navigate={navigateToEventDetail}
                  styles={styles}
                />
              ))}
              {loadingMore && (
                <View style={styles.loadMoreContainer}>
                  <ActivityIndicator size="small" color="#7C3AED" />
                </View>
              )}
            </>
          )}
          {/* Small spacer so the last card clears the bottom nav */}
          <View style={[styles.bottomSpacer, { height: (Platform.OS === 'android' ? 160 : 120) + insets.bottom }]} />
        </ScrollView>
      </View>

      {/* Bottom Navigation Bar */}
      <View style={[styles.bottomNav, { paddingBottom: insets.bottom + 20 }]}>
        <TouchableOpacity style={styles.navItem}>
          <Ionicons name="home" size={24} color="#7C3AED" style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: '#7C3AED' }]}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToBlogs}>
          <Ionicons name="book-outline" size={24} color="#666" style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: '#666' }]}>Blogs</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToConnect}>
          <Ionicons name="people-outline" size={24} color="#666" style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: '#666' }]}>Connect</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToProfile}>
          <Ionicons name="person-outline" size={24} color="#666" style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: '#666' }]}>Profile</Text>
        </TouchableOpacity>
      </View>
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
  imageContainer: {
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
  welcomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 0,
    marginTop: 8,
    marginBottom: 8,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  greeting: {
    fontSize: scaledFontSize(18),
    fontWeight: 'bold',
    color: '#222',
  },
  waveIcon: {
    fontSize: scaledFontSize(18),
    marginLeft: 4,
  },
  welcomeText: {
    fontSize: scaledFontSize(20),
    fontWeight: 'bold',
    color: '#111',
    marginTop: 2,
  },
  userAvatarContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarImageContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#7C3AED',
  },
  userAvatarImage: {
    width: '100%',
    height: '100%',
  },
  carouselSection: {
    marginBottom: 8,
  },
  carouselContainer: {
    width: '100%',
    borderRadius: 18,
    overflow: 'hidden',
  },
  carouselImageContainer: {
    width: width - 36,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#F3E8FF',
  },
  carouselImage: {
    width: '100%',
    height: '100%',
    borderRadius: 18,
  },
  eventsSection: {
    flex: 1,
    marginTop: 12,
  },
  eventsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  eventsTitle: {
    fontSize: scaledFontSize(20),
    fontWeight: 'bold',
    color: '#222',
    flex: 1,
  },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  sortButtonText: {
    fontSize: scaledFontSize(14),
    color: '#7C3AED',
    fontWeight: '600',
    marginRight: 6,
  },
  sortDropdown: {
    backgroundColor: '#fff',
    borderRadius: 8,
    marginBottom: 8,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  sortOptionSelected: {
    backgroundColor: '#F3E8FF',
  },
  sortOptionText: {
    fontSize: scaledFontSize(15),
    color: '#666',
    flex: 1,
  },
  sortOptionTextSelected: {
    color: '#7C3AED',
    fontWeight: '600',
  },
  eventsScrollView: {
    flex: 1,
  },
  eventsScrollContent: {
    paddingBottom: Platform.OS === 'android' ? 220 : 180,
  },
  bottomSpacer: { height: Platform.OS === 'android' ? 160 : 120 },
  eventCard: {
    width: '100%',
    borderRadius: 16,
    marginBottom: 16,
    overflow: 'hidden',
    backgroundColor: '#fff',
    elevation: Platform.OS === 'android' ? 2 : 0,
    shadowColor: '#000',
    shadowOpacity: Platform.OS === 'ios' ? 0 : 0.08,
    shadowRadius: Platform.OS === 'ios' ? 0 : 6,
    shadowOffset: { width: 0, height: Platform.OS === 'ios' ? 0 : 2 },
    position: 'relative',
  },
  eventImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    resizeMode: 'cover',
  },
  eventOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 14,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  eventTitle: {
    fontSize: scaledFontSize(20),
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  eventDesc: {
    fontSize: scaledFontSize(14),
    color: '#fff',
  },
  eventsScrollView: {
    flex: 1,
  },
  eventsScrollContent: {
    paddingBottom: 16,
  },
  eventImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    resizeMode: 'cover',
  },
  eventOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 14,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  eventTitle: {
    fontSize: scaledFontSize(20),
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  eventDesc: {
    fontSize: scaledFontSize(14),
    color: '#fff',
  },
  bottomNav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    paddingVertical: 14,
    paddingBottom: Platform.OS === 'android' ? 60 : 28,
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 12,
    zIndex: 100,
  },
  navItem: {
    alignItems: 'center',
  },
  navText: {
    fontSize: 12,
    color: '#7C3AED',
    fontWeight: '600',
    marginTop: 4,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#7C3AED',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    marginTop: 12,
    fontSize: 16,
    color: '#999',
  },
  loadMoreContainer: {
    paddingVertical: 20,
    alignItems: 'center',
  },
});

export default memo(HomeScreen);

