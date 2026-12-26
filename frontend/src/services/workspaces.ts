import { apiRequest } from './apiClient';

export type WorkspaceStatus = 'Draft' | 'Ready' | 'Submitted' | 'Archived';
export type WorkspaceQuestionType = 'mcq' | 'short' | 'detailed';
export type WorkspaceDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface WorkspaceMember {
  id: string;
  user_id: string;
  user_name: string;
  role: string;
  joined_at: string;
}

export interface WorkspaceItem {
  id: string;
  source_question_id?: string | null;
  stem: string;
  question_type: WorkspaceQuestionType;
  options?: string[] | null;
  correct_option?: number | null;
  marks: number;
  chapter: string;
  topic: string;
  difficulty: WorkspaceDifficulty;
  added_by_id: string;
  added_by_name: string;
  order_index: number;
  created_at: string;
}

export interface WorkspaceComment {
  id: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export interface WorkspaceSummary {
  id: string;
  title: string;
  class_level: 10 | 12;
  subject: string;
  section: string;
  status: WorkspaceStatus;
  created_by_id: string;
  created_by_name: string;
  member_count: number;
  item_count: number;
  total_marks: number;
  is_member: boolean;
  updated_at: string;
}

export interface WorkspaceDetail {
  id: string;
  title: string;
  class_level: 10 | 12;
  subject: string;
  section: string;
  status: WorkspaceStatus;
  created_by_id: string;
  created_by_name: string;
  is_member: boolean;
  total_marks: number;
  members: WorkspaceMember[];
  items: WorkspaceItem[];
  comments: WorkspaceComment[];
  created_at: string;
  updated_at: string;
}

export const workspacesApi = {
  create: (payload: { title: string; class_level: 10 | 12; subject: string; section: string }) =>
    apiRequest<WorkspaceDetail>('/teacher/workspaces', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  join: (workspaceId: string) =>
    apiRequest<WorkspaceDetail>(`/teacher/workspaces/${workspaceId}/join`, { method: 'POST' }),
  addItem: (
    workspaceId: string,
    payload: {
      source_question_id?: string;
      stem?: string;
      question_type?: WorkspaceQuestionType;
      options?: string[];
      correct_option?: number;
      marks?: number;
      chapter?: string;
      topic?: string;
      difficulty?: WorkspaceDifficulty;
    },
  ) =>
    apiRequest<WorkspaceItem>(`/teacher/workspaces/${workspaceId}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateItem: (
    workspaceId: string,
    itemId: string,
    payload: Partial<{
      stem: string;
      marks: number;
      order_index: number;
      difficulty: WorkspaceDifficulty;
    }>,
  ) =>
    apiRequest<WorkspaceItem>(`/teacher/workspaces/${workspaceId}/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteItem: (workspaceId: string, itemId: string) =>
    apiRequest<void>(`/teacher/workspaces/${workspaceId}/items/${itemId}`, { method: 'DELETE' }),
  addComment: (workspaceId: string, body: string) =>
    apiRequest<WorkspaceComment>(`/teacher/workspaces/${workspaceId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),
  updateStatus: (workspaceId: string, status: WorkspaceStatus) =>
    apiRequest<WorkspaceDetail>(`/teacher/workspaces/${workspaceId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  remove: (workspaceId: string) =>
    apiRequest<void>(`/teacher/workspaces/${workspaceId}`, { method: 'DELETE' }),
};
