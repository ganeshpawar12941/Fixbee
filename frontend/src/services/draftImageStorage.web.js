const DATABASE_NAME = 'fixbee-offline-drafts';
const DATABASE_VERSION = 1;
const STORE_NAME = 'images';
const imageUrls = new Map();

const openDatabase = () => new Promise((resolve, reject) => {
  if (!globalThis.indexedDB) {
    reject(new Error('Persistent image storage is unavailable in this browser.'));
    return;
  }

  const request = globalThis.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME)) {
      request.result.createObjectStore(STORE_NAME, { keyPath: 'key' });
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error('Could not open draft image storage.'));
});

const getImageKey = (userId, imageRef) => `${userId}:${imageRef}`;

const runTransaction = async (mode, operation) => {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    let result;

    try {
      result = operation(store);
    } catch (error) {
      reject(error);
      return;
    }

    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error || new Error('Draft image storage failed.'));
    transaction.onabort = () => reject(transaction.error || new Error('Draft image storage was interrupted.'));
  });
};

export const saveDraftImage = async (userId, imageRef, sourceUri, mimeType) => {
  const response = await fetch(sourceUri);
  if (!response.ok) throw new Error('Could not read the selected complaint image.');
  const blob = await response.blob();
  if (!blob.size) throw new Error('The selected complaint image is empty.');

  await runTransaction('readwrite', (store) => (
    store.put({
      key: getImageKey(userId, imageRef),
      blob,
      mimeType: mimeType || blob.type || 'image/jpeg',
    })
  ));
  return imageRef;
};

export const loadDraftImage = async (userId, imageRef) => {
  if (!imageRef) return null;

  const key = getImageKey(userId, imageRef);
  const cachedUrl = imageUrls.get(key);
  if (cachedUrl) return cachedUrl;

  const record = await runTransaction('readonly', (store) => {
    const request = store.get(key);
    let value;
    request.onsuccess = () => {
      value = request.result;
    };
    return {
      get value() {
        return value;
      },
    };
  });

  if (!record.value?.blob) return null;
  const imageUrl = URL.createObjectURL(record.value.blob);
  imageUrls.set(key, imageUrl);
  return imageUrl;
};

export const deleteDraftImage = async (userId, imageRef) => {
  if (!imageRef) return;

  const key = getImageKey(userId, imageRef);
  await runTransaction('readwrite', (store) => store.delete(key));
  const imageUrl = imageUrls.get(key);
  if (imageUrl) {
    URL.revokeObjectURL(imageUrl);
    imageUrls.delete(key);
  }
};
