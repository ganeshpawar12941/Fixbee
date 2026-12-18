import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { apiService, createImageFormData } from '../config/api';

const ComplaintsContext = createContext({});
const PAGE_LIMIT = 50;

const getId = (value) => (
  value && typeof value === 'object' ? value._id || value.id : value
);

const fetchAllPages = async (endpoint, params = {}) => {
  const firstResponse = await apiService.get(endpoint, {
    ...params,
    page: 1,
    limit: PAGE_LIMIT,
  });
  const firstData = firstResponse?.data || {};
  const rows = [...(firstData.complaints || firstData.notifications || [])];
  const totalPages = firstData.pagination?.totalPages || 1;

  for (let page = 2; page <= totalPages; page += 1) {
    const response = await apiService.get(endpoint, {
      ...params,
      page,
      limit: PAGE_LIMIT,
    });
    const pageData = response?.data || {};
    rows.push(...(pageData.complaints || pageData.notifications || []));
  }

  return { rows, data: firstData };
};

const withCurrentStudent = (complaint, user) => {
  const ownerId = getId(complaint.student);
  const currentUserId = getId(user);
  const isCurrentUserOwner = Boolean(
    ownerId
    && currentUserId
    && String(ownerId) === String(currentUserId)
  );
  return {
    ...complaint,
    student: complaint.student && typeof complaint.student === 'object'
      ? complaint.student
      : isCurrentUserOwner
      ? { ...user, _id: currentUserId }
      : complaint.student,
    isOwner: complaint.isOwner || isCurrentUserOwner,
    additionalInfo: (complaint.additionalInfo || []).map((entry) => ({
      ...entry,
      senderName: entry.senderName || entry.sender?.name || entry.senderRole || 'Campus user',
    })),
  };
};

export const ComplaintsProvider = ({ children }) => {
  const { user } = useAuth();
  const [complaints, setComplaints] = useState([]);
  const [feedItems, setFeedItems] = useState([]);
  const [likedComplaints, setLikedComplaints] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [studentDashboard, setStudentDashboard] = useState(null);
  const [managementDashboard, setManagementDashboard] = useState(null);
  const [adminAnalytics, setAdminAnalytics] = useState(null);
  const [isLoadingFeed, setIsLoadingFeed] = useState(false);
  const [isLoadingComplaints, setIsLoadingComplaints] = useState(false);

  const [sortBy, setSortBy] = useState('most_liked');
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeLocation, setActiveLocation] = useState('all');
  const [activeStatus, setActiveStatus] = useState('all');
  const [activeSeverity, setActiveSeverity] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const feedRequestId = useRef(0);
  const accountRequestId = useRef(0);
  const feedUserId = useRef(null);

  const feedParams = useMemo(() => ({
    category: activeCategory === 'all' ? undefined : activeCategory,
    locationType: activeLocation === 'all' ? undefined : activeLocation,
    status: activeStatus === 'all' ? undefined : activeStatus,
    severity: activeSeverity === 'all' ? undefined : activeSeverity,
    search: searchQuery.trim() || undefined,
    sortBy,
  }), [activeCategory, activeLocation, activeStatus, activeSeverity, searchQuery, sortBy]);

  const loadFeed = async (params = feedParams) => {
    if (!user) return;
    const requestId = ++feedRequestId.current;
    setIsLoadingFeed(true);
    try {
      const { rows } = await fetchAllPages('/complaints/feed', params);
      if (requestId === feedRequestId.current) {
        setFeedItems((current) => {
          const existingDetails = new Map(current.map((item) => [String(getId(item)), item]));
          return rows.map((row) => {
            const previous = existingDetails.get(String(getId(row)));
            return withCurrentStudent({
              ...(previous || {}),
              ...row,
              student: row.student || previous?.student,
              additionalInfo: row.additionalInfo || previous?.additionalInfo,
              statusHistory: row.statusHistory || previous?.statusHistory,
            }, user);
          });
        });
      }
    } finally {
      if (requestId === feedRequestId.current) setIsLoadingFeed(false);
    }
  };

  const loadAccountData = async () => {
    const requestId = ++accountRequestId.current;
    const canApplyResult = () => requestId === accountRequestId.current;

    if (!user) {
      setComplaints([]);
      setLikedComplaints([]);
      setFeedItems([]);
      setNotifications([]);
      setStudentDashboard(null);
      setManagementDashboard(null);
      setAdminAnalytics(null);
      setIsLoadingComplaints(false);
      return;
    }

    const role = user.role;
    const tasks = [];
    let pendingComplaintTasks = 0;
    const addTask = (label, request, apply, tracksComplaintLoading = false) => {
      if (tracksComplaintLoading) {
        pendingComplaintTasks += 1;
        setIsLoadingComplaints(true);
      }
      tasks.push(
        request
          .then((result) => {
            if (canApplyResult()) apply(result);
          })
          .catch((error) => {
            console.error(`Failed to load ${label}.`, error);
          })
          .finally(() => {
            if (tracksComplaintLoading && canApplyResult()) {
              pendingComplaintTasks -= 1;
              if (pendingComplaintTasks === 0) setIsLoadingComplaints(false);
            }
          })
      );
    };

    if (role === 'student') {
      addTask('student complaints', fetchAllPages('/complaints/my'), ({ rows }) => {
        setComplaints((current) => {
          const existingDetails = new Map(current.map((item) => [String(getId(item)), item]));
          return rows.map((item) => {
            const previous = existingDetails.get(String(getId(item)));
            return withCurrentStudent({
              ...(previous || {}),
              ...item,
              student: item.student || previous?.student,
            }, user);
          });
        });
      }, true);
      addTask('liked complaints', fetchAllPages('/liked-complaints'), ({ rows }) => {
        setLikedComplaints(rows.map((item) => withCurrentStudent({ ...item, isLiked: true }, user)));
      }, true);
      addTask(
        'student dashboard',
        apiService.get('/dashboard/student'),
        (response) => setStudentDashboard(response.data)
      );
    } else {
      addTask('management complaints', fetchAllPages('/complaints/management'), ({ rows }) => {
        setComplaints((current) => {
          const existingDetails = new Map(current.map((item) => [String(getId(item)), item]));
          return rows.map((item) => {
            const previous = existingDetails.get(String(getId(item)));
            return withCurrentStudent({
              ...(previous || {}),
              ...item,
              student: item.student || previous?.student,
            }, user);
          });
        });
      }, true);
      addTask(
        'management dashboard',
        apiService.get('/dashboard/management'),
        (response) => setManagementDashboard(response.data)
      );
      if (role === 'admin') {
        addTask(
          'administrator analytics',
          apiService.get('/dashboard/admin/analytics'),
          (response) => setAdminAnalytics(response.data)
        );
      }
    }
    addTask(
      'notifications',
      fetchAllPages('/notifications'),
      ({ rows }) => setNotifications(rows)
    );

    await Promise.all(tasks);
  };

  const refreshLocalData = async ({ resetFeedFilters = false } = {}) => {
    if (!user) return;
    let params = feedParams;
    if (resetFeedFilters) {
      params = {
        category: undefined,
        locationType: undefined,
        status: undefined,
        severity: undefined,
        search: undefined,
        sortBy: 'most_liked',
      };
      setActiveCategory('all');
      setActiveLocation('all');
      setActiveStatus('all');
      setActiveSeverity('all');
      setSearchQuery('');
      setSortBy('most_liked');
    }
    await Promise.all([loadFeed(params), loadAccountData()]);
  };

  const refreshStudentDashboard = async () => {
    if (user?.role !== 'student') return;
    const response = await apiService.get('/dashboard/student');
    setStudentDashboard(response.data);
  };

  const refreshNotifications = useCallback(async () => {
    if (!user) return [];
    const { rows } = await fetchAllPages('/notifications');
    setNotifications(rows);
    return rows;
  }, [user]);

  const refreshAfterMutation = (action) => {
    void refreshLocalData().catch((error) => {
      console.error(`The ${action} succeeded, but refreshing server data failed.`, error);
    });
  };

  useEffect(() => {
    if (!user) {
      feedRequestId.current += 1;
      feedUserId.current = null;
      setIsLoadingFeed(false);
      setIsLoadingComplaints(false);
      setComplaints([]);
      setFeedItems([]);
      setNotifications([]);
      setStudentDashboard(null);
      setManagementDashboard(null);
      setAdminAnalytics(null);
      return undefined;
    }

    const currentUserId = user.id || user._id;
    const isNewUser = feedUserId.current !== currentUserId;
    feedUserId.current = currentUserId;
    const timer = setTimeout(() => {
      loadFeed().catch((error) => {
        console.error('Failed to load the complaint feed.', error);
      });
    }, isNewUser ? 0 : 250);
    return () => clearTimeout(timer);
  }, [user?.id, user?._id, feedParams]);

  useEffect(() => {
    if (!user) {
      accountRequestId.current += 1;
      return undefined;
    }
    let active = true;
    loadAccountData().catch((error) => {
      if (active) console.error('Failed to load account data from the FixBee API.', error);
    });
    return () => {
      active = false;
    };
  }, [user?.id, user?._id, user?.role]);

  const feedComplaints = useMemo(() => {
    const currentUserId = String(getId(user) || '');
    return feedItems
      .filter((item) => {
        if (item.isDeleted) return false;
        if (item.status === 'resolved') return false;
        if (activeCategory !== 'all' && item.category !== activeCategory) return false;
        if (activeLocation !== 'all' && item.locationType !== activeLocation) return false;
        if (activeStatus !== 'all' && item.status !== activeStatus) return false;
        if (activeSeverity !== 'all' && item.severity !== activeSeverity) return false;
        if (searchQuery.trim()) {
          const query = searchQuery.trim().toLowerCase();
          return item.title?.toLowerCase().includes(query)
            || item.description?.toLowerCase().includes(query);
        }
        return true;
      })
      .map((item) => ({
        ...item,
        isOwner: item.isOwner || String(getId(item.student) || '') === currentUserId,
      }))
      .sort((left, right) => {
        if (sortBy === 'newest') return new Date(right.createdAt) - new Date(left.createdAt);
        if (sortBy === 'oldest') return new Date(left.createdAt) - new Date(right.createdAt);
        return (right.likesCount || 0) - (left.likesCount || 0);
      });
  }, [feedItems, user, activeCategory, activeLocation, activeStatus, activeSeverity, searchQuery, sortBy]);

  const replaceComplaint = useCallback((complaint) => {
    if (!complaint) return;
    const normalized = withCurrentStudent(complaint, user);
    const id = String(getId(normalized));
    setComplaints((current) => {
      const exists = current.some((item) => String(getId(item)) === id);
      return exists
        ? current.map((item) => String(getId(item)) === id ? { ...item, ...normalized } : item)
        : [normalized, ...current];
    });
    setFeedItems((current) => {
      const exists = current.some((item) => String(getId(item)) === id);
      return exists
        ? current.map((item) => String(getId(item)) === id ? { ...item, ...normalized } : item)
        : [normalized, ...current];
    });
  }, [user]);

  const toggleLike = async (complaintId) => {
    const response = await apiService.patch(`/complaints/${complaintId}/like`, {});
    const result = response.data;
    setComplaints((current) => current.map((item) => (
      String(getId(item)) === String(complaintId)
        ? { ...item, isLiked: result.isLiked, likesCount: result.likesCount }
        : item
    )));
    setFeedItems((current) => current.map((item) => (
      String(getId(item)) === String(complaintId)
        ? { ...item, isLiked: result.isLiked, likesCount: result.likesCount }
        : item
    )));
    setLikedComplaints((current) => result.isLiked
      ? current
      : current.filter((item) => String(getId(item)) !== String(complaintId)));
    return result;
  };

const createComplaint = async (complaintData) => {
  if (user?.role !== 'student') {
    throw new Error('Only students can submit complaints.');
  }

  if (complaintData.clientDraftId && complaintData.source === 'offline_draft') {
    try {
      const existing = await apiService.get(
        `/complaints/draft-submissions/${encodeURIComponent(complaintData.clientDraftId)}`,
        null,
        { timeoutMs: 15000 }
      );
      if (existing?.data) {
        replaceComplaint(existing.data);
        refreshAfterMutation('complaint submission retry');
        return existing.data;
      }
    } catch (error) {
      if (error.status !== 404) throw error;
    }
  }

  const formData = await createImageFormData(
    complaintData.imageUrl,
    'complaintImage',
    {
      title: complaintData.title,
      description: complaintData.description,
      category: complaintData.category,
      locationType: complaintData.locationType,
      severity: complaintData.severity,
      imageValidationToken: complaintData.imageValidationToken,

      // GPS coordinates
      latitude: complaintData.latitude,
      longitude: complaintData.longitude,
      accuracy: complaintData.accuracy,
      locationCapturedAt: complaintData.locationCapturedAt,
      clientDraftId: complaintData.clientDraftId,
      source: complaintData.source,
    }
  );

  const response = await apiService.post('/complaints', formData, true, {
    timeoutMs: 60000,
  });

  replaceComplaint(response.data);
  refreshAfterMutation('complaint submission');

  return response.data;
};


  const generateAIDetails = async (imageUri, shortPrompt, location) => {
    const formData = await createImageFormData(imageUri, 'complaintImage', {
      description: shortPrompt,
      latitude: location.latitude,
      longitude: location.longitude,
      accuracy: location.accuracy,
      locationCapturedAt: location.locationCapturedAt,
    });
    const response = await apiService.post('/complaints/generate-details', formData, true, {
      timeoutMs: 90000,
    });
    return { success: true, data: response.data };
  };

  const updateComplaint = async (complaintId, changes) => {
    const response = await apiService.patch(`/complaints/${complaintId}`, changes);
    replaceComplaint(response.data);
    refreshAfterMutation('complaint update');
    return true;
  };

  const addAdditionalInfo = async (complaintId, message) => {
    const response = await apiService.post(`/complaints/${complaintId}/additional-info`, { message });
    replaceComplaint(response.data);
    refreshAfterMutation('additional information submission');
    return response.data.additionalInfo?.[response.data.additionalInfo.length - 1] || null;
  };

  const updateComplaintStatus = async (complaintId, status) => {
    const response = await apiService.patch(`/complaints/${complaintId}/status`, { status });
    replaceComplaint(response.data);
    refreshAfterMutation('status update');
    return response.data;
  };

  const decrementRejectedComplaintStrike = async (complaintId) => {
    const response = await apiService.patch(`/complaints/${complaintId}/decrement-strike`);
    setComplaints((current) => current.filter(
      (item) => String(getId(item)) !== String(complaintId)
    ));
    setFeedItems((current) => current.filter(
      (item) => String(getId(item)) !== String(complaintId)
    ));
    setLikedComplaints((current) => current.filter(
      (item) => String(getId(item)) !== String(complaintId)
    ));
    await refreshLocalData();
    return response.data;
  };

  const resolveComplaint = async (complaintId, resolutionPhoto) => {
    const formData = await createImageFormData(resolutionPhoto, 'resolutionPhoto');
    const response = await apiService.patch(`/complaints/${complaintId}/resolve`, formData, true);
    replaceComplaint(response.data);
    refreshAfterMutation('complaint resolution');
    return response.data;
  };

  const deleteComplaint = async (complaintId) => {
    await apiService.delete(`/complaints/${complaintId}`);
    setComplaints((current) => current.filter(
      (item) => String(getId(item)) !== String(complaintId)
    ));
    setFeedItems((current) => current.filter(
      (item) => String(getId(item)) !== String(complaintId)
    ));
    setLikedComplaints((current) => current.filter(
      (item) => String(getId(item)) !== String(complaintId)
    ));
    refreshAfterMutation('complaint withdrawal');
    return true;
  };

  const getComplaintDetails = useCallback(async (complaintId) => {
    const response = await apiService.get(`/complaints/${complaintId}`);
    replaceComplaint(response.data);
    return response.data;
  }, [replaceComplaint]);

  const getStudentDashboardData = () => {
    if (!studentDashboard) {
      return {
        statistics: null,
        monthlyUsage: null,
        submissionStatus: null,
        recentComplaints: [],
      };
    }
    const statistics = studentDashboard.statistics || {};
    return {
      ...studentDashboard,
      statistics: {
        ...statistics,
        pending: statistics.pending ?? ((statistics.submitted || 0) + (statistics.underReview || 0)),
      },
    };
  };

  const getManagementDashboardData = () => {
    if (!managementDashboard) return null;
    const statistics = managementDashboard.statistics || {};
    return {
      ...managementDashboard,
      statistics: {
        ...statistics,
        pending: statistics.pending ?? (
          (statistics.submitted || 0) + (statistics.underReview || 0) + (statistics.inProgress || 0)
        ),
      },
    };
  };

  const getAdminAnalyticsData = () => adminAnalytics || {
    complaintStatistics: { totalComplaints: 0, submitted: 0, underReview: 0, inProgress: 0, resolved: 0, rejected: 0, pending: 0, overdue: 0 },
    resolutionPerformance: { averageResolutionHours: null, averageResolutionDays: null },
    categoryBreakdown: [],
    locationBreakdown: [],
    severityBreakdown: [],
    monthlyTrends: [],
    recentOverdueComplaints: [],
    imageValidationStatistics: { studentsWithImageStrikes: null },
  };

  const markNotificationRead = async (notificationId) => {
    const response = await apiService.patch(`/notifications/${notificationId}/read`, {});
    setNotifications((current) => current.map((notification) => (
      String(getId(notification)) === String(notificationId)
        ? { ...notification, ...response.data, isRead: true }
        : notification
    )));
  };

  const markAllNotificationsRead = async () => {
    await apiService.patch('/notifications/read-all', {});
    setNotifications((current) => current.map((notification) => ({ ...notification, isRead: true })));
  };

  const upsertNotification = useCallback((notification) => {
    const notificationId = String(getId(notification));
    setNotifications((current) => [
      notification,
      ...current.filter((item) => String(getId(item)) !== notificationId),
    ]);
  }, []);

  const fetchAdminUsers = async (params = {}) => {
    const response = await apiService.get('/admin/users', params);
    return response.data;
  };

  const updateUserRole = async (userId, role, wardenType = null) => {
    const response = await apiService.patch(`/admin/users/${userId}/role`, {
      role,
      wardenType,
    });
    return response.data;
  };

  return (
    <ComplaintsContext.Provider
      value={{
        complaints,
        likedComplaints,
        feedComplaints,
        isLoadingFeed,
        isLoadingComplaints,
        notifications,
        unreadNotificationsCount: notifications.filter((notification) => !notification.isRead).length,
        refreshLocalData,
        refreshStudentDashboard,
        refreshNotifications,
        sortBy,
        setSortBy,
        activeCategory,
        setActiveCategory,
        activeLocation,
        setActiveLocation,
        activeStatus,
        setActiveStatus,
        activeSeverity,
        setActiveSeverity,
        searchQuery,
        setSearchQuery,
        toggleLike,
        createComplaint,
        updateComplaint,
        addAdditionalInfo,
        generateAIDetails,
        updateComplaintStatus,
        decrementRejectedComplaintStrike,
        resolveComplaint,
        deleteComplaint,
        getComplaintDetails,
        getStudentDashboardData,
        getManagementDashboardData,
        getAdminAnalyticsData,
        adminAnalytics,
        markNotificationRead,
        markAllNotificationsRead,
        upsertNotification,
        fetchAdminUsers,
        updateUserRole,
      }}
    >
      {children}
    </ComplaintsContext.Provider>
  );
};

export const useComplaints = () => useContext(ComplaintsContext);
