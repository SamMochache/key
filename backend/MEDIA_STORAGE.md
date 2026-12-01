# Persistent media storage for KEY

KEY stores institution logos and student profile photos as image files, not database blobs. Production deployments must use a private S3-compatible object-storage bucket. Vercel's application filesystem is ephemeral and must not be used for persistent uploads.

## Required production environment variables

- `AWS_STORAGE_BUCKET_NAME`: private bucket name.
- `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`: credentials limited to that bucket.
- `AWS_S3_REGION_NAME`: provider region (use `auto` for Cloudflare R2).
- `AWS_S3_ENDPOINT_URL`: provider endpoint; for Cloudflare R2 use `https://<account-id>.r2.cloudflarestorage.com`. For AWS S3, leave this unset.

The bucket must remain private. Do not enable public-read access or expose the bucket through a public CDN. KEY generates short-lived signed object URLs for authenticated API responses. The application uses a 15-minute signed URL expiry.

After setting the variables, redeploy the backend and run the student photo migration:

```bash
python manage.py migrate
```

## Local development

Without the bucket variables, Django uses local media storage so developers can test uploads locally. Upload endpoints intentionally refuse uploads in production when object storage is not configured.

## Upload limits

Institution logos are limited to 3 MB. Student photos are limited to 5 MB. The student-photo endpoint accepts verified JPEG, PNG, and WebP images and rejects dimensions larger than 4096 × 4096 pixels.
