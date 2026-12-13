import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  RefreshControl,
  Image,
  ActivityIndicator,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  Heart,
  MessageCircle,
  Plus,
  Users,
  Rss,
  Award,
  MessageSquare,
  Send,
  X,
  Lock,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import { useProfile } from '../../src/context/ProfileContext';
import { useCommunityRealtime } from '../../src/hooks/useCommunityRealtime';
import CreatePostModal from '../../src/components/community/CreatePostModal';
import VideoPostPlayer from '../../src/components/community/VideoPostPlayer';
import MediaViewerModal from '../../src/components/community/MediaViewerModal';
import ChallengesHub from '../../src/components/community/ChallengesHub';
import { CommunityComment, CommunityPost, CommunitySection, MediaType } from '../../src/types/communityTypes';

export default function CommunityScreen() {
  const { user, isGuest } = useAuth();
  const { profile } = useProfile();
  const userId = user?.id || null;
  const authorName = profile?.name || user?.user_metadata?.full_name || 'NuraCare Member';

  const {
    posts,
    groups,
    messagesByGroup,
    loading,
    error,
    refresh,
    createPost,
    toggleLike,
    fetchComments,
    addComment,
    loadGroupMessages,
    sendGroupMessage,
  } = useCommunityRealtime(userId, isGuest);

  const [section, setSection] = useState<CommunitySection>('feed');
  const [refreshing, setRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [viewerMedia, setViewerMedia] = useState<{ uri: string; type: MediaType; caption?: string } | null>(null);

  // Comments modal state
  const [commentPost, setCommentPost] = useState<CommunityPost | null>(null);
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [newComment, setNewComment] = useState('');

  // Group chat modal state
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupDraft, setGroupDraft] = useState('');

  const handleRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  const handleLike = async (postId: string) => {
    if (isGuest || !userId) {
      Alert.alert('Sign In Required', 'Sign in with Google or email to like community posts.');
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    try {
      await toggleLike(postId);
    } catch (err: any) {
      Alert.alert('Could Not Update Like', err?.message || 'Please try again.');
    }
  };

  const openComments = async (post: CommunityPost) => {
    setCommentPost(post);
    setCommentsLoading(true);
    try {
      const list = await fetchComments(post.id);
      setComments(list);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Unable to load comments.');
    } finally {
      setCommentsLoading(false);
    }
  };

  const handleSendComment = async () => {
    if (!commentPost || !newComment.trim()) return;
    if (isGuest || !userId) {
      Alert.alert('Sign In Required', 'Sign in to post a comment.');
      return;
    }
    try {
      await addComment(commentPost.id, authorName, newComment.trim());
      setNewComment('');
      const updated = await fetchComments(commentPost.id);
      setComments(updated);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err: any) {
      Alert.alert('Comment Failed', err?.message || 'Unable to post comment.');
    }
  };

  const openGroupChat = async (groupId: string) => {
    setActiveGroupId(groupId);
    try {
      await loadGroupMessages(groupId);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Unable to load group messages.');
    }
  };

  const handleSendGroupMessage = async () => {
    if (!activeGroupId || !groupDraft.trim()) return;
    if (isGuest || !userId) {
      Alert.alert('Sign In Required', 'Sign in to send messages.');
      return;
    }
    try {
      await sendGroupMessage(activeGroupId, authorName, groupDraft.trim());
      setGroupDraft('');
    } catch (err: any) {
      Alert.alert('Message Failed', err?.message || 'Unable to send message.');
    }
  };

  const activeGroup = groups.find((g) => g.id === activeGroupId);
  const activeGroupMessages = activeGroupId ? messagesByGroup[activeGroupId] || [] : [];

  return (
    <View style={styles.container}>
      {/* Sub-navigation tabs */}
      <View style={styles.tabBar}>
        {[
          { key: 'feed', label: 'Feed', Icon: Rss },
          { key: 'challenges', label: 'Challenges', Icon: Award },
          { key: 'groups', label: 'Groups', Icon: Users },
          { key: 'messages', label: 'Messages', Icon: MessageSquare },
        ].map(({ key, label, Icon }) => {
          const active = section === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.tabItem, active && styles.tabItemActive]}
              onPress={() => setSection(key as CommunitySection)}
            >
              <Icon size={15} color={active ? '#16a34a' : '#64748b'} />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        {isGuest ? (
          <View style={styles.guestBanner}>
            <Lock size={15} color="#92400e" />
            <Text style={styles.guestText}>
              Guest Preview Mode: Sign in to publish posts, upload media, join verified challenges, and sync with the community.
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {section === 'feed' ? (
          <>
            <TouchableOpacity style={styles.composeBar} onPress={() => setShowCreateModal(true)}>
              <Text style={styles.composePlaceholder}>Share a wellness update, photo, or video…</Text>
              <View style={styles.composePlus}>
                <Plus size={18} color="#ffffff" />
              </View>
            </TouchableOpacity>

            {loading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator color="#16a34a" />
                <Text style={styles.mutedText}>Loading community feed…</Text>
              </View>
            ) : posts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No Community Posts Yet</Text>
                <Text style={styles.emptySub}>
                  {isGuest
                    ? 'Sign in to view and publish live community posts.'
                    : 'Be the first to share a wellness milestone or photo.'}
                </Text>
              </View>
            ) : (
              posts.map((post) => (
                <View key={post.id} style={styles.postCard}>
                  <View style={styles.postHeader}>
                    <View style={[styles.avatar, { backgroundColor: post.avatarColor }]}>
                      <Text style={styles.avatarText}>{post.author.charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.authorName}>{post.author}</Text>
                      <Text style={styles.postMeta}>
                        {post.category} • {post.timeAgo}
                      </Text>
                    </View>
                  </View>

                  {post.title ? <Text style={styles.postTitle}>{post.title}</Text> : null}
                  <Text style={styles.postBody}>{post.content}</Text>

                  {post.mediaUrl && post.mediaType === 'image' ? (
                    <TouchableOpacity
                      onPress={() =>
                        setViewerMedia({ uri: post.mediaUrl!, type: 'image', caption: post.content })
                      }
                    >
                      <Image source={{ uri: post.mediaUrl }} style={styles.postImage} resizeMode="cover" />
                    </TouchableOpacity>
                  ) : null}

                  {post.mediaUrl && post.mediaType === 'video' ? (
                    <VideoPostPlayer
                      uri={post.mediaUrl}
                      durationSec={post.videoDurationSec}
                      onExpand={() =>
                        setViewerMedia({ uri: post.mediaUrl!, type: 'video', caption: post.content })
                      }
                    />
                  ) : null}

                  <View style={styles.postFooter}>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => handleLike(post.id)}>
                      <Heart
                        size={17}
                        color={post.userLiked ? '#dc2626' : '#64748b'}
                        fill={post.userLiked ? '#dc2626' : 'transparent'}
                      />
                      <Text style={[styles.actionText, post.userLiked && { color: '#dc2626' }]}>
                        {post.likes}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.actionBtn} onPress={() => openComments(post)}>
                      <MessageCircle size={17} color="#64748b" />
                      <Text style={styles.actionText}>{post.comments}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </>
        ) : null}

        {section === 'challenges' ? <ChallengesHub userId={userId} isGuest={isGuest} /> : null}

        {section === 'groups' ? (
          groups.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No Community Groups Available</Text>
              <Text style={styles.emptySub}>Groups stored in Supabase will appear here.</Text>
            </View>
          ) : (
            groups.map((grp) => (
              <TouchableOpacity key={grp.id} style={styles.groupCard} onPress={() => openGroupChat(grp.id)}>
                <Text style={styles.groupIcon}>{grp.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.groupName}>{grp.name}</Text>
                  <Text style={styles.groupDesc}>{grp.description}</Text>
                  <Text style={styles.groupMeta}>
                    {grp.category} • {grp.membersCount} members
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          )
        ) : null}

        {section === 'messages' ? (
          <View style={styles.emptyCard}>
            <MessageSquare size={26} color="#64748b" />
            <Text style={styles.emptyTitle}>Direct & Group Inbox</Text>
            <Text style={styles.emptySub}>
              Select a group from the Groups tab to view and send real-time messages.
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <CreatePostModal
        visible={showCreateModal}
        userId={userId}
        authorName={authorName}
        isGuest={isGuest}
        onClose={() => setShowCreateModal(false)}
        onPublishPost={async (payload) => {
          await createPost({ authorName, ...payload });
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }}
      />

      <MediaViewerModal
        visible={Boolean(viewerMedia)}
        uri={viewerMedia?.uri || null}
        mediaType={viewerMedia?.type || null}
        caption={viewerMedia?.caption}
        onClose={() => setViewerMedia(null)}
      />

      {/* Comments Modal */}
      <Modal visible={Boolean(commentPost)} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCommentPost(null)}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Comments</Text>
            <TouchableOpacity onPress={() => setCommentPost(null)}>
              <X size={22} color="#334155" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody}>
            {commentsLoading ? (
              <ActivityIndicator color="#16a34a" />
            ) : comments.length === 0 ? (
              <Text style={styles.mutedText}>No comments yet. Start the conversation.</Text>
            ) : (
              comments.map((c) => (
                <View key={c.id} style={styles.commentItem}>
                  <Text style={styles.commentAuthor}>{c.authorName}</Text>
                  <Text style={styles.commentText}>{c.content}</Text>
                </View>
              ))
            )}
          </ScrollView>
          <View style={styles.commentInputRow}>
            <TextInput
              style={styles.commentInput}
              value={newComment}
              onChangeText={setNewComment}
              placeholder="Write a comment…"
            />
            <TouchableOpacity style={styles.sendBtn} onPress={handleSendComment}>
              <Send size={16} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Group Chat Modal */}
      <Modal visible={Boolean(activeGroupId)} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setActiveGroupId(null)}>
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{activeGroup?.name || 'Group Chat'}</Text>
            <TouchableOpacity onPress={() => setActiveGroupId(null)}>
              <X size={22} color="#334155" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody}>
            {activeGroupMessages.length === 0 ? (
              <Text style={styles.mutedText}>No messages in this group yet.</Text>
            ) : (
              activeGroupMessages.map((m) => (
                <View key={m.id} style={styles.commentItem}>
                  <Text style={styles.commentAuthor}>{m.senderName}</Text>
                  <Text style={styles.commentText}>{m.text}</Text>
                </View>
              ))
            )}
          </ScrollView>
          <View style={styles.commentInputRow}>
            <TextInput
              style={styles.commentInput}
              value={groupDraft}
              onChangeText={setGroupDraft}
              placeholder="Message group…"
            />
            <TouchableOpacity style={styles.sendBtn} onPress={handleSendGroupMessage}>
              <Send size={16} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
  },
  tabItemActive: { backgroundColor: '#f0fdf4' },
  tabLabel: { fontSize: 12, fontWeight: '600', color: '#64748b' },
  tabLabelActive: { color: '#16a34a' },
  scrollContent: { padding: 14, gap: 12, paddingBottom: 32 },
  guestBanner: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#fef3c7',
    padding: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  guestText: { flex: 1, fontSize: 12, color: '#92400e', lineHeight: 17 },
  errorBox: { backgroundColor: '#fef2f2', padding: 12, borderRadius: 10 },
  errorText: { color: '#dc2626', fontSize: 13 },
  composeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#ffffff',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  composePlaceholder: { color: '#64748b', fontSize: 14 },
  composePlus: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#16a34a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: { padding: 32, alignItems: 'center', gap: 8 },
  mutedText: { color: '#64748b', fontSize: 13 },
  emptyCard: {
    backgroundColor: '#ffffff',
    padding: 24,
    borderRadius: 14,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  emptySub: { fontSize: 13, color: '#64748b', textAlign: 'center' },
  postCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  postHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  authorName: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  postMeta: { fontSize: 12, color: '#64748b' },
  postTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  postBody: { fontSize: 14, color: '#334155', lineHeight: 20 },
  postImage: { width: '100%', height: 220, borderRadius: 12 },
  postFooter: { flexDirection: 'row', gap: 20, paddingTop: 4 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionText: { fontSize: 13, fontWeight: '600', color: '#64748b' },
  groupCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#ffffff',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  groupIcon: { fontSize: 28 },
  groupName: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  groupDesc: { fontSize: 13, color: '#475569', marginTop: 2 },
  groupMeta: { fontSize: 12, color: '#16a34a', fontWeight: '600', marginTop: 4 },
  modalContainer: { flex: 1, backgroundColor: '#ffffff' },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  modalBody: { padding: 16, gap: 10 },
  commentItem: { backgroundColor: '#f8fafc', padding: 12, borderRadius: 10, gap: 4 },
  commentAuthor: { fontSize: 12, fontWeight: '700', color: '#0f172a' },
  commentText: { fontSize: 13, color: '#334155' },
  commentInputRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  commentInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#16a34a',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
