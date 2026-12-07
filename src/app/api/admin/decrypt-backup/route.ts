/**
 * Decrypt Backup API for Verification
 *
 * POST /api/admin/decrypt-backup
 *
 * Receives a current versioned envelope or legacy v1 export, authenticates and
 * decrypts it, and returns only a bounded summary. It never restores records.
 */

import { NextRequest, NextResponse } from 'next/server';
import { readAdminFields } from '@/lib/adminMutationInput';
import { MAX_VERIFY_BACKUP_BYTES } from '@/lib/backupTransport';
import { getSession } from '@/lib/adminAuth';
import { decryptBackupFile, summarizeDecryptedBackup } from '@/lib/encryptedBackup';

export async function POST(request: NextRequest) {
  const session = getSession(request);
  if (!session.valid || session.role !== 'admin') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const input = await readAdminFields(request, ['encryptedString', 'password'], MAX_VERIFY_BACKUP_BYTES + 16 * 1024);
    if (!input.ok) return input.response;
    const { encryptedString, password } = input.value;

    if (typeof encryptedString !== 'string' || typeof password !== 'string') {
      return NextResponse.json(
        { error: 'Missing encrypted data or password.' },
        { status: 400 }
      );
    }

    if (Buffer.byteLength(encryptedString, 'utf8') > MAX_VERIFY_BACKUP_BYTES) {
      return NextResponse.json({ error: 'Backup exceeds the online verification limit.' }, { status: 413 });
    }
    const parsedData = await decryptBackupFile(encryptedString, password);
    return NextResponse.json({
      success: true,
      ...summarizeDecryptedBackup(parsedData),
    });
  } catch {
    return NextResponse.json(
      { error: 'Decryption failed. Please verify that the password is correct and the file is not tampered with.' },
      { status: 400 }
    );
  }
}
