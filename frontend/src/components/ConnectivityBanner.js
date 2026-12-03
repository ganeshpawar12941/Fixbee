import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import { useConnectivity } from '../context/ConnectivityContext';

export default function ConnectivityBanner() {
  const { isOffline } = useConnectivity();
  if (!isOffline) return null;

  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={16} color="#0A0A0C" />
      <Text style={styles.text}>
        Offline — complaint drafts are saved on this device.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: Colors.primary,
  },
  text: {
    color: '#0A0A0C',
    fontSize: 12,
    fontWeight: '700',
  },
});
