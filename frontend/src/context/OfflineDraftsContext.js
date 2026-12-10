import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import {
  deleteOfflineDraft,
  loadOfflineDrafts,
  saveOfflineDraft,
} from '../services/offlineDraftService';

const OfflineDraftsContext = createContext({});

export const OfflineDraftsProvider = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id || user?._id || null;
  const [drafts, setDrafts] = useState([]);
  const [draftsOwnerId, setDraftsOwnerId] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const draftsRef = useRef([]);
  const loadGeneration = useRef(0);

  useEffect(() => {
    let active = true;
    const generation = ++loadGeneration.current;
    draftsRef.current = [];
    setDrafts([]);
    setDraftsOwnerId(null);
    setError('');

    if (user?.role !== 'student' || !userId) {
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    setIsLoading(true);
    loadOfflineDrafts(String(userId))
      .then((loadedDrafts) => {
        if (!active || generation !== loadGeneration.current) return;
        draftsRef.current = loadedDrafts;
        setDrafts(loadedDrafts);
        setDraftsOwnerId(String(userId));
      })
      .catch((loadError) => {
        if (!active || generation !== loadGeneration.current) return;
        setError(loadError.message || 'Could not load saved complaint drafts.');
        setDraftsOwnerId(String(userId));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user?.role, userId]);

  const refreshDrafts = useCallback(async () => {
    if (user?.role !== 'student' || !userId) return [];

    const generation = ++loadGeneration.current;
    const loadedDrafts = await loadOfflineDrafts(String(userId));
    if (generation !== loadGeneration.current) return draftsRef.current;
    draftsRef.current = loadedDrafts;
    setDrafts(loadedDrafts);
    setDraftsOwnerId(String(userId));
    setError('');
    return loadedDrafts;
  }, [user?.role, userId]);

  const saveDraft = useCallback(async (input) => {
    if (user?.role !== 'student' || !userId) {
      throw new Error('Only signed-in students can save complaint drafts.');
    }

    const generation = ++loadGeneration.current;
    const targetUserId = String(userId);
    const savedDraft = await saveOfflineDraft(targetUserId, input);
    const currentDrafts = draftsOwnerId === targetUserId
      ? draftsRef.current
      : await loadOfflineDrafts(targetUserId);
    const updatedDrafts = [
      savedDraft,
      ...currentDrafts.filter((draft) => draft.id !== savedDraft.id),
    ];
    if (generation !== loadGeneration.current) return savedDraft;
    draftsRef.current = updatedDrafts;
    setDrafts(updatedDrafts);
    setDraftsOwnerId(targetUserId);
    setError('');
    return savedDraft;
  }, [draftsOwnerId, user?.role, userId]);

  const deleteDraft = useCallback(async (draftId) => {
    if (user?.role !== 'student' || !userId) {
      throw new Error('Only signed-in students can delete complaint drafts.');
    }

    const generation = ++loadGeneration.current;
    const targetUserId = String(userId);
    await deleteOfflineDraft(targetUserId, draftId);
    const updatedDrafts = await loadOfflineDrafts(targetUserId);
    if (generation !== loadGeneration.current) return;
    draftsRef.current = updatedDrafts;
    setDrafts(updatedDrafts);
    setDraftsOwnerId(targetUserId);
    setError('');
  }, [user?.role, userId]);

  return (
    <OfflineDraftsContext.Provider
      value={{
        drafts: user?.role === 'student' && draftsOwnerId === String(userId) ? drafts : [],
        isLoading,
        error,
        clearDraftError: () => setError(''),
        refreshDrafts,
        saveDraft,
        deleteDraft,
      }}
    >
      {children}
    </OfflineDraftsContext.Provider>
  );
};

export const useOfflineDrafts = () => useContext(OfflineDraftsContext);
