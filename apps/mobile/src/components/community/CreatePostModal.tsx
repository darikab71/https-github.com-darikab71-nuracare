import React, { useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  ActivityIndicator,
  ScrollView,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, Image as ImageIcon, Video, X, RotateCcw, UploadCloud } from 'lucide-react-native';
import { SelectedMediaAsset, UploadedMediaResult } from '../../types/communityTypes';
import {
  buildCommunityStoragePath,
  uploadMediaToStorage,
  validateMediaAsset,
} from '../../services/community/mediaUpload';
import VideoPostPlayer from './VideoPostPlayer';

interface CreatePostModalProps {
  visible: boolean;
  userId: string | null;
  authorName: string;
  isGuest: boolean;
  onClose: () => void;
  onPublishPost: (payload: {
    title?: string;
    content: string;
    category: string;
    media?: UploadedMediaResult | null;
  }) => Promise<void>;
}

const CATEGORIES = ['General', 'Hydration', 'Nutrition', 'Fitness', 'Mindfulness'];

export default function CreatePostModal({
  visible,
  userId,
  isGuest,
  onClose,
  onPublishPost,
}: CreatePostModalProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('General');
  const [selectedMedia, setSelectedMedia] = useState<SelectedMediaAsset | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadState, setUploadState] = useState<'idle' | 'uploading' | 'uploaded' | 'failed'>('idle');
  const [uploadedResult, setUploadedResult] = useState<UploadedMediaResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  const resetState = () => {
    abortControllerRef.current?.abort();
    setTitle('');
    setContent('');
    setCategory('General');
    setSelectedMedia(null);
    setUploadProgress(0);
    setUploadState('idle');
    setUploadedResult(null);
    setError(null);
    setPublishing(false);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const mapPickerAsset = (asset: ImagePicker.ImagePickerAsset): SelectedMediaAsset => {
    const isVideo = asset.type === 'video';
    const fallbackMime = isVideo ? 'video/mp4' : 'image/jpeg';
    const fallbackName = isVideo ? `video_${Date.now()}.mp4` : `photo_${Date.now()}.jpg`;
    return {
      localUri: asset.uri,
      mediaType: isVideo ? 'video' : 'image',
      mimeType: asset.mimeType || fallbackMime,
      fileName: asset.fileName || fallbackName,
      fileSize: asset.fileSize || 0,
      durationSec: typeof asset.duration === 'number' ? Math.round(asset.duration / 1000) : null,
      width: asset.width,
      height: asset.height,
    };
  };

  const applySelectedAsset = (asset: ImagePicker.ImagePickerAsset) => {
    try {
      const mapped = mapPickerAsset(asset);
      validateMediaAsset(mapped);
      setSelectedMedia(mapped);
      setUploadedResult(null);
      setUploadState('idle');
      setUploadProgress(0);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Selected file is invalid.');
    }
  };

  const pickFromLibrary = async (mediaTypes: 'images' | 'videos') => {
    setError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Permission Required',
        'Allow photo library access in Settings to attach photos or videos to your post.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: [mediaTypes],
      allowsEditing: mediaTypes === 'images',
      quality: 0.85,
      videoMaxDuration: 120,
    });

    if (!result.canceled && result.assets?.[0]) {
      applySelectedAsset(result.assets[0]);
    }
  };

  const takePhoto = async () => {
    setError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Camera Permission Required',
        'Allow camera access in Settings to take a photo for your post.'
      );
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });

    if (!result.canceled && result.assets?.[0]) {
      applySelectedAsset(result.assets[0]);
    }
  };

  const startUpload = async (): Promise<UploadedMediaResult | null> => {
    if (!selectedMedia) return null;
    if (!userId || isGuest) {
      throw new Error('Sign in with an account to upload media.');
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setUploadState('uploading');
    setUploadProgress(0.05);
    setError(null);

    try {
      const postId = `post-${Date.now()}`;
      const storagePath = buildCommunityStoragePath({
        userId,
        postId,
        mediaType: selectedMedia.mediaType,
        fileName: selectedMedia.fileName,
        mimeType: selectedMedia.mimeType,
      });

      const uploaded = await uploadMediaToStorage({
        bucket: 'community-media',
        storagePath,
        asset: selectedMedia,
        userId,
        signal: controller.signal,
        onProgress: setUploadProgress,
      });

      setUploadedResult(uploaded);
      setUploadState('uploaded');
      return uploaded;
    } catch (err: any) {
      setUploadState('failed');
      setError(err?.message || 'Media upload failed.');
      return null;
    }
  };

  const handleCancelUpload = () => {
    abortControllerRef.current?.abort();
    setUploadState('failed');
    setError('Upload cancelled.');
  };

  const handleRemoveMedia = () => {
    abortControllerRef.current?.abort();
    setSelectedMedia(null);
    setUploadedResult(null);
    setUploadState('idle');
    setUploadProgress(0);
    setError(null);
  };

  const handleSubmit = async () => {
    if (isGuest || !userId) {
      setError('Guest mode cannot publish posts. Please sign in first.');
      return;
    }
    if (!content.trim()) {
      setError('Write a short message before publishing.');
      return;
    }

    setPublishing(true);
    setError(null);
    try {
      let mediaToAttach = uploadedResult;
      if (selectedMedia && !mediaToAttach) {
        mediaToAttach = await startUpload();
        if (!mediaToAttach) {
          setPublishing(false);
          return;
        }
      }

      await onPublishPost({
        title: title.trim() || undefined,
        content: content.trim(),
        category,
        media: mediaToAttach,
      });

      resetState();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to publish post.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={handleClose} accessibilityLabel="Close">
            <X size={22} color="#334155" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>New Community Post</Text>
          <TouchableOpacity
            style={[styles.publishBtn, (publishing || uploadState === 'uploading') && styles.disabledBtn]}
            onPress={handleSubmit}
            disabled={publishing || uploadState === 'uploading'}
          >
            {publishing ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.publishBtnText}>Publish</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {isGuest ? (
            <View style={styles.warningBox}>
              <Text style={styles.warningText}>
                You are in Guest Preview. Sign in with Google or email to publish posts and upload media.
              </Text>
            </View>
          ) : null}

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catRow}>
            {CATEGORIES.map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[styles.catChip, category === cat && styles.catChipActive]}
                onPress={() => setCategory(cat)}
              >
                <Text style={[styles.catText, category === cat && styles.catTextActive]}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <TextInput
            style={styles.titleInput}
            placeholder="Optional title..."
            placeholderTextColor="#94a3b8"
            value={title}
            onChangeText={setTitle}
            maxLength={100}
          />

          <TextInput
            style={styles.contentInput}
            placeholder="Share a wellness milestone, recipe, or question..."
            placeholderTextColor="#94a3b8"
            value={content}
            onChangeText={setContent}
            multiline
            textAlignVertical="top"
          />

          <View style={styles.mediaActions}>
            <TouchableOpacity style={styles.mediaBtn} onPress={() => pickFromLibrary('images')}>
              <ImageIcon size={18} color="#16a34a" />
              <Text style={styles.mediaBtnText}>Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.mediaBtn} onPress={takePhoto}>
              <Camera size={18} color="#0284c7" />
              <Text style={styles.mediaBtnText}>Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.mediaBtn} onPress={() => pickFromLibrary('videos')}>
              <Video size={18} color="#7c3aed" />
              <Text style={styles.mediaBtnText}>Video</Text>
            </TouchableOpacity>
          </View>

          {selectedMedia ? (
            <View style={styles.previewCard}>
              <View style={styles.previewHeader}>
                <Text style={styles.previewLabel}>
                  {selectedMedia.mediaType === 'video' ? 'Video Preview' : 'Photo Preview'}
                </Text>
                <TouchableOpacity onPress={handleRemoveMedia} accessibilityLabel="Remove selected media">
                  <X size={18} color="#dc2626" />
                </TouchableOpacity>
              </View>

              {selectedMedia.mediaType === 'image' ? (
                <Image source={{ uri: selectedMedia.localUri }} style={styles.previewImage} resizeMode="cover" />
              ) : (
                <VideoPostPlayer uri={selectedMedia.localUri} durationSec={selectedMedia.durationSec} height={200} />
              )}

              {uploadState === 'uploading' ? (
                <View style={styles.progressBox}>
                  <View style={styles.progressBarBg}>
                    <View style={[styles.progressBarFill, { width: `${Math.round(uploadProgress * 100)}%` }]} />
                  </View>
                  <View style={styles.progressRow}>
                    <Text style={styles.progressText}>
                      Uploading… {Math.round(uploadProgress * 100)}%
                    </Text>
                    <TouchableOpacity onPress={handleCancelUpload}>
                      <Text style={styles.cancelText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {uploadState === 'failed' ? (
                <TouchableOpacity style={styles.retryBtn} onPress={startUpload}>
                  <RotateCcw size={15} color="#ffffff" />
                  <Text style={styles.retryBtnText}>Retry Upload</Text>
                </TouchableOpacity>
              ) : null}

              {uploadState === 'uploaded' ? (
                <View style={styles.uploadedRow}>
                  <UploadCloud size={15} color="#16a34a" />
                  <Text style={styles.uploadedText}>Media uploaded and ready to publish</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  publishBtn: {
    backgroundColor: '#16a34a',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    minWidth: 80,
    alignItems: 'center',
  },
  disabledBtn: { opacity: 0.6 },
  publishBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  body: { padding: 16, gap: 12 },
  warningBox: { backgroundColor: '#fef3c7', padding: 12, borderRadius: 10 },
  warningText: { color: '#92400e', fontSize: 13 },
  errorBox: { backgroundColor: '#fef2f2', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#fecaca' },
  errorText: { color: '#dc2626', fontSize: 13 },
  catRow: { flexGrow: 0, marginBottom: 4 },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#f1f5f9',
    marginRight: 8,
  },
  catChipActive: { backgroundColor: '#dcfce7' },
  catText: { fontSize: 13, color: '#475569', fontWeight: '600' },
  catTextActive: { color: '#15803d' },
  titleInput: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '600',
    color: '#0f172a',
  },
  contentInput: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 120,
    fontSize: 15,
    color: '#0f172a',
  },
  mediaActions: { flexDirection: 'row', gap: 10 },
  mediaBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  mediaBtnText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  previewCard: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    backgroundColor: '#f8fafc',
  },
  previewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewLabel: { fontSize: 13, fontWeight: '600', color: '#334155' },
  previewImage: { width: '100%', height: 220, borderRadius: 10 },
  progressBox: { gap: 6 },
  progressBarBg: { height: 6, borderRadius: 3, backgroundColor: '#e2e8f0', overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: '#16a34a' },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressText: { fontSize: 12, color: '#475569' },
  cancelText: { fontSize: 12, fontWeight: '700', color: '#dc2626' },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#dc2626',
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  uploadedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  uploadedText: { fontSize: 12, fontWeight: '600', color: '#15803d' },
});
