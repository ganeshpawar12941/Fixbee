import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';

const MENUS = {
  student: [
    { key: 'my_profile', label: 'My Profile', icon: 'person-circle-outline' },
    { key: 'my_complaints', label: 'My Complaints', icon: 'document-text-outline' },
    { key: 'saved_drafts', label: 'Saved Drafts', icon: 'archive-outline' },
    { key: 'resolved', label: 'Resolved Complaints', icon: 'checkmark-done-outline' },
    { key: 'liked', label: 'Liked Complaints', icon: 'heart-outline' },
  ],
  warden: [
    { key: 'my_profile', label: 'My Profile', icon: 'person-circle-outline' },
    { key: 'assigned_complaints', label: 'Assigned Complaints', icon: 'list-outline' },
    { key: 'resolved', label: 'Resolved Complaints', icon: 'checkmark-done-outline' },
    { key: 'reports', label: 'Reports & Analytics', icon: 'analytics-outline' },
  ],
  infrastructure_dean: [
    { key: 'my_profile', label: 'My Profile', icon: 'person-circle-outline' },
    { key: 'assigned_complaints', label: 'Assigned Complaints', icon: 'list-outline' },
    { key: 'resolved', label: 'Resolved Complaints', icon: 'checkmark-done-outline' },
    { key: 'reports', label: 'Reports & Analytics', icon: 'analytics-outline' },
  ],
  dean: [
    { key: 'my_profile', label: 'My Profile', icon: 'person-circle-outline' },
    { key: 'assigned_complaints', label: 'Assigned Complaints', icon: 'list-outline' },
    { key: 'resolved', label: 'Resolved Complaints', icon: 'checkmark-done-outline' },
    { key: 'reports', label: 'Reports & Analytics', icon: 'analytics-outline' },
  ],
  admin: [
    { key: 'my_profile', label: 'My Profile', icon: 'person-circle-outline' },
    { key: 'all_complaints', label: 'All Complaints', icon: 'list-outline' },
    { key: 'resolved', label: 'Resolved Complaints', icon: 'checkmark-done-outline' },
    { key: 'user_management', label: 'User Management', icon: 'people-outline' },
    { key: 'campus_complaints', label: 'Campus Complaints', icon: 'business-outline' },
    { key: 'boys_hostel_complaints', label: 'Boys Hostel Complaints', icon: 'home-outline' },
    { key: 'girls_hostel_complaints', label: 'Girls Hostel Complaints', icon: 'home-outline' },
    { key: 'reports', label: 'Reports & Analytics', icon: 'analytics-outline' },
  ],
};

export default function RoleDrawer({ visible, role, selectedKey, onClose, onSelect }) {
  const insets = useSafeAreaInsets();
  const width = Math.min(320, Dimensions.get('window').width * 0.82);
  const [translateX] = useState(() => new Animated.Value(width));
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (visible) {
      translateX.setValue(width);
      setMounted(true);
      const timer = setTimeout(() => {
        Animated.timing(translateX, {
          toValue: 0,
          duration: 220,
          useNativeDriver: true,
        }).start();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [visible, width, translateX]);

  const closeDrawer = (callback) => {
    Animated.timing(translateX, {
      toValue: width,
      duration: 220,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setMounted(false);
        onClose();
        callback?.();
      }
    });
  };

  const items = MENUS[role] || [];

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={() => closeDrawer()}
    >
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => closeDrawer()} />
        <Animated.View style={[styles.drawer, { width, paddingTop: insets.top, transform: [{ translateX }] }]}>
          <View style={styles.header}>
            <Text style={styles.title}>Menu</Text>
            <TouchableOpacity onPress={() => closeDrawer()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close" size={24} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.menu}>
            {items.map((item) => {
              const active = selectedKey === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  style={[styles.item, active && styles.itemActive]}
                  onPress={() => closeDrawer(() => onSelect(item.key))}
                >
                  <Ionicons name={item.icon} size={20} color={active ? Colors.primary : Colors.textSecondary} />
                  <Text style={[styles.itemText, active && styles.itemTextActive]}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.55)' },
  backdrop: { flex: 1 },
  drawer: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: Colors.bgCard,
    borderLeftWidth: 1,
    borderLeftColor: Colors.borderSubtle,
  },
  header: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  title: { color: Colors.textPrimary, fontSize: 17, fontWeight: '900' },
  menu: { padding: 12, paddingBottom: 24 + 12 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  itemActive: { backgroundColor: 'rgba(255, 193, 7, 0.12)' },
  itemText: { color: Colors.textSecondary, fontSize: 14, fontWeight: '700' },
  itemTextActive: { color: Colors.primary },
});
