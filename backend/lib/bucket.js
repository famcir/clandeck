// THE RAILWAY BUCKET: one connection shared by profile photos, family cleanup and photo/video folders.
// Moved out of server.js; behaviour unchanged.
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');


// ===== PROFILE PHOTOS IN THE RAILWAY BUCKET =====
// Layout inside the bucket:  <userId>/profileimg/compressed.jpg  and  <userId>/profileimg/original.jpg
// Uploading again writes to the SAME file names, so the old image is replaced (no duplicates).
// (A bucket has no real folders: "<userId>/profileimg/" is a key prefix, created automatically on first upload.)
const s3 = new S3Client({
  region: process.env.REGION || 'auto',
  endpoint: process.env.ENDPOINT,
  credentials: {
    accessKeyId: process.env.ACCESS_KEY_ID || '',
    secretAccessKey: process.env.SECRET_ACCESS_KEY || ''
  }
});
const BUCKET = process.env.RAILWAY_BUCKET_NAME;
const PUBLIC_API_URL = process.env.PUBLIC_API_URL || 'https://api.clandeck.com';

// ----- PHOTOS AND VIDEOS (named folders) live in routes/media.js; the files go to the same Railway bucket -----
const mediaStorage = global.__clandeckMediaStorage || {      // (the global is only used by the test harness)
  put: (key, body, type) => s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: body, ContentType: type })),
  del: (key) => s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key })),
  get: async (key, range) => { const o = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: range })); return { body: o.Body, length: o.ContentLength, contentRange: o.ContentRange }; },
};
module.exports = { s3, BUCKET, PUBLIC_API_URL, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, mediaStorage };