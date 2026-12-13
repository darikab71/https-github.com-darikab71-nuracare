import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Maximize2 } from 'lucide-react-native';

interface VideoPostPlayerProps {
  uri: string;
  durationSec?: number | null;
  height?: number;
  onExpand?: () => void;
}

export default function VideoPostPlayer({
  uri,
  durationSec,
  height = 220,
  onExpand,
}: VideoPostPlayerProps) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });

  return (
    <View style={[styles.container, { height }]}>
      <VideoView
        style={styles.video}
        player={player}
        allowsFullscreen
        allowsPictureInPicture
        contentFit="contain"
      />
      <View style={styles.overlayRow}>
        {typeof durationSec === 'number' && durationSec > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {Math.floor(durationSec / 60)}:{String(Math.round(durationSec % 60)).padStart(2, '0')}
            </Text>
          </View>
        ) : <View />}
        {onExpand ? (
          <TouchableOpacity style={styles.expandBtn} onPress={onExpand} accessibilityLabel="Open video full screen">
            <Maximize2 size={14} color="#ffffff" />
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0f172a',
    position: 'relative',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  overlayRow: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  badge: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '600',
  },
  expandBtn: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    padding: 7,
    borderRadius: 8,
  },
});
