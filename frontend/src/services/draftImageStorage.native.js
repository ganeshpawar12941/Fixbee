import { Directory, File, Paths } from 'expo-file-system';

const getDraftDirectory = (userId) => (
  new Directory(Paths.document, 'fixbee-drafts', userId.replace(/[^a-zA-Z0-9_-]/g, '_'))
);

const getExtension = (mimeType, sourceUri) => {
  const extensions = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
  };
  if (extensions[mimeType]) return extensions[mimeType];

  const extension = sourceUri.split('?')[0].split('.').pop()?.toLowerCase();
  return ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(extension)
    ? extension
    : 'jpg';
};

export const saveDraftImage = async (userId, imageId, sourceUri, mimeType) => {
  const directory = getDraftDirectory(userId);
  directory.create({ intermediates: true, idempotent: true });

  const destination = new File(
    directory,
    `${imageId}.${getExtension(mimeType, sourceUri)}`
  );
  await new File(sourceUri).copy(destination, { overwrite: true });
  return destination.uri;
};

export const loadDraftImage = async (_userId, imageRef) => {
  if (!imageRef) return null;
  const image = new File(imageRef);
  return image.exists ? image.uri : null;
};

export const deleteDraftImage = async (userId, imageRef) => {
  if (!imageRef) return;

  const directory = getDraftDirectory(userId);
  const directoryPrefix = `${directory.uri.replace(/\/+$/, '')}/`;
  if (!imageRef.startsWith(directoryPrefix)) return;

  const fileName = imageRef.slice(directoryPrefix.length);
  if (
    fileName.includes('/') ||
    fileName.includes('\\') ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|heic|heif)$/i.test(fileName)
  ) {
    return;
  }

  const image = new File(imageRef);
  if (image.exists) image.delete();
};
