import { useCallback, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../services/supabase/client';
import {
  CommunityComment,
  CommunityGroup,
  CommunityPost,
  GroupMessage,
  UploadedMediaResult,
} from '../types/communityTypes';

const AVATAR_COLORS = ['#16a34a', '#0284c7', '#7c3aed', '#db2777', '#d97706'];

function formatTimeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function useCommunityRealtime(userId: string | null, isGuest: boolean) {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [messagesByGroup, setMessagesByGroup] = useState<Record<string, GroupMessage[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    if (!isSupabaseConfigured || !userId || isGuest) {
      setLoading(false);
      return;
    }

    setError(null);
    try {
      const [{ data: rawPosts, error: postsErr }, { data: myLikes }, { data: rawGroups }, { data: myGroups }] =
        await Promise.all([
          supabase
            .from('community_posts')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(40),
          supabase.from('community_post_likes').select('post_id').eq('user_id', userId),
          supabase.from('community_groups').select('*').order('created_at', { ascending: true }),
          supabase.from('community_group_members').select('group_id').eq('user_id', userId),
        ]);

      if (postsErr) throw postsErr;

      const likedSet = new Set((myLikes || []).map((l: any) => l.post_id));
      const mappedPosts: CommunityPost[] = (rawPosts || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        type: row.post_type || 'post',
        author: row.author_name || 'NuraCare Member',
        avatarColor: pickColor(row.user_id || row.id),
        createdAt: row.created_at,
        timeAgo: formatTimeAgo(row.created_at),
        title: row.title || undefined,
        content: row.content,
        category: row.category || 'General',
        likes: row.likes_count || 0,
        comments: row.comments_count || 0,
        userLiked: likedSet.has(row.id),
        mediaType: row.media_type || null,
        storagePath: row.storage_path || null,
        mediaUrl: row.media_url || null,
        fileSize: row.file_size || null,
        mimeType: row.mime_type || null,
        thumbnailUrl: row.thumbnail_url || null,
        videoDurationSec: row.video_duration_sec || null,
        uploadStatus: row.upload_status || 'none',
      }));

      const joinedSet = new Set((myGroups || []).map((g: any) => g.group_id));
      const mappedGroups: CommunityGroup[] = (rawGroups || []).map((g: any) => ({
        id: g.id,
        name: g.name,
        category: g.category || 'Wellness',
        icon: g.icon || '🌿',
        membersCount: g.members_count || 1,
        description: g.description || '',
        privacy: 'Public',
        joined: joinedSet.has(g.id),
      }));

      setPosts(mappedPosts);
      setGroups(mappedGroups);
    } catch (err: any) {
      setError(err?.message || 'Unable to load community feed.');
    } finally {
      setLoading(false);
    }
  }, [userId, isGuest]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!isSupabaseConfigured || !userId || isGuest) return;

    const channel = supabase
      .channel('community-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_posts' }, () => {
        loadFeed();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'community_messages' }, (payload) => {
        const msg = payload.new as any;
        setMessagesByGroup((prev) => {
          const existing = prev[msg.group_id] || [];
          if (existing.some((m) => m.id === msg.id)) return prev;
          return {
            ...prev,
            [msg.group_id]: [
              ...existing,
              {
                id: msg.id,
                groupId: msg.group_id,
                userId: msg.user_id,
                senderName: msg.sender_name,
                text: msg.text,
                createdAt: msg.created_at,
              },
            ],
          };
        });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, isGuest, loadFeed]);

  const createPost = async (params: {
    authorName: string;
    title?: string;
    content: string;
    category: string;
    media?: UploadedMediaResult | null;
  }) => {
    if (!userId || isGuest) {
      throw new Error('Sign in with an authenticated account to publish posts.');
    }
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured.');
    }
    if (params.media && (!params.media.mediaUrl || params.media.mediaUrl.startsWith('file://'))) {
      throw new Error('Media must finish uploading before publishing.');
    }

    const { data, error: insertErr } = await supabase
      .from('community_posts')
      .insert({
        user_id: userId,
        author_name: params.authorName,
        title: params.title || null,
        content: params.content,
        category: params.category,
        post_type: 'post',
        media_type: params.media?.mediaType || null,
        storage_path: params.media?.storagePath || null,
        media_url: params.media?.mediaUrl || null,
        file_size: params.media?.fileSize || null,
        mime_type: params.media?.mimeType || null,
        thumbnail_url: params.media?.thumbnailUrl || null,
        video_duration_sec: params.media?.videoDurationSec || null,
        upload_status: params.media ? 'uploaded' : 'none',
      })
      .select()
      .single();

    if (insertErr || !data) {
      throw new Error(insertErr?.message || 'Failed to persist post.');
    }

    await loadFeed();
    return data;
  };

  const toggleLike = async (postId: string) => {
    if (!userId || isGuest) {
      throw new Error('Sign in to like posts.');
    }
    const target = posts.find((p) => p.id === postId);
    if (!target) return;

    const wasLiked = target.userLiked;
    // Optimistic update with deterministic rollback on failure
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              userLiked: !wasLiked,
              likes: Math.max(0, p.likes + (wasLiked ? -1 : 1)),
            }
          : p
      )
    );

    const { error: dbErr } = wasLiked
      ? await supabase
          .from('community_post_likes')
          .delete()
          .eq('post_id', postId)
          .eq('user_id', userId)
      : await supabase.from('community_post_likes').insert({ post_id: postId, user_id: userId });

    if (dbErr) {
      // Rollback optimistic change
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, userLiked: wasLiked, likes: target.likes }
            : p
        )
      );
      throw new Error(dbErr.message);
    }
  };

  const fetchComments = async (postId: string): Promise<CommunityComment[]> => {
    if (!isSupabaseConfigured || isGuest) return [];
    const { data, error: cErr } = await supabase
      .from('community_comments')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });
    if (cErr) throw new Error(cErr.message);
    return (data || []).map((c: any) => ({
      id: c.id,
      postId: c.post_id,
      userId: c.user_id,
      authorName: c.author_name,
      content: c.content,
      createdAt: c.created_at,
    }));
  };

  const addComment = async (postId: string, authorName: string, content: string) => {
    if (!userId || isGuest) throw new Error('Sign in to comment.');
    const { data, error: cErr } = await supabase
      .from('community_comments')
      .insert({ post_id: postId, user_id: userId, author_name: authorName, content })
      .select()
      .single();
    if (cErr) throw new Error(cErr.message);
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, comments: p.comments + 1 } : p))
    );
    return data;
  };

  const loadGroupMessages = async (groupId: string) => {
    if (!isSupabaseConfigured || isGuest) return;
    const { data, error: mErr } = await supabase
      .from('community_messages')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: true })
      .limit(50);
    if (mErr) throw new Error(mErr.message);
    setMessagesByGroup((prev) => ({
      ...prev,
      [groupId]: (data || []).map((m: any) => ({
        id: m.id,
        groupId: m.group_id,
        userId: m.user_id,
        senderName: m.sender_name,
        text: m.text,
        createdAt: m.created_at,
      })),
    }));
  };

  const sendGroupMessage = async (groupId: string, senderName: string, text: string) => {
    if (!userId || isGuest) throw new Error('Sign in to send group messages.');
    const { data, error: sErr } = await supabase
      .from('community_messages')
      .insert({ group_id: groupId, user_id: userId, sender_name: senderName, text })
      .select()
      .single();
    if (sErr) throw new Error(sErr.message);
    return data;
  };

  return {
    posts,
    groups,
    messagesByGroup,
    loading,
    error,
    refresh: loadFeed,
    createPost,
    toggleLike,
    fetchComments,
    addComment,
    loadGroupMessages,
    sendGroupMessage,
  };
}
