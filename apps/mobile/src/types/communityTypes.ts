export type CommunitySection = 'feed' | 'groups' | 'messages' | 'challenges';

export type MediaType = 'image' | 'video';

export type UploadStatus = 'none' | 'uploading' | 'uploaded' | 'failed';

export interface SelectedMediaAsset {
  localUri: string;
  mediaType: MediaType;
  mimeType: string;
  fileName: string;
  fileSize: number;
  durationSec?: number | null;
  width?: number;
  height?: number;
}

export interface UploadedMediaResult {
  mediaType: MediaType;
  storagePath: string;
  mediaUrl: string;
  fileSize: number;
  mimeType: string;
  thumbnailUrl?: string | null;
  videoDurationSec?: number | null;
  uploadStatus: 'uploaded';
}

export interface CommunityPost {
  id: string;
  userId: string;
  type: 'post' | 'challenge' | 'story' | 'announcement';
  author: string;
  authorBadge?: string;
  avatarColor: string;
  createdAt: string;
  timeAgo: string;
  title?: string;
  content: string;
  category: string;
  likes: number;
  comments: number;
  userLiked: boolean;
  mediaType?: MediaType | null;
  storagePath?: string | null;
  mediaUrl?: string | null;
  fileSize?: number | null;
  mimeType?: string | null;
  thumbnailUrl?: string | null;
  videoDurationSec?: number | null;
  uploadStatus?: UploadStatus;
  isSample?: boolean;
  challengeData?: {
    participants: number;
    progressPercent: number;
    joined: boolean;
  };
  storyLinkText?: string;
}

export interface CommunityComment {
  id: string;
  postId: string;
  userId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface CommunityGroup {
  id: string;
  name: string;
  category: string;
  icon: string;
  membersCount: number;
  description: string;
  privacy: 'Public' | 'Private';
  joined: boolean;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  userId: string;
  senderName: string;
  text: string;
  createdAt: string;
}
