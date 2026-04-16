import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, setDoc, startAfter } from 'firebase/firestore';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUser } from './context/UserContext';
import { db } from './firebaseConfig';

const { width } = Dimensions.get('window');

// Simple responsive helpers (aligned to HomeScreen helpers)
const responsiveDimension = (min, max) => {
  const scale = width / 375;
  return Math.round(min + (max - min) * Math.min(scale, 1.5));
};

const scaledFontSize = (size) => {
  const scale = width / 375;
  return size * Math.min(scale, 1.3);
};

const LOCAL_PLACEHOLDER = require('../assets/blogs.png');
const BLOGS_PER_PAGE = 30;

const SORT_OPTIONS = [
  { key: 'newest', label: 'Latest Blogs' },
  { key: 'oldest', label: 'Oldest Blogs' },
  { key: 'bookmarked', label: 'Bookmarked' },
];

// Memoized User Avatar component - MUST be outside component to maintain stable reference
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

const BlogsScreen = ({ navigateToHome, navigateToConnect, navigateToProfile, navigateToBlogDetail, isVisible = true }) => {
  const { firstName, profileImageUrl, isAuthenticated, isSkipped, user } = useUser();
  const insets = useSafeAreaInsets();
  const [sortBy, setSortBy] = useState('newest');
  const [showSortOptions, setShowSortOptions] = useState(false);
  const [blogs, setBlogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState([]);
  const [lastDoc, setLastDoc] = useState(null);
  const [endReached, setEndReached] = useState(false);
  
  const flatListRef = useRef(null);
  const bookmarkUnsubscribeRef = useRef(null);

  // Parse date from format dd/MM/yy
  const parseDate = (d) => {
    if (!d) return new Date(0);
    try {
      const [dd, mm, yy] = d.split('/');
      const year = Number(yy) + 2000;
      return new Date(year, Number(mm) - 1, Number(dd));
    } catch {
      return new Date(0);
    }
  };

  // Load bookmarks with real-time updates using onSnapshot
  useEffect(() => {
    if (!isAuthenticated || !user?.uid) {
      setBookmarkedIds([]);
      if (bookmarkUnsubscribeRef.current) {
        bookmarkUnsubscribeRef.current();
        bookmarkUnsubscribeRef.current = null;
      }
      return;
    }

    try {
      const colRef = collection(db, 'users', user.uid, 'bookmarks');
      const unsubscribe = onSnapshot(colRef, (snap) => {
        const ids = snap.docs.map(d => d.id);
        setBookmarkedIds(ids);
      }, (error) => {
        console.error('Error loading bookmarks:', error);
        setBookmarkedIds([]);
      });

      bookmarkUnsubscribeRef.current = unsubscribe;

      return () => {
        if (unsubscribe) unsubscribe();
      };
    } catch (error) {
      console.error('Error setting up bookmark listener:', error);
      setBookmarkedIds([]);
    }
  }, [isAuthenticated, user?.uid]);

  // Create memoized set for efficient lookups
  const bookmarkedIdSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);

  // Toggle bookmark - uses blog.id (Firestore document ID)
  const toggleBookmark = useCallback(async (blog) => {
    if (!isAuthenticated || !user?.uid) return;

    const blogId = blog.id;
    const isBookmarked = bookmarkedIdSet.has(blogId);

    try {
      const bookmarkRef = doc(db, 'users', user.uid, 'bookmarks', String(blogId));
      
      if (isBookmarked) {
        await deleteDoc(bookmarkRef);
      } else {
        await setDoc(bookmarkRef, { 
          createdAt: new Date().toISOString(),
          title: blog.title,
        });
      }
      // State will update automatically via onSnapshot
    } catch (error) {
      console.error('Error toggling bookmark:', error);
    }
  }, [isAuthenticated, user?.uid, bookmarkedIdSet]);

  // Load first page of blogs
  const loadFirstPage = async () => {
    try {
      setLoading(true);
      setEndReached(false);
      
      const q = query(collection(db, 'blogs'), orderBy('__name__'), limit(BLOGS_PER_PAGE));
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
        return {
          id: docSnap.id,
          title: data.title || data.blog_content || 'Blog',
          blog_content: data.blog_content || '',
          imageUrl: data.img || null,
          dateDisplay: data.date_created || '',
          dateObj: data.date_created ? parseDate(data.date_created) : new Date(0),
        };
      });
      
      setBlogs(items);
      setLastDoc(snap.docs.length ? snap.docs[snap.docs.length - 1] : null);
      
      if (snap.size < BLOGS_PER_PAGE) {
        setEndReached(true);
      }
    } catch (e) {
      console.error('Error loading blogs:', e);
      setBlogs([]);
    } finally {
      setLoading(false);
    }
  };

  // Load more blogs (pagination)
  const loadMore = async () => {
    if (loadingMore || endReached) return;
    if (blogs.length < 10) {
      setEndReached(true);
      return;
    }
    if (!lastDoc) return;

    try {
      setLoadingMore(true);
      const q = query(collection(db, 'blogs'), orderBy('__name__'), startAfter(lastDoc), limit(BLOGS_PER_PAGE));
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
        return {
          id: docSnap.id,
          title: data.title || data.blog_content || 'Blog',
          blog_content: data.blog_content || '',
          imageUrl: data.img || null,
          dateDisplay: data.date_created || '',
          dateObj: data.date_created ? parseDate(data.date_created) : new Date(0),
        };
      });
      
      // Avoid duplicates
      setBlogs(prev => {
        const existing = new Set(prev.map(b => b.id));
        const merged = [...prev];
        for (const it of items) {
          if (!existing.has(it.id)) {
            merged.push(it);
          }
        }
        return merged;
      });
      
      setLastDoc(snap.docs.length ? snap.docs[snap.docs.length - 1] : null);
      if (snap.size < BLOGS_PER_PAGE) {
        setEndReached(true);
      }
    } catch (error) {
      console.error('Error loading more blogs:', error);
    } finally {
      setLoadingMore(false);
    }
  };

  // Initial load - only once when component mounts
  useEffect(() => {
    if (isVisible) {
      loadFirstPage();
    }
  }, [isVisible]); // Only depend on isVisible

  // Load missing bookmarked blogs when filter changes
  useEffect(() => {
    const loadMissingBookmarked = async () => {
      if (sortBy !== 'bookmarked' || !bookmarkedIds.length) return;
      
      const existing = new Set(blogs.map(b => b.id));
      const missingIds = bookmarkedIds.filter(id => !existing.has(id));
      if (!missingIds.length) return;
      
      try {
        const fetched = [];
        for (const id of missingIds) {
          try {
            const snap = await getDoc(doc(db, 'blogs', id));
            if (snap.exists()) {
              const data = snap.data();
              fetched.push({
                id: snap.id,
                title: data.title || data.blog_content || 'Blog',
                blog_content: data.blog_content || '',
                imageUrl: data.img || null,
                dateDisplay: data.date_created || '',
                dateObj: data.date_created ? parseDate(data.date_created) : new Date(0),
              });
            }
          } catch (_) {}
        }
        if (fetched.length) {
          setBlogs(prev => {
            const seen = new Set(prev.map(b => b.id));
            const merged = [...prev];
            for (const b of fetched) {
              if (!seen.has(b.id)) {
                merged.push(b);
              }
            }
            return merged;
          });
        }
      } catch (error) {
        console.error('Error loading bookmarked blogs:', error);
      }
    };
    
    loadMissingBookmarked();
  }, [sortBy, bookmarkedIds]); // Only when sort or bookmarks change

  // Sorted and filtered blogs
  const sortedBlogs = useMemo(() => {
    const byNewest = (a, b) => b.dateObj - a.dateObj;
    const byOldest = (a, b) => a.dateObj - b.dateObj;
    
    let source = [...blogs];
    
    if (sortBy === 'bookmarked') {
      source = source.filter(b => bookmarkedIdSet.has(b.id));
      return source.sort(byNewest);
    }
    
    if (sortBy === 'oldest') {
      return source.sort(byOldest);
    }
    
    return source.sort(byNewest);
  }, [blogs, sortBy, bookmarkedIdSet]);

  const blogImageSize = responsiveDimension(80, 120);
  const activeColor = '#7C3AED';
  const inactiveColor = '#666';

  // Determine greeting text and avatar
  const greetingName = isAuthenticated && firstName ? firstName : 'User';
  const showUserImage = isAuthenticated && profileImageUrl && profileImageUrl.trim() !== '';

  // Memoize image source to prevent unnecessary reloads
  const imageSource = useMemo(() => {
    if (showUserImage && profileImageUrl) {
      return { uri: profileImageUrl };
    }
    return null;
  }, [showUserImage, profileImageUrl]);

  // Check if blog is bookmarked
  const isBookmarked = useCallback((blogId) => {
    return bookmarkedIdSet.has(blogId);
  }, [bookmarkedIdSet]);

  // Render blog item
  const renderBlogItem = useCallback(({ item: blog }) => {
    const bookmarked = isBookmarked(blog.id);
    
    // Construct image source
    let imageSource = LOCAL_PLACEHOLDER;
    if (blog.imageUrl) {
      if (blog.imageUrl.startsWith('http://') || blog.imageUrl.startsWith('https://')) {
        imageSource = { uri: blog.imageUrl };
      } else {
        const encodedPath = encodeURIComponent(blog.imageUrl.startsWith('blogImages/') ? blog.imageUrl : `blogImages/${blog.imageUrl}`);
        const bucket = db.app.options.storageBucket;
        imageSource = { uri: `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media` };
      }
    }

    return (
      <TouchableOpacity 
        key={blog.id} 
        style={styles.blogCard} 
        activeOpacity={0.8} 
        onPress={() => navigateToBlogDetail && navigateToBlogDetail(blog)}
      >
        <View 
          style={styles.imageContainer}
          collapsable={false}
          removeClippedSubviews={false}
          renderToHardwareTextureAndroid={Platform.OS === 'android'}
        >
          <Image 
            source={imageSource} 
            style={[styles.blogImage, { width: blogImageSize, height: blogImageSize }]} 
            contentFit="cover"
            transition={0}
            cachePolicy="memory-disk"
            priority="normal"
          />
          {isAuthenticated && bookmarked && (
            <View style={styles.bookmarkIndicator}>
              <Ionicons name="bookmark" size={16} color="#7C3AED" />
            </View>
          )}
        </View>
        <View style={styles.blogContent}>
          <View style={styles.blogTitleRow}>
            <Text style={styles.blogTitle} numberOfLines={2}>{blog.title}</Text>
            {isAuthenticated && (
              <TouchableOpacity
                style={styles.bookmarkButton}
                onPress={(e) => {
                  e.stopPropagation();
                  toggleBookmark(blog);
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons 
                  name={bookmarked ? 'bookmark' : 'bookmark-outline'} 
                  size={20} 
                  color={bookmarked ? '#7C3AED' : '#999'} 
                />
              </TouchableOpacity>
            )}
          </View>
          <Text style={styles.blogDate}>{blog.dateDisplay}</Text>
        </View>
      </TouchableOpacity>
    );
  }, [isBookmarked, isAuthenticated, blogImageSize, toggleBookmark, navigateToBlogDetail]);

  // Render footer
  const renderFooter = useCallback(() => {
    if (!loadingMore || sortBy === 'bookmarked') return null;
    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator size="small" color="#7C3AED" />
      </View>
    );
  }, [loadingMore, sortBy]);

  // Render empty state
  const renderEmpty = useCallback(() => {
    if (loading) {
      return (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="large" color="#7C3AED" />
          <Text style={styles.emptyText}>Loading blogs...</Text>
        </View>
      );
    }

    if (sortBy === 'bookmarked' && !isAuthenticated) {
      return (
        <View style={styles.emptyContainer}>
          <Ionicons name="bookmark-outline" size={48} color="#999" />
          <Text style={styles.emptyText}>Please log in to view bookmarked blogs</Text>
        </View>
      );
    }

    if (sortBy === 'bookmarked' && sortedBlogs.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Ionicons name="bookmark-outline" size={48} color="#999" />
          <Text style={styles.emptyText}>No bookmarked blogs</Text>
        </View>
      );
    }

    return (
      <View style={styles.emptyContainer}>
        <Ionicons name="book-outline" size={48} color="#999" />
        <Text style={styles.emptyText}>No blogs found</Text>
      </View>
    );
  }, [loading, sortBy, isAuthenticated, sortedBlogs.length]);

  // Handle load more
  const handleLoadMore = useCallback(() => {
    if (!loadingMore && !endReached && !loading && sortBy !== 'bookmarked') {
      loadMore();
    }
  }, [loadingMore, endReached, loading, sortBy]);

  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#F8FAF9" />
      {/* Top Header Section */}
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
          <Text style={styles.readBlogsText}>Read Blogs by Er. Rishav Sethi</Text>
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

      {/* Title row with sort */}
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>Blogs</Text>
        <TouchableOpacity style={styles.sortButton} onPress={() => setShowSortOptions(!showSortOptions)}>
          <Text style={styles.sortButtonText}>{SORT_OPTIONS.find(o => o.key === sortBy).label}</Text>
          <Ionicons name={showSortOptions ? 'chevron-up' : 'chevron-down'} size={16} color="#7C3AED" />
        </TouchableOpacity>
      </View>

      {showSortOptions && (
        <View style={styles.sortDropdown}>
          {SORT_OPTIONS.map((option) => (
            <TouchableOpacity 
              key={option.key} 
              style={[
                styles.sortOption, 
                sortBy === option.key && styles.sortOptionSelected,
                option.key === 'bookmarked' && !isAuthenticated && styles.sortOptionDisabled
              ]} 
              onPress={() => { 
                if (option.key === 'bookmarked' && !isAuthenticated) {
                  return;
                }
                setSortBy(option.key); 
                setShowSortOptions(false); 
              }}
              disabled={option.key === 'bookmarked' && !isAuthenticated}
            >
              <Text style={[
                styles.sortOptionText, 
                sortBy === option.key && styles.sortOptionTextSelected,
                option.key === 'bookmarked' && !isAuthenticated && styles.sortOptionDisabled
              ]}>
                {option.label}
              </Text>
              {sortBy === option.key && <Ionicons name="checkmark" size={16} color="#7C3AED" />}
            </TouchableOpacity>
          ))}
        </View>
      )}

      <FlatList
        ref={flatListRef}
        data={sortedBlogs}
        renderItem={renderBlogItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: (Platform.OS === 'android' ? 140 : 120) + insets.bottom },
          sortedBlogs.length === 0 && styles.listContentEmpty
        ]}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.5}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={400}
        removeClippedSubviews={Platform.OS === 'android'}
        initialNumToRender={BLOGS_PER_PAGE}
        maxToRenderPerBatch={BLOGS_PER_PAGE}
        windowSize={5}
      />

      {/* Bottom nav */}
      <View style={[styles.bottomNav, { paddingBottom: insets.bottom + 20 }]}>
        <TouchableOpacity style={styles.navItem} onPress={navigateToHome}>
          <Ionicons name="home" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem}>
          <Ionicons name="book" size={24} color={activeColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: activeColor }]}>Blogs</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToConnect}>
          <Ionicons name="people-outline" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Connect</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={navigateToProfile}>
          <Ionicons name="person-outline" size={24} color={inactiveColor} style={{ minWidth: 24, minHeight: 24 }} />
          <Text style={[styles.navText, { color: inactiveColor }]}>Profile</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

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
  readBlogsText: {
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: scaledFontSize(20),
    fontWeight: 'bold',
    color: '#222',
  },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3E8FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5D4FF',
  },
  sortButtonText: {
    fontSize: scaledFontSize(14),
    color: '#7C3AED',
    fontWeight: '600',
    marginRight: 6,
  },
  sortDropdown: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5D4FF',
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
  sortOptionDisabled: {
    opacity: 0.5,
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
  listContent: {
    paddingBottom: Platform.OS === 'android' ? 140 : 120,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  imageContainer: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 12,
  },
  blogCard: {
    backgroundColor: '#F3E8FF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#7C3AED',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  blogImage: {
    borderRadius: 12,
    marginRight: 16,
    backgroundColor: '#fff',
    borderWidth: 0,
  },
  bookmarkIndicator: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 12,
    padding: 4,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  blogContent: {
    flex: 1,
  },
  blogTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  blogTitle: {
    fontSize: scaledFontSize(17),
    fontWeight: 'bold',
    color: '#7C3AED',
    flex: 1,
    marginRight: 8,
  },
  bookmarkButton: {
    padding: 4,
  },
  blogDate: {
    fontSize: scaledFontSize(15),
    color: '#7C3AED',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: scaledFontSize(16),
    color: '#999',
    marginTop: 16,
    textAlign: 'center',
  },
  footerLoader: {
    paddingVertical: 20,
    alignItems: 'center',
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
  navItem: { alignItems: 'center' },
  navText: { fontSize: 12, fontWeight: '600', marginTop: 4 },
});

export default memo(BlogsScreen);
