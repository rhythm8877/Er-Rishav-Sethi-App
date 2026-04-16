import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

export default function AuthScreenLayout({ children }) {
  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      
      {/* Fixed Header Section */}
      <View style={styles.header}>
        <View style={styles.imageContainer}>
          <Image
            source={require('../assets/rishavsethi.jpeg')}
            style={styles.profileImage}
            resizeMode="cover"
          />
        </View>
        <Text style={styles.name}>Er. Rishav Sethi</Text>
      </View>

      {/* Content Area - White section with curved top */}
      <View style={styles.contentWrapper}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3E8FF',
  },
  header: {
    backgroundColor: '#7C3AED',
    paddingTop: 80,
    paddingBottom: 60,
    paddingLeft: 32, // nudge content to the right for visual centering
    paddingRight: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  imageContainer: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#fff',
    padding: 2,
    overflow: 'hidden',
    position: 'relative',
    marginRight: 16,
  },
  profileImage: {
    width: '100%',
    height: '150%',
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
  },
  name: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#fff',
    marginLeft: 0,
  },
  contentWrapper: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    marginTop: -20,
    overflow: 'hidden',
  },
});

