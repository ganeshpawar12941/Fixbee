import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { useComplaints } from '../context/ComplaintsContext';

const ROLES = [
  { value: 'student', label: 'Student' },
  { value: 'warden', label: 'Warden' },
  { value: 'infrastructure_dean', label: 'Infra Dean' },
  { value: 'admin', label: 'Admin' },
];

const WARDEN_TYPES = [
  { value: 'boys_hostel', label: "Boys' Hostel" },
  { value: 'girls_hostel', label: "Girls' Hostel" },
];
const PAGE_SIZE = 10;

export default function AdminUserManagementModal({ visible, onClose, currentUserId }) {
  const insets = useSafeAreaInsets();
  const { fetchAdminUsers, updateUserRole } = useComplaints();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const loadUsers = async (targetPage = page) => {
    if (!visible) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetchAdminUsers({
        search: debouncedSearch,
        page: targetPage,
        limit: PAGE_SIZE,
      });
      const nextUsers = response?.users || [];
      setUsers(nextUsers);
      setPagination(response?.pagination || {
        page: targetPage,
        limit: PAGE_SIZE,
        total: nextUsers.length,
        totalPages: 1,
      });
      setDrafts((current) => {
        const next = { ...current };
        nextUsers.forEach((user) => {
          const id = String(user._id || user.id);
          if (!next[id]) {
            next[id] = {
              role: user.role,
              wardenType: user.wardenType || null,
            };
          }
        });
        return next;
      });
    } catch (err) {
      setError(err?.message || 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, debouncedSearch, page]);

  const setDraftRole = (user, role) => {
    const id = String(user._id || user.id);
    setDrafts((current) => ({
      ...current,
      [id]: {
        role,
        wardenType: role === 'warden'
          ? (current[id]?.wardenType || user.wardenType || null)
          : null,
      },
    }));
  };

  const setDraftWardenType = (user, wardenType) => {
    const id = String(user._id || user.id);
    setDrafts((current) => ({
      ...current,
      [id]: { ...current[id], wardenType },
    }));
  };

  const applyRole = async (user) => {
    const id = String(user._id || user.id);
    const draft = drafts[id] || { role: user.role, wardenType: user.wardenType || null };
    if (draft.role === 'warden' && !draft.wardenType) {
      setError('Select a hostel type for this warden.');
      return;
    }

    setUpdatingId(id);
    setError('');
    try {
      await updateUserRole(id, draft.role, draft.role === 'warden' ? draft.wardenType : null);
      setDrafts((current) => ({
        ...current,
        [id]: {
          role: draft.role,
          wardenType: draft.role === 'warden' ? draft.wardenType : null,
        },
      }));
      await loadUsers(page);
    } catch (err) {
      setError(err?.message || 'Unable to update this user.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleClose = () => {
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
    setError('');
    onClose();
  };

  const totalPages = Math.max(1, pagination.totalPages || 1);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={handleClose}
    >
      <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <View style={styles.headerIcon}>
              <Ionicons name="people" size={18} color="#0A0A0C" />
            </View>
            <View>
              <Text style={styles.headerTitle}>User Management</Text>
              <Text style={styles.headerSubtitle}>{pagination.total || 0} accounts</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={handleClose}
            style={styles.closeButton}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Close user management"
          >
            <Ionicons name="close" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color={Colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name or email"
            placeholderTextColor={Colors.textMuted}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search users by name or email"
            returnKeyType="search"
          />
          {search ? (
            <TouchableOpacity
              onPress={() => setSearch('')}
              accessibilityRole="button"
              accessibilityLabel="Clear user search"
            >
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {error ? (
          <View style={styles.errorNotice} accessibilityRole="alert">
            <Ionicons name="alert-circle" size={14} color="#EF4444" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.loadingText}>Loading users…</Text>
          </View>
        ) : (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {users.length ? users.map((user) => {
              const id = String(user._id || user.id);
              const isCurrentUser = currentUserId && String(currentUserId) === id;
              const draft = drafts[id] || {
                role: user.role,
                wardenType: user.wardenType || null,
              };
              const roleChanged = draft.role !== user.role;
              const wardenChanged = draft.role === 'warden'
                && draft.wardenType !== (user.wardenType || null);
              const canApply = !isCurrentUser
                && (roleChanged || wardenChanged)
                && !(draft.role === 'warden' && !draft.wardenType);

              return (
                <View key={id} style={[styles.userCard, isCurrentUser && styles.currentUserCard]}>
                  <View style={styles.userHeader}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>
                        {(user.name || user.email || 'U').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.userIdentity}>
                      <Text style={styles.userName} numberOfLines={1}>{user.name || 'Unnamed User'}</Text>
                      <Text style={styles.userEmail} numberOfLines={1}>{user.email || 'No email'}</Text>
                    </View>
                    {isCurrentUser ? (
                      <View style={styles.youBadge}>
                        <Text style={styles.youBadgeText}>YOU</Text>
                      </View>
                    ) : null}
                  </View>

                  {isCurrentUser ? (
                    <View style={styles.currentNotice}>
                      <Ionicons name="lock-closed" size={13} color={Colors.textMuted} />
                      <Text style={styles.currentNoticeText}>Your role cannot be changed here</Text>
                    </View>
                  ) : (
                    <>
                      <Text style={styles.fieldLabel}>Role</Text>
                      <View style={styles.optionRow}>
                        {ROLES.map((role) => (
                          <TouchableOpacity
                            key={role.value}
                            style={[
                              styles.roleOption,
                              draft.role === role.value && styles.roleOptionActive,
                            ]}
                            onPress={() => setDraftRole(user, role.value)}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel={`Set role to ${role.label}`}
                          >
                            <Text
                              style={[
                                styles.roleOptionText,
                                draft.role === role.value && styles.roleOptionTextActive,
                              ]}
                            >
                              {role.label}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>

                      {draft.role === 'warden' ? (
                        <View style={styles.wardenSection}>
                          <Text style={styles.fieldLabel}>Warden type</Text>
                          <View style={styles.optionRow}>
                            {WARDEN_TYPES.map((wardenType) => (
                              <TouchableOpacity
                                key={wardenType.value}
                                style={[
                                  styles.wardenOption,
                                  draft.wardenType === wardenType.value && styles.wardenOptionActive,
                                ]}
                                onPress={() => setDraftWardenType(user, wardenType.value)}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel={`Set warden type to ${wardenType.label}`}
                              >
                                <Text
                                  style={[
                                    styles.wardenOptionText,
                                    draft.wardenType === wardenType.value && styles.wardenOptionTextActive,
                                  ]}
                                >
                                  {wardenType.label}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      ) : null}

                      <TouchableOpacity
                        style={[styles.applyButton, !canApply && styles.applyButtonDisabled]}
                        onPress={() => applyRole(user)}
                        disabled={!canApply || updatingId === id}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={`Apply role change for ${user.name || user.email}`}
                      >
                        {updatingId === id ? (
                          <ActivityIndicator size="small" color="#0A0A0C" />
                        ) : (
                          <>
                            <Ionicons name="checkmark-circle" size={15} color={canApply ? '#0A0A0C' : Colors.textMuted} />
                            <Text style={[styles.applyButtonText, !canApply && styles.applyButtonTextDisabled]}>
                              Apply Role Change
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              );
            }) : (
              <View style={styles.emptyState}>
                <Ionicons name="people-outline" size={42} color={Colors.textMuted} />
                <Text style={styles.emptyTitle}>No users found</Text>
                <Text style={styles.emptyText}>Try a different name or email search.</Text>
              </View>
            )}
          </ScrollView>
        )}

        <View style={styles.pagination}>
          <TouchableOpacity
            style={[styles.pageButton, page <= 1 && styles.pageButtonDisabled]}
            onPress={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1 || loading}
            accessibilityRole="button"
            accessibilityLabel="Previous page"
          >
            <Ionicons name="chevron-back" size={18} color={page <= 1 ? Colors.textMuted : Colors.primary} />
          </TouchableOpacity>
          <Text style={styles.pageText}>Page {pagination.page || page} of {totalPages}</Text>
          <TouchableOpacity
            style={[styles.pageButton, page >= totalPages && styles.pageButtonDisabled]}
            onPress={() => setPage((current) => Math.min(totalPages, current + 1))}
            disabled={page >= totalPages || loading}
            accessibilityRole="button"
            accessibilityLabel="Next page"
          >
            <Ionicons name="chevron-forward" size={18} color={page >= totalPages ? Colors.textMuted : Colors.primary} />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bgDark,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: Colors.bgCardElevated,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '900',
  },
  headerSubtitle: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  closeButton: {
    padding: 6,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 14,
    marginTop: 12,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    height: 44,
    color: Colors.textPrimary,
    fontSize: 13,
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 14,
    marginTop: 10,
    backgroundColor: 'rgba(239, 68, 68, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  errorText: {
    flex: 1,
    color: '#FCA5A5',
    fontSize: 11,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 10,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
  },
  userCard: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  currentUserCard: {
    borderColor: 'rgba(255, 193, 7, 0.38)',
  },
  userHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 193, 7, 0.14)',
    borderWidth: 1,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: '900',
  },
  userIdentity: {
    flex: 1,
    marginLeft: 10,
  },
  userName: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  userEmail: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  youBadge: {
    backgroundColor: Colors.primary,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  youBadgeText: {
    color: '#0A0A0C',
    fontSize: 9,
    fontWeight: '900',
  },
  currentNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: Colors.bgCardElevated,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  currentNoticeText: {
    color: Colors.textMuted,
    fontSize: 11,
  },
  fieldLabel: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    marginTop: 10,
    marginBottom: 6,
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  roleOption: {
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    backgroundColor: Colors.bgCardElevated,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  roleOptionActive: {
    borderColor: Colors.primary,
    backgroundColor: 'rgba(255, 193, 7, 0.12)',
  },
  roleOptionText: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
  },
  roleOptionTextActive: {
    color: Colors.primary,
  },
  wardenSection: {
    marginTop: 2,
  },
  wardenOption: {
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  wardenOptionActive: {
    borderColor: Colors.primary,
    backgroundColor: 'rgba(255, 193, 7, 0.12)',
  },
  wardenOptionText: {
    color: Colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
  },
  wardenOptionTextActive: {
    color: Colors.primary,
  },
  applyButton: {
    height: 38,
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    borderRadius: 9,
  },
  applyButtonDisabled: {
    backgroundColor: Colors.bgCardElevated,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  applyButtonText: {
    color: '#0A0A0C',
    fontSize: 11,
    fontWeight: '900',
  },
  applyButtonTextDisabled: {
    color: Colors.textMuted,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 70,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 10,
  },
  emptyText: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 4,
  },
  pagination: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    backgroundColor: Colors.bgCardElevated,
  },
  pageButton: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  pageButtonDisabled: {
    borderColor: Colors.borderSubtle,
  },
  pageText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
  },
});
