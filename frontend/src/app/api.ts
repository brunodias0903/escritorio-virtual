import { createAuthApi } from '@/features/auth/api/authApi';
import { createCalendarApi } from '@/features/calendar/api/calendarApi';
import { createChatApi } from '@/features/chat/api/chatApi';
import { createWorkspaceApi } from '@/features/workspace/api/workspaceApi';

import { API_URL } from './config';

export const authApi = createAuthApi({ baseUrl: API_URL });
export const calendarApi = createCalendarApi({ baseUrl: API_URL });
export const chatApi = createChatApi({ baseUrl: API_URL });
export const workspaceApi = createWorkspaceApi({ baseUrl: API_URL });
