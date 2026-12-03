import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import {
  deleteDraftImage,
  loadDraftImage,
  saveDraftImage,
} from './draftImageStorage';

const storageKey = (userId) => `@fixbee_offline_drafts:${userId}`;
const writeQueues = new Map();

const enqueueWrite = (key, operation) => {
  const previous = writeQueues.get(key) || Promise.resolve();
  const next = previous.then(operation, operation);
  writeQueues.set(key, next.catch(() => {}));
  return next;
};

const readStoredDrafts = async (userId) => {
  const value = await AsyncStorage.getItem(storageKey(userId));
  if (!value) return [];

  const drafts = JSON.parse(value);
  if (!Array.isArray(drafts)) {
    throw new Error('Saved complaint drafts are corrupted and could not be loaded.');
  }
  return drafts.filter((draft) => draft?.ownerId === userId && typeof draft.id === 'string');
};

const hydrateDraft = async (userId, draft) => {
  const imageUri = await loadDraftImage(userId, draft.imageRef);
  return {
    ...draft,
    imageUri,
    imageAvailable: !draft.imageRef || Boolean(imageUri),
  };
};

export const createDraftId = () => Crypto.randomUUID();

export const loadOfflineDrafts = async (userId) => {
  if (!userId) return [];

  const drafts = await readStoredDrafts(userId);
  return Promise.all(
    drafts
      .sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt))
      .map((draft) => hydrateDraft(userId, draft))
  );
};

export const saveOfflineDraft = (userId, input) => {
  if (!userId) throw new Error('Sign in before saving a complaint draft.');
  const id = input.id || createDraftId();
  const key = storageKey(userId);

  return enqueueWrite(key, async () => {
    const drafts = await readStoredDrafts(userId);
    const previous = drafts.find((draft) => draft.id === id);
    let imageRef = previous?.imageRef || null;
    let savedNewImage = false;

    if (input.imageSourceUri) {
      const newImageId = Crypto.randomUUID();
      imageRef = await saveDraftImage(
        userId,
        newImageId,
        input.imageSourceUri,
        input.imageMimeType
      );
      savedNewImage = true;
    }

    const now = new Date().toISOString();
    const next = {
      id,
      ownerId: userId,
      createdAt: previous?.createdAt || now,
      updatedAt: now,
      title: input.title || '',
      description: input.description || '',
      quickPrompt: input.quickPrompt || '',
      category: input.category || 'electrical',
      locationType: input.locationType || 'campus',
      severity: input.severity || 'medium',
      imageRef,
      wasOffline: Boolean(input.wasOffline || previous?.wasOffline),
      status: input.status || 'validation_required',
    };
    const updatedDrafts = previous
      ? drafts.map((draft) => (draft.id === id ? next : draft))
      : [next, ...drafts];

    try {
      await AsyncStorage.setItem(key, JSON.stringify(updatedDrafts));
    } catch (error) {
      if (savedNewImage) await deleteDraftImage(userId, imageRef);
      throw new Error(`Could not save this complaint draft: ${error.message}`);
    }

    if (previous?.imageRef && previous.imageRef !== imageRef) {
      await deleteDraftImage(userId, previous.imageRef);
    }

    return hydrateDraft(userId, next);
  });
};

export const deleteOfflineDraft = (userId, draftId) => {
  if (!userId) throw new Error('Sign in before deleting a complaint draft.');
  const key = storageKey(userId);

  return enqueueWrite(key, async () => {
    const drafts = await readStoredDrafts(userId);
    const draft = drafts.find((item) => item.id === draftId);
    if (!draft) return false;

    const remaining = drafts.filter((item) => item.id !== draftId);
    await AsyncStorage.setItem(key, JSON.stringify(remaining));
    await deleteDraftImage(userId, draft.imageRef);
    return true;
  });
};
