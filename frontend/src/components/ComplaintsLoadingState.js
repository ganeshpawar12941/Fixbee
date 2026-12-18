import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../theme/colors';

export default function ComplaintsLoadingState() {
  return (
    <View style={styles.container} accessibilityRole="progressbar">
      <ActivityIndicator size="small" color={Colors.primary} />
      <Text style={styles.message}>Loading complaints...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: 12,
    padding: 16,
  },
  message: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
});
