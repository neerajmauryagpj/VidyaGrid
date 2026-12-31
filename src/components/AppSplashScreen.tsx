import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';

const SPLASH_IMAGE = require('../../assets/images/splash.jpg');
const MIN_DISPLAY_MS = 1000;
const PORTRAIT_PHONE_MAX_RATIO = 0.62;

interface AppSplashScreenProps {
  /** Set to true once auth/session bootstrap has completed. */
  isReady: boolean;
}

/**
 * Full-screen branded splash overlay using assets/images/splash.jpg.
 *
 * Mounts on top of <Stack> so navigation context (LinkingContext) is never unmounted.
 * Hides the native splash screen once the image renders, keeps the branded splash
 * visible for a brief minimum duration while auth resolves, then fades out smoothly.
 */
export function AppSplashScreen({ isReady }: AppSplashScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [imageReady, setImageReady] = useState(Platform.OS === 'web');
  const [isVisible, setIsVisible] = useState(true);
  const [minElapsed, setMinElapsed] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const nativeHiddenRef = useRef(false);
  const fadingOutRef = useRef(false);

  const isPortraitPhone = height > 0 && width / height <= PORTRAIT_PHONE_MAX_RATIO;
  const resizeMode = isPortraitPhone ? 'cover' : 'contain';

  // Brief minimum display time so the splash doesn't flicker on fast cached launches.
  useEffect(() => {
    const timer = setTimeout(() => setMinElapsed(true), MIN_DISPLAY_MS);
    return () => clearTimeout(timer);
  }, []);

  // Hide the native splash screen once our full-screen JS splash image is ready.
  useEffect(() => {
    if (!imageReady || nativeHiddenRef.current) return;
    nativeHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => {
      // Safe fallback on web or if already hidden.
    });
  }, [imageReady]);

  // Safety fallback: ensure native splash is never stuck if onLoad fails/delays.
  useEffect(() => {
    const fallback = setTimeout(() => {
      if (!nativeHiddenRef.current) {
        nativeHiddenRef.current = true;
        SplashScreen.hideAsync().catch(() => {});
      }
      setImageReady(true);
    }, 2000);
    return () => clearTimeout(fallback);
  }, []);

  // Fade out smoothly once auth bootstrap finishes and minimum display time has elapsed.
  useEffect(() => {
    if (!isReady || !minElapsed || fadingOutRef.current) return;
    fadingOutRef.current = true;

    Animated.timing(opacity, {
      toValue: 0,
      duration: 380,
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => {
      setIsVisible(false);
    });
  }, [isReady, minElapsed, opacity]);

  if (!isVisible) return null;

  return (
    <Animated.View
      pointerEvents={isReady && minElapsed ? 'none' : 'auto'}
      style={[styles.container, { opacity }]}
    >
      <View style={styles.imageWrapper}>
        <Image
          source={SPLASH_IMAGE}
          resizeMode={resizeMode}
          style={styles.image}
          onLoad={() => setImageReady(true)}
          onError={() => setImageReady(true)}
          accessibilityIgnoresInvertColors
        />
      </View>

      <View
        style={[
          styles.footer,
          { paddingBottom: Math.max(insets.bottom + 16, 24) },
        ]}
      >
        <View style={styles.loadingPill}>
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.footerText}>Loading your workspace...</Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: '#F4F9FF',
  },
  imageWrapper: {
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
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(4, 43, 112, 0.78)',
  },
  footerText: {
    color: 'rgba(255, 255, 255, 0.96)',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
