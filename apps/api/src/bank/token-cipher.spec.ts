import { randomBytes } from 'node:crypto';
import { decryptToken, encryptToken, parseTokenKey } from './token-cipher';

describe('token cipher', () => {
  const key = randomBytes(32);

  it('round-trips and never stores the token in readable form', () => {
    const stored = encryptToken('secret-token', key, 'subject-1');
    expect(stored).not.toContain('secret-token');
    expect(Buffer.from(stored.slice(3), 'base64').toString()).not.toContain(
      'secret-token',
    );
    expect(decryptToken(stored, key, 'subject-1')).toBe('secret-token');
    expect(encryptToken('secret-token', key, 'subject-1')).not.toBe(stored);
  });

  it('rejects another key, another subject and a damaged value', () => {
    const stored = encryptToken('secret-token', key, 'subject-1');
    expect(() => decryptToken(stored, randomBytes(32), 'subject-1')).toThrow();
    expect(() => decryptToken(stored, key, 'subject-2')).toThrow();
    expect(() => decryptToken('nonsense', key, 'subject-1')).toThrow();
  });

  it('accepts only a 32-byte base64 key', () => {
    expect(parseTokenKey(key.toString('base64'))).toEqual(key);
    expect(parseTokenKey(` ${key.toString('base64')}\n`)).toEqual(key);
    expect(parseTokenKey(undefined)).toBeNull();
    expect(parseTokenKey('')).toBeNull();
    expect(parseTokenKey(randomBytes(16).toString('base64'))).toBeNull();
    expect(parseTokenKey('change-me')).toBeNull();
  });
});
