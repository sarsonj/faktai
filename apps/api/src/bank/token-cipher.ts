import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Šifrování bankovního tokenu (CR-0070): AES-256-GCM, token je svázaný s ID
// subjektu, takže ho nejde přenést k jinému záznamu.

const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** `BANK_TOKEN_KEY` = 32 bajtů v base64. Jiná hodnota = napojení je vypnuté. */
export function parseTokenKey(raw: string | undefined): Buffer | null {
  const value = raw?.trim();
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) return null;
  const key = Buffer.from(value, 'base64');
  return key.length === 32 ? key : null;
}

export function encryptToken(
  token: string,
  key: Buffer,
  subjectId: string,
): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(subjectId));
  const encrypted = Buffer.concat([
    cipher.update(token, 'utf8'),
    cipher.final(),
  ]);
  const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  return `${VERSION}.${payload.toString('base64')}`;
}

/** Vyhodí chybu, když nesedí klíč, subjekt nebo obsah. */
export function decryptToken(
  value: string,
  key: Buffer,
  subjectId: string,
): string {
  const [version, encoded] = value.split('.');
  if (version !== VERSION || !encoded) {
    throw new Error('Neznámý formát uloženého tokenu.');
  }
  const payload = Buffer.from(encoded, 'base64');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    payload.subarray(0, IV_BYTES),
    { authTagLength: TAG_BYTES },
  );
  decipher.setAAD(Buffer.from(subjectId));
  decipher.setAuthTag(payload.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(payload.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString('utf8');
}
