import React, { useEffect } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';
import { useComplaints } from '../context/ComplaintsContext';

const TITLES = {
  resolved: 'Resolved Complaints',
  reports: 'Reports & Analytics',
};

export default function AdminUtilityScreen({ mode, onClose, onSelectComplaint }) {
  const { complaints, adminAnalytics, refreshLocalData } = useComplaints();
  const analytics = adminAnalytics || {};
  useEffect(() => {
    if (mode === 'reports' && !adminAnalytics) {
      refreshLocalData().catch(() => {});
    }
  }, [mode, adminAnalytics]);
  const resolved = complaints.filter((item) => item.status === 'resolved');
  const stats = analytics.complaintStatistics || {};
  const total = Math.max(stats.totalComplaints || 0, 1);
  const breakdownRows = (rows = []) => rows.map((item) => ({
    label: item._id || item.category || item.name || item.locationType || 'Other',
    count: item.count || item.value || 0,
  }));
  const percent = (count) => `${Math.round((count / total) * 100)}%`;

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <TouchableOpacity onPress={onClose}><Ionicons name="arrow-back" size={24} color={Colors.textPrimary} /></TouchableOpacity>
        <Text style={styles.title}>{TITLES[mode] || mode}</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {mode === 'resolved' && (resolved.length ? resolved.map((item) => (
          <View key={item._id || item.id} style={styles.resolvedCard}>
            <View style={styles.resolvedCardTop}>
              <Text style={styles.categoryPill}>{String(item.category || 'General').toUpperCase()}</Text>
              <View style={styles.resolvedPill}><Text style={styles.resolvedPillText}>Resolved</Text></View>
            </View>
            <TouchableOpacity onPress={() => onSelectComplaint?.(item)} activeOpacity={0.85}>
              <Text style={styles.resolvedTitle}>{item.title}</Text>
              <Text numberOfLines={2} style={styles.resolvedDescription}>{item.description}</Text>
              <View style={styles.resolvedFooter}>
                <Text style={styles.reportedBy}>
                  Reported by: {item.student?.name || item.studentName || 'Unknown'}  •  ▲ {item.likesCount || 0} Upvotes
                </Text>
                <View style={styles.inspectButton}>
                  <Text style={styles.inspectText}>Inspect Details</Text>
                  <Ionicons name="chevron-forward" size={16} color={Colors.primary} />
                </View>
              </View>
            </TouchableOpacity>
          </View>
        )) : <Text style={styles.empty}>No resolved complaints are available.</Text>)}

        {mode === 'reports' && (
          <View>
            {!adminAnalytics ? (
              <Text style={styles.loading}>Loading backend analytics...</Text>
            ) : (
              <>
                <View style={styles.summaryGrid}>
                  <View style={[styles.summaryCard, styles.summaryCardPrimary]}>
                    <Ionicons name="receipt-outline" size={18} color={Colors.primary} />
                    <Text style={styles.summaryValue}>{stats.totalComplaints || 0}</Text>
                    <Text style={styles.summaryLabel}>Total Complaints</Text>
                  </View>
                  <View style={[styles.summaryCard, styles.summaryCardPrimary]}>
                    <Ionicons name="hourglass-outline" size={18} color={Colors.primary} />
                    <Text style={styles.summaryValue}>{stats.pending || 0}</Text>
                    <Text style={styles.summaryLabel}>Open Complaints</Text>
                  </View>
                  <View style={[styles.summaryCard, styles.summaryCardResolved]}>
                    <Ionicons name="checkmark-done-outline" size={18} color="#22C55E" />
                    <Text style={[styles.summaryValue, { color: '#22C55E' }]}>{stats.resolved || 0}</Text>
                    <Text style={styles.summaryLabel}>Resolved Complaints</Text>
                  </View>
                  <View style={[styles.summaryCard, styles.summaryCardOverdue]}>
                    <Ionicons name="alert-circle-outline" size={18} color="#EF4444" />
                    <Text style={[styles.summaryValue, { color: '#EF4444' }]}>{stats.overdue || 0}</Text>
                    <Text style={styles.summaryLabel}>Overdue (over 7 days)</Text>
                  </View>
                </View>

                <View style={styles.overviewCard}>
                  <View style={styles.overviewTitleRow}>
                    <Ionicons name="bar-chart" size={18} color={Colors.primary} />
                    <Text style={styles.overviewTitle}>Complaint Status Overview</Text>
                  </View>
                  {(() => {
                    const resolvedCount = stats.resolved || 0;
                    const overdueCount = stats.overdue || 0;
                    const rejectedCount = stats.rejected || 0;
                    const activeCount = (stats.underReview || 0) + (stats.inProgress || 0);
                    const rows = [
                      { label: 'Resolved Complaints', count: resolvedCount, color: '#22C55E' },
                      { label: 'Overdue (over 7 days)', count: overdueCount, color: '#EF4444' },
                      { label: 'Rejected Complaints (Invalid / Duplicate)', count: rejectedCount, color: '#71717A' },
                      { label: 'Under Review or In Progress', count: activeCount, color: Colors.primary },
                    ];
                    return (
                      <>
                        <View style={styles.statusStack}>
                          {rows.map((row) => (
                            <View key={row.label} style={[styles.statusSegment, { flex: Math.max(row.count, 0.05), backgroundColor: row.color }]} />
                          ))}
                        </View>
                        {rows.map((row) => (
                          <View key={`${row.label}-row`} style={styles.statusRow}>
                            <View style={styles.statusLabelRow}>
                              <View style={[styles.statusDot, { backgroundColor: row.color }]} />
                              <Text style={styles.statusLabel}>{row.label}</Text>
                            </View>
                            <Text style={[styles.statusCount, { color: row.color }]}>{row.count} ({stats.totalComplaints ? Math.round((row.count / stats.totalComplaints) * 100) : 0}%)</Text>
                            <View style={styles.statusTrack}>
                              <View style={[styles.statusFill, { width: `${stats.totalComplaints ? Math.round((row.count / stats.totalComplaints) * 100) : 0}%`, backgroundColor: row.color }]} />
                            </View>
                          </View>
                        ))}
                        <Text style={styles.averageResolution}>
                          Average resolution time: {analytics.resolutionPerformance?.averageResolutionHours != null
                            ? `${analytics.resolutionPerformance.averageResolutionHours} hours (${analytics.resolutionPerformance.averageResolutionDays} days)`
                            : 'No completed reports available'}
                        </Text>
                      </>
                    );
                  })()}
                </View>
              </>
            )}
            <View style={styles.analyticsHeader}>
              <Ionicons name="bar-chart" size={22} color={Colors.primary} />
              <Text style={styles.analyticsTitle}>Complaint Analytics</Text>
            </View>
            {[
              { title: 'Category', icon: 'grid-outline', rows: breakdownRows(analytics.categoryBreakdown) },
              { title: 'Location', icon: 'location-outline', rows: breakdownRows(analytics.locationBreakdown) },
              { title: 'Severity', icon: 'alert-circle-outline', rows: breakdownRows(analytics.severityBreakdown) },
            ].map((section) => (
              <View key={section.title} style={styles.analyticsSection}>
                <View style={styles.analyticsSectionTitleRow}>
                  <Ionicons name={section.icon} size={17} color={Colors.primary} />
                  <Text style={styles.analyticsSectionTitle}>{section.title}</Text>
                </View>
                {section.rows.length ? section.rows.map((row) => (
                  <View key={`${section.title}-${row.label}`} style={styles.analyticsRow}>
                    <Text style={styles.analyticsLabel}>{String(row.label).replace(/_/g, ' ')}</Text>
                    <Text style={styles.analyticsValue}>{row.count} ({percent(row.count)})</Text>
                  </View>
                )) : <Text style={styles.empty}>No data available.</Text>}
              </View>
            ))}
            <View style={styles.analyticsSection}>
              <View style={styles.analyticsSectionTitleRow}>
                <Ionicons name="calendar-outline" size={17} color={Colors.primary} />
                <Text style={styles.analyticsSectionTitle}>Six-month trend</Text>
              </View>
              {(analytics.monthlyTrends || []).slice(-6).map((month) => (
                <View key={month.month} style={styles.trendRow}>
                  <Text style={styles.trendMonth}>{month.month}</Text>
                  <View style={styles.trendBar}>
                    <View style={[styles.trendCreated, { flex: Math.max(month.complaintsCreated || 0, 0.05) }]} />
                    <View style={[styles.trendResolved, { flex: Math.max(month.complaintsResolved || 0, 0.05) }]} />
                  </View>
                  <Text style={styles.trendValue}>{month.complaintsCreated || 0}/{month.complaintsResolved || 0}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 480, backgroundColor: Colors.bgDark },
  top: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: Colors.borderSubtle },
  title: { color: Colors.textPrimary, fontSize: 17, fontWeight: '900' },
  content: { padding: 16, paddingBottom: 40 },
  card: { backgroundColor: Colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: Colors.borderSubtle, padding: 14, marginBottom: 10 },
  cardTitle: { color: Colors.textPrimary, fontWeight: '900', fontSize: 14 },
  muted: { color: Colors.textMuted, fontSize: 12, marginTop: 5 },
  resolvedCard: { backgroundColor: Colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: Colors.borderSubtle, padding: 14, marginBottom: 12 },
  resolvedCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  categoryPill: { color: Colors.primary, fontSize: 11, fontWeight: '900' },
  resolvedPill: { borderWidth: 1, borderColor: '#22C55E', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  resolvedPillText: { color: '#22C55E', fontSize: 11, fontWeight: '900' },
  resolvedTitle: { color: Colors.textPrimary, fontSize: 17, fontWeight: '900' },
  resolvedDescription: { color: Colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 6 },
  resolvedFooter: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, marginTop: 12 },
  reportedBy: { color: Colors.textMuted, fontSize: 11, flex: 1 },
  inspectButton: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  inspectText: { color: Colors.primary, fontSize: 12, fontWeight: '900' },
  empty: { color: Colors.textMuted, textAlign: 'center', marginTop: 30 },
  notice: { flexDirection: 'row', gap: 8, backgroundColor: Colors.bgCard, borderRadius: 12, padding: 12, marginBottom: 12 },
  noticeText: { color: Colors.textSecondary, flex: 1, fontSize: 12 },
  metricRow: { flexDirection: 'row', gap: 8 },
  metric: { flex: 1, backgroundColor: Colors.bgCard, borderRadius: 12, padding: 12, alignItems: 'center', borderWidth: 1, borderColor: Colors.borderSubtle },
  metricValue: { color: Colors.primary, fontSize: 18, fontWeight: '900' },
  metricLabel: { color: Colors.textMuted, fontSize: 10, marginTop: 3 },
  loading: { color: Colors.textMuted, textAlign: 'center', marginBottom: 12 },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  summaryCard: { width: '48%', minHeight: 96, borderRadius: 16, borderWidth: 1.5, backgroundColor: Colors.bgCard, padding: 12, position: 'relative' },
  summaryCardPrimary: { borderColor: Colors.primary },
  summaryCardResolved: { borderColor: '#22C55E' },
  summaryCardOverdue: { borderColor: '#EF4444' },
  summaryValue: { color: Colors.primary, fontSize: 24, fontWeight: '900', marginTop: 2 },
  summaryLabel: { color: Colors.textSecondary, fontSize: 12, fontWeight: '800', marginTop: 3 },
  overviewCard: { backgroundColor: Colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: Colors.borderSubtle, padding: 14, marginBottom: 18 },
  overviewTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  overviewTitle: { color: Colors.textPrimary, fontSize: 18, fontWeight: '900' },
  statusStack: { height: 18, borderRadius: 9, overflow: 'hidden', flexDirection: 'row', marginBottom: 16 },
  statusSegment: { height: '100%' },
  statusRow: { marginBottom: 14 },
  statusLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  statusLabel: { color: Colors.textSecondary, flex: 1, fontSize: 12, fontWeight: '800' },
  statusCount: { position: 'absolute', right: 0, top: 0, fontSize: 12, fontWeight: '900' },
  statusTrack: { height: 9, borderRadius: 5, backgroundColor: Colors.bgInput, overflow: 'hidden', marginTop: 7 },
  statusFill: { height: '100%', borderRadius: 5 },
  averageResolution: { color: Colors.textMuted, textAlign: 'center', fontSize: 12, marginTop: 4 },
  analyticsHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  analyticsTitle: { color: Colors.textPrimary, fontSize: 18, fontWeight: '900' },
  analyticsSection: { marginBottom: 18 },
  analyticsSectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  analyticsSectionTitle: { color: Colors.textPrimary, fontSize: 16, fontWeight: '900' },
  analyticsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5 },
  analyticsLabel: { color: Colors.textSecondary, fontSize: 14, textTransform: 'capitalize' },
  analyticsValue: { color: Colors.primary, fontSize: 13, fontWeight: '900' },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  trendMonth: { width: 58, color: Colors.textSecondary, fontSize: 12 },
  trendBar: { flex: 1, height: 10, borderRadius: 5, backgroundColor: Colors.bgCard, overflow: 'hidden', flexDirection: 'row' },
  trendCreated: { backgroundColor: Colors.primary },
  trendResolved: { backgroundColor: '#22C55E' },
  trendValue: { width: 38, color: Colors.primary, fontSize: 11, fontWeight: '900', textAlign: 'right' },
  imageStrikes: { color: Colors.textSecondary, fontSize: 13, marginTop: 4 },
  breakdown: { backgroundColor: Colors.bgCard, borderRadius: 12, padding: 12, marginTop: 10 },
  breakdownRow: { color: Colors.textSecondary, fontSize: 12, paddingVertical: 4 },
  reportImages: { marginTop: 12 },
  reportImagesTitle: { color: Colors.textPrimary, fontWeight: '900', marginBottom: 8 },
  reportImageRow: { gap: 8 },
  reportImage: { width: 150, height: 110, borderRadius: 10, backgroundColor: Colors.bgInput },
  settingRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.bgCard, borderRadius: 12, padding: 14, marginBottom: 12 },
  settingTitle: { color: Colors.textPrimary, fontWeight: '900' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Colors.bgCard, borderRadius: 12, padding: 14, marginBottom: 10 },
  actionText: { color: Colors.primary, fontWeight: '800' },
  signOut: { borderWidth: 1, borderColor: 'rgba(239,68,68,.3)' },
});
