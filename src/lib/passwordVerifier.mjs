import { pbkdf2, timingSafeEqual } from 'node:crypto';

// Fixed parameters bound the cost before processing a configured verifier.
const format = /^pbkdf2-sha256:600000:([0-9a-f]{32}):([0-9a-f]{64})$/;

export function isPasswordVerifier(value) {
  return typeof value === 'string' && format.test(value);
}

export async function verifyPassword(password, verifier) {
  const match = typeof verifier === 'string' && format.exec(verifier);
  if (!match) return false;
  const derived = await new Promise((resolve, reject) => {
    pbkdf2(password, Buffer.from(match[1], 'hex'), 600000, 32, 'sha256', (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
  return timingSafeEqual(derived, Buffer.from(match[2], 'hex'));
}
