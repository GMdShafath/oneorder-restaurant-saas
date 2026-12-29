const crypto = require('crypto');
const env = require('../config/env');
const { AppError, bad } = require('../utils/errors');

// Trust the file's magic bytes, not the client's Content-Type.
function sniff(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Signed upload to Cloudinary's REST API. */
async function uploadImage(file, folder) {
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new AppError(503, 'Image uploads are not configured yet. Add the Cloudinary keys on the server.', 'NOT_CONFIGURED');
  }
  const type = file && sniff(file.buffer);
  if (!type) throw bad('Upload a JPG, PNG or WebP image');
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto.createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest('hex');
  const form = new FormData();
  form.append('file', new Blob([file.buffer], { type }), 'upload');
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('signature', signature);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(20000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AppError(502, 'Image upload failed. Please try again.', 'UPLOAD_FAILED');
  return body.secure_url;
}

module.exports = { uploadImage, sniff };
