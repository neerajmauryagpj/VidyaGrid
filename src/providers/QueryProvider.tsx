import React, { useCallback, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WifiOff } from 'lucide-react-native';
import { Button } from '@/components/ui';
import { isNetworkError, NETWORK_ERROR_MESSAGE } from '@/utils/format';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [offlineVisible, setOfflineVisible] = useState(false);
  const offlineOpenRef = useRef(false);
  const cooldownUntilRef = useRef(0);

  const showOfflinePopup = useCallback(() => {
    if (offlineOpenRef.current || Date.now() < cooldownUntilRef.current) return;
    offlineOpenRef.current = true;
    setOfflineVisible(true);
  }, []);

  const dismissOfflinePopup = useCallback((cooldownMs = 1500) => {
    offlineOpenRef.current = false;
    cooldownUntilRef.current = Date.now() + cooldownMs;
    setOfflineVisible(false);
  }, []);

  const [client] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error, query) => {
            if (!isNetworkError(error)) return;
            showOfflinePopup();

            // Preserve existing cached/persistent data instead of flipping the screen to ErrorState.
            if (query.state.data !== undefined) {
              queueMicrotask(() => {
                query.setState({
                  error: null,
                  status: 'success',
                  fetchStatus: 'idle',
                  isInvalidated: false,
                });
              });
            }
          },
        }),
        mutationCache: new MutationCache({
          onError: (error) => {
            if (isNetworkError(error)) {
              showOfflinePopup();
            }
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 5 * 60_000,
            retry: (failureCount, error) => !isNetworkError(error) && failureCount < 1,
            refetchOnReconnect: false,
            refetchOnWindowFocus: false,
          },
          mutations: {
            retry: 0,
          },
        },
      })
  );

  const handleTryAgain = useCallback(() => {
    dismissOfflinePopup(400);
    void client.refetchQueries({ type: 'active' });
  }, [client, dismissOfflinePopup]);

  return (
    <QueryClientProvider client={client}>
      {children}

      <Modal
        visible={offlineVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => dismissOfflinePopup()}
      >
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => dismissOfflinePopup()} />
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <WifiOff size={26} color="#B45309" />
            </View>
            <Text style={styles.title}>No Internet Connection</Text>
            <Text style={styles.message}>{NETWORK_ERROR_MESSAGE}</Text>
            <View style={styles.actions}>
              <Button
                label="OK"
                variant="secondary"
                size="sm"
                className="flex-1"
                onPress={() => dismissOfflinePopup()}
              />
              <Button
                label="Try Again"
                variant="primary"
                size="sm"
                className="flex-1"
                onPress={handleTryAgain}
              />
            </View>
          </View>
        </View>
      </Modal>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  message: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    color: '#475569',
    textAlign: 'center',
  },
  actions: {
    marginTop: 20,
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
});
