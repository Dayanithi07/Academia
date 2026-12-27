// Single source of truth for the paper upload cap; mirrors MAX_UPLOAD_MB in backend/app/services/storage_r2.py.
export const MAX_UPLOAD_MB = 50;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const ALLOWED_UPLOAD_LABEL = 'PDF, PNG or JPG';
