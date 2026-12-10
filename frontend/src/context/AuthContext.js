import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { apiService } from '../config/api';

const AuthContext = createContext({});
const isSignedAccessToken = (value) => (
  typeof value === 'string' && value.split('.').length === 3
);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasSeenIntro, setHasSeenIntro] = useState(false);

  useEffect(() => {
    loadStoredSession();
  }, []);

  const loadStoredSession = async () => {
    let restoredUser = null;
    let restoredToken = null;

    try {
      const storedValues = await AsyncStorage.multiGet([
        '@fixbee_intro_seen',
        '@fixbee_user',
        '@fixbee_token',
      ]);
      const storedIntro = storedValues[0][1];
      if (storedIntro === 'true') {
        setHasSeenIntro(true);
      }

      const storedUser = storedValues[1][1];
      restoredToken = storedValues[2][1];

      if (storedUser && isSignedAccessToken(restoredToken)) {
        restoredUser = JSON.parse(storedUser);
        if (!restoredUser?.id || !restoredUser?.role) {
          throw new Error('Stored account is missing required profile data.');
        }
        setUser(restoredUser);
        setToken(restoredToken);
      } else if (storedUser || storedToken) {
        await AsyncStorage.multiRemove([
          '@fixbee_user',
          '@fixbee_token',
          '@fixbee_refresh_token',
        ]);
      }
    } catch (e) {
      console.error('Failed to restore session', e);
    } finally {
      setIsLoading(false);
    }

    if (!restoredUser || !restoredToken) return;

    try {
      const response = await apiService.get('/auth/me');
      const currentToken = await AsyncStorage.getItem('@fixbee_token');
      if (currentToken !== restoredToken) {
        if (!currentToken) {
          setUser(null);
          setToken(null);
          return;
        }

        const currentUserData = await AsyncStorage.getItem('@fixbee_user');
        if (!currentUserData) return;
        const currentStoredUser = JSON.parse(currentUserData);
        if (currentStoredUser?.id !== restoredUser.id) return;
        setToken(currentToken);
      }

      const verifiedUser = response?.data?.user;
      if (!verifiedUser?.id || !verifiedUser?.role) {
        throw new Error('The server did not return a valid user profile.');
      }

      const currentUser = { ...restoredUser, ...verifiedUser };
      await AsyncStorage.setItem('@fixbee_user', JSON.stringify(currentUser));
      setUser(currentUser);
    } catch (error) {
      let currentToken;
      try {
        currentToken = await AsyncStorage.getItem('@fixbee_token');
      } catch (storageError) {
        console.error('Could not confirm the stored session after verification failed.', storageError);
        return;
      }
      if (currentToken !== restoredToken) {
        if (!currentToken) {
          setUser(null);
          setToken(null);
        }
        return;
      }

      if (error.status === 401 || error.status === 403) {
        await AsyncStorage.multiRemove([
          '@fixbee_user',
          '@fixbee_token',
          '@fixbee_refresh_token',
        ]);
        setUser(null);
        setToken(null);
      } else {
        console.warn('Could not verify the stored session with the server.', error);
      }
    }
  };

  const completeIntro = async () => {
    setHasSeenIntro(true);
    await AsyncStorage.setItem('@fixbee_intro_seen', 'true');
  };

  const resetIntro = async () => {
    setHasSeenIntro(false);
    await AsyncStorage.removeItem('@fixbee_intro_seen');
  };

  const signInWithGoogle = async (idToken) => {
    try {
      if (!idToken) {
        throw new Error('Google did not return an ID token.');
      }

      const payload = await apiService.post('/auth/google', { idToken });
      const data = payload?.data;
      if (!data?.user || !data?.accessToken || !data?.refreshToken) {
        throw new Error('The server did not return a valid authenticated session.');
      }

      await AsyncStorage.multiSet([
        ['@fixbee_user', JSON.stringify(data.user)],
        ['@fixbee_token', data.accessToken],
        ['@fixbee_refresh_token', data.refreshToken],
      ]);

      setUser(data.user);
      setToken(data.accessToken);
      return { success: true, user: data.user };
    } catch (err) {
      return { success: false, error: err.message };
    }
  };

  const signOut = async () => {
    try {
      const accessToken = token || await AsyncStorage.getItem('@fixbee_token');

      if (accessToken) {
        try {
          const pushToken = await AsyncStorage.getItem('@fixbee_push_token');
          if (pushToken) {
            await apiService.delete('/notifications/push-token', { token: pushToken });
          }
        } catch (err) {
          console.warn('Could not unregister the push token during sign out.', err);
        }

        try {
          await apiService.post('/auth/logout', {});
        } catch (err) {
          console.warn('Could not revoke the server session during sign out.', err);
        }
      }
    } catch (err) {
      console.warn('Could not read the stored session during sign out.', err);
    } finally {
      if (Platform.OS !== 'web') {
        try {
          const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
          const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
          const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

          if (webClientId) {
            GoogleSignin.configure({
              webClientId,
              ...(Platform.OS === 'ios' && iosClientId ? { iosClientId } : {}),
            });
            await GoogleSignin.signOut();
          }
        } catch (err) {
          console.warn('Could not clear the native Google account session.', err);
        }
      }

      try {
        await AsyncStorage.multiRemove([
          '@fixbee_user',
          '@fixbee_token',
          '@fixbee_refresh_token',
          '@fixbee_push_token',
        ]);
      } catch (err) {
        console.error('Could not clear the stored session.', err);
      }
      setUser(null);
      setToken(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticated: !!user,
        hasSeenIntro,
        completeIntro,
        resetIntro,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
