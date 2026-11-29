import 'server-only';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { assertInstructorOwnsCourse } from '@/server/instructor/service';

export const PDF_MAX_BYTES = 25 * 1024 * 1024; // 25MB
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5MB

export interface AllowedUploadSpec {
  mime: string;
  ext: 'pdf' | 'png' | 'jpg' | 'webp';
  format: 'PDF' | 'PNG' | 'JPG' | 'WEBP';
  materialType: 'file' | 'image';
  maxBytes: number;
}

const ALLOWED_UPLOADS: Record<string, AllowedUploadSpec> = {
  'application/pdf': {
    mime: 'application/pdf',
    ext: 'pdf',
    format: 'PDF',
    materialType: 'file',
    maxBytes: PDF_MAX_BYTES,
  },
  'image/png': {
    mime: 'image/png',
    ext: 'png',
    format: 'PNG',
    materialType: 'image',
    maxBytes: IMAGE_MAX_BYTES,
  },
  'image/jpeg': {
    mime: 'image/jpeg',
    ext: 'jpg',
    format: 'JPG',
    materialType: 'image',
    maxBytes: IMAGE_MAX_BYTES,
  },
  'image/webp': {
    mime: 'image/webp',
    ext: 'webp',
    format: 'WEBP',
    materialType: 'image',
    maxBytes: IMAGE_MAX_BYTES,
  },
};

export const PresignUploadRequestSchema = z.object({
  courseId: z
    .string()
    .trim()
    .min(1, 'معرف المقرر مطلوب.')
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/, 'معرف المقرر غير صالح.'),
  filename: z.string().trim().min(1, 'اسم الملف مطلوب.').max(200),
  contentType: z.string().trim().min(1, 'نوع الملف مطلوب.').max(120),
  sizeBytes: z.coerce
    .number()
    .int('حجم الملف غير صالح.')
    .positive('حجم الملف يجب أن يكون أكبر من صفر.'),
});

export function sanitizeUploadFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || 'file';
  const cleaned = base
    .replace(/[\r\n\t\0"'<>|?*]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim();
  return cleaned.slice(0, 120) || 'material';
}

export function validatePresignInput(input: unknown): {
  courseId: string;
  sanitizedFilename: string;
  spec: AllowedUploadSpec;
  sizeBytes: number;
} {
  const parsed = PresignUploadRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'invalid_upload_request',
      parsed.error.issues[0]?.message || 'بيانات الرفع غير صالحة.',
      400
    );
  }

  const { courseId, filename, contentType, sizeBytes } = parsed.data;
  const normalizedMime = contentType.split(';')[0].trim().toLowerCase();
  const spec = ALLOWED_UPLOADS[normalizedMime];

  if (!spec) {
    throw new AppError(
      'unsupported_mime_type',
      'نوع الملف غير مدعوم. يُسمح فقط بملفات PDF والصور (PNG, JPG, WEBP). الفيديو يُضاف عبر رابط خارجي.',
      400
    );
  }

  if (sizeBytes > spec.maxBytes) {
    const maxMb = Math.round(spec.maxBytes / (1024 * 1024));
    throw new AppError(
      'file_too_large',
      `حجم الملف يتجاوز الحد الأقصى المسموح به (${maxMb} ميجابايت).`,
      400
    );
  }

  const sanitizedFilename = sanitizeUploadFilename(filename);
  const extFromName = sanitizedFilename.split('.').pop()?.toLowerCase();
  const blockedExts = new Set(['exe', 'bat', 'cmd', 'sh', 'js', 'mjs', 'html', 'htm', 'svg', 'php', 'ps1']);
  if (extFromName && blockedExts.has(extFromName)) {
    throw new AppError('disallowed_extension', 'امتداد الملف غير مسموح لأسباب أمنية.', 400);
  }

  return { courseId, sanitizedFilename, spec, sizeBytes };
}

function getR2Client(): S3Client | null {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY) {
    return null;
  }

  return new S3Client({
    region: 'auto',
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });
}

export interface PresignedUploadResult {
  mode: 'r2' | 'mock';
  uploadUrl: string | null;
  method: 'PUT';
  objectKey: string;
  sanitizedFilename: string;
  format: 'PDF' | 'PNG' | 'JPG' | 'WEBP';
  materialType: 'file' | 'image';
  contentType: string;
  expiresIn: number;
}

export async function createCourseMaterialPresignedUpload(
  instructorId: string,
  input: unknown
): Promise<PresignedUploadResult> {
  const { courseId, sanitizedFilename, spec, sizeBytes } = validatePresignInput(input);

  await assertInstructorOwnsCourse(instructorId, courseId);

  const objectKey = `courses/${courseId}/${crypto.randomUUID()}.${spec.ext}`;
  const r2 = getR2Client();

  if (r2) {
    const bucket = env.R2_BUCKET || 'academic-files';
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: spec.mime,
      ContentLength: sizeBytes,
    });

    const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 60 });

    return {
      mode: 'r2',
      uploadUrl,
      method: 'PUT',
      objectKey,
      sanitizedFilename,
      format: spec.format,
      materialType: spec.materialType,
      contentType: spec.mime,
      expiresIn: 60,
    };
  }

  return {
    mode: 'mock',
    uploadUrl: null,
    method: 'PUT',
    objectKey,
    sanitizedFilename,
    format: spec.format,
    materialType: spec.materialType,
    contentType: spec.mime,
    expiresIn: 60,
  };
}
