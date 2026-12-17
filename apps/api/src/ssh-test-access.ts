import { ApiError } from './api-error.js';

export function assertSshTestUserAllowed(userId: string) {
  const configured = process.env.SSH_TEST_ALLOWED_USER_IDS?.trim();
  if (!configured) {
    throw new ApiError(503, 'SSH test user allow-list is not configured');
  }
  const allowedUserIds = new Set(configured.split(',').map((value) => value.trim()).filter(Boolean));
  if (!allowedUserIds.has(userId)) {
    throw new ApiError(403, 'This account is not allowed to use the SSH test');
  }
}
