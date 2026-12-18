import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Modal,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, StatusPills } from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { useComplaints } from '../context/ComplaintsContext';
import { useFixbeeAlert } from '../context/FixbeeAlertContext';
import ResolveModal from '../components/ResolveModal';
import ComplaintsLoadingState from '../components/ComplaintsLoadingState';

export default function ManagementPanelScreen({ onSelectComplaint, initialStatus = 'submitted', viewMode = 'assigned' }) {
  const showAlert = useFixbeeAlert();
  const { user } = useAuth();
  const {
    complaints,
    getManagementDashboardData,
    updateComplaintStatus,
    resolveComplaint,
    refreshLocalData,
    decrementRejectedComplaintStrike,
    isLoadingComplaints,
  } = useComplaints();

  const [refreshing, setRefreshing] = useState(false);
  const [activeStatusFilter, setActiveStatusFilter] = useState(initialStatus); // 'all' | 'submitted' | 'under_review' | 'in_progress' | 'resolved'
  const [selectedActionTarget, setSelectedActionTarget] = useState(null);
  const [actionType, setActionType] = useState('status'); // 'status' | 'resolve'

  useEffect(() => {
    setActiveStatusFilter(initialStatus);
  }, [initialStatus, viewMode]);

  const isWarden = user?.role === 'warden';
  const isDean = user?.role === 'infrastructure_dean' || user?.role === 'dean';
  const wardenHostelLabel = user?.wardenType === 'boys_hostel'
    ? "Boys' Hostel"
    : user?.wardenType === 'girls_hostel'
    ? "Girls' Hostel"
    : 'Hostel';

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshLocalData();
    } catch (error) {
      showAlert('Unable to refresh', error.message || 'Please try again.');
    } finally {
      setRefreshing(false);
    }
  };

  const dashboard = getManagementDashboardData();
  const dashboardStats = dashboard?.statistics;
  if (!dashboardStats) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>Loading management dashboard...</Text>
      </View>
    );
  }
  const filteredTickets = complaints.filter((c) => {
    return activeStatusFilter === 'all' || c.status === activeStatusFilter;
  });

  const totalAssigned = dashboardStats.totalComplaints;
  const newSubmitted = dashboardStats.submitted;
  const underReview = dashboardStats.underReview;
  const inProgress = dashboardStats.inProgress;
  const resolved = dashboardStats.resolved;
  const rejected = dashboardStats.rejected;

  const allowedNextStatuses = {
    submitted: ['under_review', 'rejected'],
    under_review: ['in_progress', 'rejected'],
    in_progress: [],
    resolved: [],
    rejected: [],
  };

  const handleUpdateStatus = async (newStatus) => {
    if (!selectedActionTarget) return;
    try {
      await updateComplaintStatus(
        selectedActionTarget._id || selectedActionTarget.id,
        newStatus
      );
      setSelectedActionTarget(null);
    } catch (error) {
      showAlert('Status Update Failed', error.message || 'Unable to update complaint status.');
    }
  };

  const handleDecrementStrike = async (complaint) => {
    try {
      await decrementRejectedComplaintStrike(complaint._id || complaint.id);
      showAlert('Strike decremented', 'One reporter image strike was decremented and the reporter was notified.');
    } catch (error) {
      showAlert('Unable to decrement strike', error.message || 'Please try again.');
    }
  };

  if (viewMode === 'reports') {
    const breakdownRows = (rows) => (rows || []).map((row) => ({ label: row._id || 'Unknown', count: row.count || 0 }));
    const totalFor = (rows) => breakdownRows(rows).reduce((sum, row) => sum + row.count, 0);
    const percent = (count, rows) => {
      const total = totalFor(rows);
      return total ? `${Math.round((count / total) * 100)}%` : '0%';
    };
    const analyticsSections = [
      { title: 'Category', icon: 'grid-outline', rows: breakdownRows(dashboard.categoryBreakdown) },
      { title: 'Location', icon: 'location-outline', rows: breakdownRows(dashboard.locationBreakdown) },
      { title: 'Severity', icon: 'alert-circle-outline', rows: breakdownRows(dashboard.severityBreakdown) },
    ];
    return (
      <View style={styles.outerContainer}>
        <ScrollView style={styles.screenContainer} contentContainerStyle={styles.scrollContent}>
          <View style={styles.deskBanner}>
            <View style={styles.badgeRow}>
              <View style={[styles.iconCircle, { backgroundColor: Colors.primary }]}>
                <Ionicons name={isDean ? 'business' : 'bed'} size={18} color="#0A0A0C" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deskTitle}>{isDean ? 'Dean of Infrastructure Desk' : `${wardenHostelLabel} Warden Desk`}</Text>
                <Text style={styles.deskOfficer}>{user?.name} • Reports & Analytics</Text>
              </View>
            </View>
            <View style={styles.kpiRow}>
              <View style={styles.kpiBox}><Text style={styles.kpiNum}>{totalAssigned}</Text><Text style={styles.kpiLbl}>In Scope</Text></View>
              <View style={styles.kpiDivider} />
              <View style={styles.kpiBox}><Text style={[styles.kpiNum, { color: Colors.primary }]}>{dashboardStats.pending || 0}</Text><Text style={styles.kpiLbl}>Active</Text></View>
              <View style={styles.kpiDivider} />
              <View style={styles.kpiBox}><Text style={[styles.kpiNum, { color: '#22C55E' }]}>{resolved}</Text><Text style={styles.kpiLbl}>Resolved</Text></View>
              <View style={styles.kpiDivider} />
              <View style={styles.kpiBox}><Text style={[styles.kpiNum, { color: Colors.accentDanger }]}>{dashboard.overdue || 0}</Text><Text style={styles.kpiLbl}>Overdue</Text></View>
            </View>
          </View>

          <View style={styles.statusOverview}>
            {[
              ['Submitted', dashboardStats.submitted, 'document-text-outline'],
              ['Under Review', dashboardStats.underReview, 'eye-outline'],
              ['In Progress', dashboardStats.inProgress, 'construct-outline'],
              ['Resolved', dashboardStats.resolved, 'checkmark-done-outline'],
            ].map(([label, count, icon]) => (
              <View key={label} style={styles.statusCard}>
                <Ionicons name={icon} size={16} color={Colors.primary} />
                <Text style={styles.statusCount}>{count || 0}</Text>
                <Text style={styles.statusLabel}>{label}</Text>
              </View>
            ))}
          </View>

          <View style={styles.analyticsHeader}><Ionicons name="analytics-outline" size={20} color={Colors.primary} /><Text style={styles.analyticsTitle}>Complaint Analytics</Text></View>
          {analyticsSections.map((section) => (
            <View key={section.title} style={styles.analyticsSection}>
              <View style={styles.analyticsSectionTitleRow}><Ionicons name={section.icon} size={16} color={Colors.primary} /><Text style={styles.analyticsSectionTitle}>{section.title}</Text></View>
              {section.rows.length ? section.rows.map((row) => (
                <View key={`${section.title}-${row.label}`} style={styles.analyticsRow}>
                  <Text style={styles.analyticsLabel}>{String(row.label).replace(/_/g, ' ')}</Text>
                  <Text style={styles.analyticsValue}>{row.count} ({percent(row.count, section.rows)})</Text>
                </View>
              )) : <Text style={styles.analyticsEmpty}>No data for this scope</Text>}
            </View>
          ))}
          <View style={styles.analyticsSection}>
            <View style={styles.analyticsSectionTitleRow}><Ionicons name="calendar-outline" size={16} color={Colors.primary} /><Text style={styles.analyticsSectionTitle}>Six-month trend</Text></View>
            {(dashboard.monthlyTrends || []).map((month) => (
              <View key={month.month} style={styles.analyticsRow}><Text style={styles.analyticsLabel}>{month.month}</Text><Text style={styles.analyticsValue}>{month.complaintsCreated} created • {month.complaintsResolved} resolved</Text></View>
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.outerContainer}>
      <ScrollView
        style={styles.screenContainer}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
            colors={[Colors.primary]}
          />
        }
      >
        {/* Role-Specific Desk Banner */}
        <View style={styles.deskBanner}>
          <View style={styles.badgeRow}>
            <View style={[styles.iconCircle, { backgroundColor: Colors.primary }]}>
              <Ionicons
                name={isDean ? 'business' : 'bed'}
                size={18}
                color="#0A0A0C"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.deskTitle}>
                {isDean
                  ? 'Dean of Infrastructure Desk'
                  : isWarden
                  ? `${wardenHostelLabel} Warden Desk`
                  : 'Management Command Desk'}
              </Text>
              <Text style={styles.deskOfficer}>
                {user?.name} • {user?.department || (isDean ? 'Campus Works' : 'Hostel Administration')}
              </Text>
            </View>
          </View>

          {/* Jurisdiction Pill */}
          <View style={styles.jurisdictionPill}>
            <Ionicons
              name={isDean ? 'information-circle' : 'home'}
              size={13}
              color={Colors.primary}
            />
            <Text style={[styles.jurisdictionText, { color: Colors.primary }]}>
              {isDean
                ? 'Assigned campus and academic infrastructure complaints'
                : isWarden
                ? `${wardenHostelLabel} complaints assigned to your account`
                : 'Assigned facilities'}
            </Text>
          </View>

          {/* KPI Summary Tiles */}
          <View style={styles.kpiRow}>
            <View style={styles.kpiBox}>
              <Text style={styles.kpiNum}>{totalAssigned}</Text>
              <Text style={styles.kpiLbl}>Total In Scope</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiNum, { color: Colors.primary }]}>{newSubmitted}</Text>
              <Text style={styles.kpiLbl}>New</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiNum, { color: Colors.primary }]}>{inProgress}</Text>
              <Text style={styles.kpiLbl}>Active</Text>
            </View>
            <View style={styles.kpiDivider} />
            <View style={styles.kpiBox}>
              <Text style={[styles.kpiNum, { color: '#22C55E' }]}>{resolved}</Text>
              <Text style={styles.kpiLbl}>Resolved</Text>
            </View>
          </View>
        </View>

        {activeStatusFilter === 'resolved' ? (
          <View style={styles.resolvedSectionHeader}>
            <Ionicons name="checkmark-done-outline" size={18} color="#22C55E" />
            <Text style={styles.resolvedSectionTitle}>Resolved Complaints</Text>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsScroll}
          >
            {[
              { id: 'submitted', label: `Submitted (${newSubmitted})` },
              { id: 'under_review', label: `Under Review (${underReview})` },
              { id: 'in_progress', label: `In Progress (${inProgress})` },
            ].map((tab) => {
              const isSelected = activeStatusFilter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[styles.filterTab, isSelected && styles.filterTabActive]}
                  onPress={() => setActiveStatusFilter(tab.id)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.filterTabText, isSelected && styles.filterTabTextActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Complaints List */}
        <View style={styles.ticketList}>
          {filteredTickets.length > 0 ? (
            filteredTickets.map((item) => {
              const statusInfo = StatusPills[item.status] || StatusPills.submitted;
              const locationDisplay =
                item.locationType === 'boys_hostel'
                  ? "Boys' Hostel"
                  : item.locationType === 'girls_hostel'
                  ? "Girls' Hostel"
                  : 'Campus & Academic';

              return (
                <View key={item._id || item.id} style={styles.ticketCard}>
                  {/* Card Header */}
                  <View style={styles.ticketTopRow}>
                    <View style={[styles.statusTag, { backgroundColor: statusInfo.bg, borderColor: `${statusInfo.color}40` }]}>
                      <Ionicons name={statusInfo.icon} size={11} color={statusInfo.color} style={{ marginRight: 4 }} />
                      <Text style={[styles.statusTagText, { color: statusInfo.color }]}>
                        {statusInfo.label}
                      </Text>
                    </View>

                    <View style={styles.zoneTag}>
                      <Ionicons name="location" size={10} color={Colors.primary} style={{ marginRight: 3 }} />
                      <Text style={styles.zoneTagText}>{locationDisplay}</Text>
                    </View>
                  </View>

                  {/* Title & Desc */}
                  <TouchableOpacity activeOpacity={0.85} onPress={() => onSelectComplaint(item)}>
                    <Text style={styles.ticketTitle}>{item.title}</Text>
                    <Text style={styles.ticketDescription} numberOfLines={2}>
                      {item.description}
                    </Text>
                  </TouchableOpacity>

                  {/* Student author & upvotes */}
                  <View style={styles.studentInfoRow}>
                    <Ionicons name="person-circle-outline" size={13} color={Colors.textMuted} />
                    <Text style={styles.studentNameText} numberOfLines={1}>
                      Reported by: {item.student?.name || 'Student'}
                    </Text>
                    <Text style={styles.ticketUpvotes}>▲ {item.likesCount || 0} Upvotes</Text>
                  </View>

                  <TouchableOpacity
                    style={styles.additionalInfoAction}
                    onPress={() => onSelectComplaint(item)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="information-circle-outline" size={14} color={Colors.primary} />
                    <Text style={styles.additionalInfoActionText}>
                      {item.additionalInfo?.length
                        ? `Additional Information (${item.additionalInfo.length})`
                        : 'Add Additional Information'}
                    </Text>
                    <Ionicons name="chevron-forward" size={13} color={Colors.primary} />
                  </TouchableOpacity>

                  {/* Management Action Bar */}
                  <View style={styles.ticketActionRow}>
                    {item.status === 'rejected' && !item.strikeDecrementedAt && (
                      <TouchableOpacity
                        style={styles.actionBtnSecondary}
                        onPress={() => handleDecrementStrike(item)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="remove-circle-outline" size={13} color={Colors.accentDanger} />
                        <Text style={[styles.actionBtnSecondaryText, { color: Colors.accentDanger }]}>Decrement Strike</Text>
                      </TouchableOpacity>
                    )}
                    {(allowedNextStatuses[item.status] || []).length > 0 && (
                      <TouchableOpacity
                        style={styles.actionBtnSecondary}
                        onPress={() => {
                          setSelectedActionTarget(item);
                          setActionType('status');
                        }}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="git-branch-outline" size={13} color={Colors.primary} />
                        <Text style={styles.actionBtnSecondaryText}>Update Status</Text>
                      </TouchableOpacity>
                    )}

                    {item.status === 'in_progress' && (
                      <TouchableOpacity
                        style={styles.actionBtnResolve}
                        onPress={() => {
                          setSelectedActionTarget(item);
                          setActionType('resolve');
                        }}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="checkmark-done" size={13} color="#0A0A0C" />
                        <Text style={styles.actionBtnResolveText}>Resolve with Proof</Text>
                      </TouchableOpacity>
                    )}

                  </View>
                </View>
              );
            })
          ) : isLoadingComplaints ? (
            <ComplaintsLoadingState />
          ) : (
            <View style={styles.emptyContainer}>
              <Ionicons
                name={isDean ? 'business-outline' : 'bed-outline'}
                size={40}
                color={Colors.textMuted}
              />
              <Text style={styles.emptyTitle}>
                {isDean
                  ? 'No Academic Campus Issues Found'
                  : 'No Hostel Issues Found'}
              </Text>
              <Text style={styles.emptySub}>
                {isDean
                  ? 'All campus academic buildings, labs, and pathways are currently in good order.'
                  : 'All hostel dormitories and facilities are running with no active complaints.'}
              </Text>
            </View>
          )}
        </View>

        {/* Resolve Modal (Mandatory Photo Verification) */}
        {selectedActionTarget && actionType === 'resolve' && (
          <ResolveModal
            visible={true}
            complaint={selectedActionTarget}
            onClose={() => setSelectedActionTarget(null)}
            onConfirmResolve={resolveComplaint}
          />
        )}

        {/* Status Update Modal */}
        {selectedActionTarget && actionType === 'status' && (
          <Modal
            visible={true}
            transparent
            animationType="fade"
            onRequestClose={() => setSelectedActionTarget(null)}
          >
            <View style={styles.modalBackdrop}>
              <View style={styles.modalContentCard}>
                <View style={styles.modalHeaderRow}>
                  <Text style={styles.modalActionTitle}>Advance Workflow Status</Text>
                  <TouchableOpacity onPress={() => setSelectedActionTarget(null)}>
                    <Ionicons name="close" size={20} color={Colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.modalTargetTitle} numberOfLines={2}>
                  {selectedActionTarget.title}
                </Text>

                <View style={styles.modalStatusButtonsRow}>
                  {(allowedNextStatuses[selectedActionTarget.status] || []).map((status) => {
                    const statusInfo = StatusPills[status];
                    return (
                      <TouchableOpacity
                        key={status}
                        style={[styles.mStatusBtn, { borderColor: statusInfo.color }]}
                        onPress={() => handleUpdateStatus(status)}
                      >
                        <Text style={[styles.mStatusBtnText, { color: statusInfo.color }]}>
                          {statusInfo.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>
          </Modal>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    flex: 1,
    backgroundColor: Colors.bgDark,
    alignItems: 'center',
    width: '100%',
  },
  screenContainer: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 80,
  },
  deskBanner: {
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 14,
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deskTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: Colors.textPrimary,
  },
  deskOfficer: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 1,
  },
  jurisdictionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#161622',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 6,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#242436',
  },
  jurisdictionText: {
    fontSize: 10,
    fontWeight: '700',
    flex: 1,
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#16161E',
    borderRadius: 10,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#242432',
  },
  kpiBox: {
    alignItems: 'center',
  },
  kpiNum: {
    fontSize: 15,
    fontWeight: '900',
    color: Colors.textPrimary,
  },
  kpiLbl: {
    fontSize: 9,
    fontWeight: '600',
    color: Colors.textMuted,
    marginTop: 2,
  },
  kpiDivider: {
    width: 1,
    height: 22,
    backgroundColor: '#2A2A38',
  },
  resolvedSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
  },
  resolvedSectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '900',
  },
  tabsScroll: {
    gap: 6,
    marginBottom: 12,
  },
  filterTab: {
    backgroundColor: '#16161E',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#262634',
  },
  filterTabActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterTabText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  filterTabTextActive: {
    color: '#0A0A0C',
    fontWeight: '800',
  },
  ticketList: {
    gap: 10,
  },
  statusOverview: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  statusCard: {
    width: '48%',
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 12,
  },
  statusCount: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    marginTop: 5,
  },
  statusLabel: {
    color: Colors.textMuted,
    fontSize: 11,
  },
  analyticsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  analyticsTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '900',
  },
  analyticsSection: {
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 12,
    marginBottom: 12,
  },
  analyticsSectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  analyticsSectionTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '900',
  },
  analyticsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  analyticsLabel: {
    color: Colors.textSecondary,
    fontSize: 13,
    textTransform: 'capitalize',
  },
  analyticsValue: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '900',
  },
  analyticsEmpty: {
    color: Colors.textMuted,
    fontSize: 12,
  },
  ticketCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 12,
  },
  ticketTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 14,
    borderWidth: 1,
  },
  statusTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  zoneTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#181822',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
  },
  zoneTagText: {
    fontSize: 10,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  ticketTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.textPrimary,
    lineHeight: 18,
    marginBottom: 4,
  },
  ticketDescription: {
    fontSize: 12,
    color: Colors.textSecondary,
    lineHeight: 16,
    marginBottom: 8,
  },
  studentInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 10,
  },
  studentNameText: {
    fontSize: 11,
    color: Colors.textMuted,
    flex: 1,
  },
  ticketUpvotes: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.primary,
  },
  additionalInfoAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 9,
  },
  additionalInfoActionText: {
    flex: 1,
    color: Colors.primary,
    fontSize: 11,
    fontWeight: '700',
  },
  ticketActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
    paddingTop: 8,
  },
  actionBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1A24',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#282836',
    gap: 4,
  },
  actionBtnSecondaryText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  actionBtnResolve: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#22C55E',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 4,
  },
  actionBtnResolveText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0A0A0C',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  emptySub: {
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  modalContentCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Colors.bgCardElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.primary,
    padding: 16,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalActionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.primary,
  },
  modalTargetTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 10,
  },
  modalStatusButtonsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  mStatusBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: '#16161E',
  },
  mStatusBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
