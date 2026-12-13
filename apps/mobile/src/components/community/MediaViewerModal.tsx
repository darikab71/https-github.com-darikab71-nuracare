import React from 'react';
import { Modal, View, StyleSheet, TouchableOpacity, Image, Text, SafeAreaView } from 'react-native';
import { X } from 'lucide-react-native';
import VideoPostPlayer from './VideoPostPlayer';
import { MediaType } from '../../types/communityTypes';

interface MediaViewerModalProps {
  visible: boolean;
  uri: string | null;
  mediaType: MediaType | null;
  caption?: string;
  onClose: () => void;
}

export default function MediaViewerModal({
  visible,
  uri,
  mediaType,
  caption,
  onClose,
}: MediaViewerModalProps) {
  if (!uri || !mediaType) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <SafeAreaView style={styles.backdrop}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close media viewer">
            <X size={22} color="#ffffff" />
          </TouchableOpacity>
        </View>

        <View style={styles.content}>
          {mediaType === 'image' ? (
            <Image source={{ uri }} style={styles.fullImage} resizeMode="contain" />
          ) : (
            <VideoPostPlayer uri={uri} height={360} />
          )}
        </View>

        {caption ? (
          <View style={styles.captionBar}>
            <Text style={styles.captionText} numberOfLines={3}>
              {caption}
            </Text>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: '#020617',
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  captionBar: {
    padding: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
  },
  captionText: {
    color: '#e2e8f0',
    fontSize: 14,
    lineHeight: 20,
  },
});
