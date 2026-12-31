import React from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';

const SPLASH_IMAGE = require('../assets/images/splash.jpg');
const PORTRAIT_PHONE_MAX_RATIO = 0.62;

export default function IndexScreen() {
  const { session, isLoading, isAccessLoading, homeRoute, roles } = useAuth();
  const { width, height } = useWindowDimensions();
  const isPortraitPhone = height > 0 && width / height <= PORTRAIT_PHONE_MAX_RATIO;

  if (isLoading || isAccessLoading) {
    return (
      <View style={styles.container}>
        <Image
          source={SPLASH_IMAGE}
          resizeMode={isPortraitPhone ? 'cover' : 'contain'}
          style={styles.image}
        />
      </View>
    );
  }

  if (!session) {
    return <Redirect href={'/(auth)/login' as never} />;
  }

  if (!roles.length) {
    return <Redirect href={'/(auth)/login?reason=no_role' as never} />;
  }

  return <Redirect href={homeRoute as never} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#F4F9FF',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
