import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { useAuth } from './AuthContext';
import { loadOfflineDrafts } from '../services/offlineDraftService';
import { apiService } from '../config/api';
import { useComplaints } from './ComplaintsContext';

const ConnectivityContext = createContext({});

const getStateKey = (userId) => `@fixbee_connectivity_state:${userId}`;
const getReachability = (networkState) => {
  if (networkState.isInternetReachable === true) return 'online';
  if (networkState.isInternetReachable === false || networkState.isConnected === false) {
    return 'offline';
  }
  return 'unknown';
};

const readRecoveryState = async (userId) => {
  const storedState = await AsyncStorage.getItem(getStateKey(userId));
  if (!storedState) return { lastReachability: 'unknown', pendingEventId: null };

  const state = JSON.parse(storedState);
  return {
    lastReachability: state.lastReachability || 'unknown',
    pendingEventId: state.pendingEventId || null,
  };
};

const writeRecoveryState = (userId, state) => (
  AsyncStorage.setItem(getStateKey(userId), JSON.stringify(state))
);

export const ConnectivityProvider = ({ children }) => {
  const { user } = useAuth();
  const { upsertNotification } = useComplaints();
  const userId = user?.id || user?._id || null;
  const [reachability, setReachability] = useState('unknown');
  const [error, setError] = useState('');
  const eventQueue = useRef(Promise.resolve());
  const lastReportedReachability = useRef('unknown');
  const activeUserId = useRef(userId ? String(userId) : null);
  activeUserId.current = userId ? String(userId) : null;

  const notifyConnectivityRestored = useCallback(async (studentId) => {
    if (!studentId || activeUserId.current !== studentId) return;

    const recoveryState = await readRecoveryState(studentId);
    if (activeUserId.current !== studentId) return;
    const drafts = await loadOfflineDrafts(String(studentId));
    if (activeUserId.current !== studentId) return;
    if (!drafts.length) {
      await writeRecoveryState(studentId, {
        lastReachability: 'online',
        pendingEventId: null,
      });
      return;
    }

    const eventId = recoveryState.pendingEventId || Crypto.randomUUID();
    await writeRecoveryState(studentId, {
      lastReachability: 'online',
      pendingEventId: eventId,
    });

    try {
      if (activeUserId.current !== studentId) return;
      const response = await apiService.post(
        '/notifications/connectivity-restored',
        {
          eventId,
          pendingDraftCount: drafts.length,
        },
        false,
        { timeoutMs: 15000 }
      );
      if (activeUserId.current !== studentId) return;
      if (response?.data) upsertNotification(response.data);
      await writeRecoveryState(studentId, {
        lastReachability: 'online',
        pendingEventId: null,
      });
      setError('');
    } catch (notificationError) {
      if (notificationError.code === 'REQUEST_TIMEOUT') {
        setError('Connectivity notification timed out. It will retry when connectivity changes.');
        console.warn(
          'Connectivity-restored notification timed out; the pending event will be retried.'
        );
        return;
      }

      setError(notificationError.message || 'Could not notify about restored connectivity.');
      console.error('Failed to send the connectivity-restored notification.', notificationError);
    }
  }, [upsertNotification]);

  const handleNetworkState = useCallback((networkState, studentId, isStudent) => {
    const nextReachability = getReachability(networkState);
    setReachability(nextReachability);

    const previousReachability = lastReportedReachability.current;
    lastReportedReachability.current = nextReachability;

    eventQueue.current = eventQueue.current
      .then(async () => {
        if (!studentId || !isStudent || activeUserId.current !== studentId) return;

        const recoveryState = await readRecoveryState(studentId);
        if (activeUserId.current !== studentId) return;
        if (nextReachability === 'offline') {
          await writeRecoveryState(studentId, {
            ...recoveryState,
            lastReachability: 'offline',
          });
          return;
        }

        if (nextReachability !== 'online') return;

        const restored =
          previousReachability === 'offline'
          || recoveryState.lastReachability === 'offline'
          || Boolean(recoveryState.pendingEventId);
        if (restored) {
          await notifyConnectivityRestored(studentId);
        } else {
          await writeRecoveryState(studentId, {
            ...recoveryState,
            lastReachability: 'online',
          });
        }
      })
      .catch((networkError) => {
        setError(networkError.message || 'Could not update connectivity recovery state.');
        console.error('Failed to process a connectivity change.', networkError);
      });
  }, [notifyConnectivityRestored]);

  useEffect(() => {
    setReachability('unknown');
    lastReportedReachability.current = 'unknown';
    setError('');

    const unsubscribe = NetInfo.addEventListener((networkState) => {
      handleNetworkState(networkState, userId ? String(userId) : null, user?.role === 'student');
    });
    return unsubscribe;
  }, [handleNetworkState, user?.role, userId]);

  const checkInternetReachability = useCallback(async () => {
    const networkState = await NetInfo.fetch();
    const currentReachability = getReachability(networkState);
    setReachability(currentReachability);
    return currentReachability === 'online';
  }, []);

  const value = useMemo(() => ({
    reachability,
    isOnline: reachability === 'online',
    isOffline: reachability === 'offline',
    error,
    clearConnectivityError: () => setError(''),
    checkInternetReachability,
  }), [reachability, error, checkInternetReachability]);

  return (
    <ConnectivityContext.Provider value={value}>
      {children}
    </ConnectivityContext.Provider>
  );
};

export const useConnectivity = () => useContext(ConnectivityContext);
