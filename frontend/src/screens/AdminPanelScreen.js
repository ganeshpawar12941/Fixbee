import React, { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, StatusPills } from '../theme/colors';
import { useComplaints } from '../context/ComplaintsContext';
import ComplaintsLoadingState from '../components/ComplaintsLoadingState';

const SCOPES = [
  { key: 'campus', label: 'Dean Infra Buildings', icon: 'business-outline' },
  { key: 'boys_hostel', label: 'Boys Hostel', icon: 'home-outline' },
  { key: 'girls_hostel', label: 'Girls Hostel', icon: 'home-outline' },
];
const TABS = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'resolved', label: 'Resolved' },
];

export default function AdminPanelScreen({ onSelectComplaint, managementScope = null, title = null, onNavigateScope, onBackToScopes }) {
  const { complaints, refreshLocalData, isLoadingComplaints } = useComplaints();
  const [scope, setScope] = useState(managementScope || 'campus');
  const [status, setStatus] = useState('submitted');
  const [refreshing, setRefreshing] = useState(false);

  const activeScope = managementScope || scope;
  const visible = useMemo(
    () => complaints.filter((item) =>
      (Array.isArray(activeScope) ? activeScope.includes(item.locationType) : item.locationType === activeScope)
      && item.status === status
    ),
    [complaints, activeScope, status]
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshLocalData();
    setRefreshing(false);
  };

  if (!managementScope) {
    return (
      <View style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.title}>Campus Administration</Text>
          <Text style={styles.subtitle}>Choose a complaint scope</Text>
        </View>
        <View style={styles.landingScopes}>
          {SCOPES.map((item) => (
            <TouchableOpacity
              key={item.key}
              style={styles.landingScopeButton}
              onPress={() => onNavigateScope?.(item.key)}
              activeOpacity={0.85}
            >
              <View style={styles.landingScopeIcon}>
                <Ionicons name={item.icon} size={22} color={Colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.landingScopeTitle}>{item.label}</Text>
                <Text style={styles.landingScopeSubtitle}>View assigned complaints</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        {onBackToScopes && (
          <TouchableOpacity style={styles.backButton} onPress={onBackToScopes}>
            <Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />
            <Text style={styles.backText}>All scopes</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.title}>{title || 'Campus Administration'}</Text>
        <Text style={styles.subtitle}>Complaint scope and workflow</Text>
      </View>
      <View style={styles.scopeSummary}>
        <Ionicons name="business-outline" size={18} color={Colors.primary} />
        <Text style={styles.scopeSummaryText}>
          {SCOPES.find((item) => item.key === managementScope)?.label || managementScope}
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabs}
      >
        {TABS.map((item) => (
          <TouchableOpacity
            key={item.key}
            style={[styles.tab, status === item.key && styles.tabActive]}
            onPress={() => setStatus(item.key)}
          >
            <Text style={[styles.tabText, status === item.key && styles.tabTextActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <ScrollView
        contentContainerStyle={styles.list}
        style={styles.complaintScroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {visible.length === 0 ? (
          isLoadingComplaints ? (
            <ComplaintsLoadingState />
          ) : (
            <View style={styles.empty}>
              <Ionicons name="clipboard-outline" size={30} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No complaints in this scope and status.</Text>
            </View>
          )
        ) : visible.map((complaint) => {
          const statusInfo = StatusPills[complaint.status] || StatusPills.submitted;
          return (
            <TouchableOpacity key={complaint._id || complaint.id} style={styles.card} onPress={() => onSelectComplaint?.(complaint)}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>{complaint.title}</Text>
                <View style={[styles.statusPill, { backgroundColor: statusInfo.bg }]}>
                  <Text style={[styles.statusText, { color: statusInfo.color }]}>{statusInfo.label}</Text>
                </View>
              </View>
              <Text numberOfLines={2} style={styles.description}>{complaint.description}</Text>
              {complaint.imageUrl ? (
                <Image source={{ uri: complaint.imageUrl }} style={styles.cardImage} resizeMode="cover" />
              ) : null}
              <Text style={styles.meta}>{complaint.category || 'General'} • {complaint.locationType}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bgDark },
  header: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  title: { color: Colors.textPrimary, fontSize: 20, fontWeight: '900' },
  subtitle: { color: Colors.textMuted, fontSize: 12, marginTop: 3 },
  landingScopes: { paddingHorizontal: 16, gap: 10 },
  landingScopeButton: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.borderSubtle, borderRadius: 14, padding: 14 },
  landingScopeIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,193,7,0.12)', alignItems: 'center', justifyContent: 'center' },
  landingScopeTitle: { color: Colors.textPrimary, fontSize: 15, fontWeight: '900' },
  landingScopeSubtitle: { color: Colors.textMuted, fontSize: 11, marginTop: 3 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  backText: { color: Colors.textPrimary, fontWeight: '800' },
  scopeSummary: { marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.borderSubtle },
  scopeSummaryText: { color: Colors.textPrimary, fontWeight: '800' },
  tabsScroll: { flexGrow: 0, height: 58 },
  tabs: { height: 58, alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  tab: { height: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: Colors.borderSubtle, paddingHorizontal: 13 },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { color: Colors.textSecondary, fontSize: 12, fontWeight: '800' },
  tabTextActive: { color: '#0A0A0C' },
  complaintScroll: { flex: 1 },
  list: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 110 },
  card: { backgroundColor: Colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: Colors.borderSubtle, padding: 13, marginBottom: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { color: Colors.textPrimary, fontSize: 14, fontWeight: '900', flex: 1 },
  statusPill: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 },
  statusText: { fontSize: 10, fontWeight: '800' },
  description: { color: Colors.textSecondary, fontSize: 12, marginTop: 7 },
  cardImage: { width: '100%', height: 150, borderRadius: 10, marginTop: 10, backgroundColor: Colors.bgInput },
  meta: { color: Colors.textMuted, fontSize: 10, marginTop: 8 },
  empty: { alignItems: 'center', paddingVertical: 50 },
  emptyText: { color: Colors.textMuted, marginTop: 8 },
});
