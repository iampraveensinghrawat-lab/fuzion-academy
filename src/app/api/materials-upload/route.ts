import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { validatePdfContent, sanitizeUploadFilename } from '@/lib/security/fileUploadSecurity';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const title = (formData.get('title') as string) || '';
    const level = (formData.get('level') as string) || 'A1-A2';
    const category = (formData.get('category') as string) || 'Speaking & Discussion';
    const description = (formData.get('description') as string) || '';

    if (!file) {
      return NextResponse.json({ error: 'No PDF file provided' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Deep Content & Magic Byte Verification
    const contentCheck = validatePdfContent(buffer, file.name);
    if (!contentCheck.valid) {
      return NextResponse.json(
        { error: contentCheck.error || 'Invalid or unverified PDF content' },
        { status: 400 }
      );
    }

    // Sanitize filename to prevent directory traversal
    const safeBaseName = sanitizeUploadFilename(file.name, 'pdf');
    const cleanFileName = `${Date.now()}_${safeBaseName}`;

    // Isolated storage path outside public/ in .uploads/materials
    const materialsDir = path.resolve(process.cwd(), '.uploads', 'materials');

    try {
      if (!fs.existsSync(materialsDir)) {
        fs.mkdirSync(materialsDir, { recursive: true });
      }
      const filePath = path.resolve(materialsDir, cleanFileName);
      if (!filePath.startsWith(materialsDir)) {
        return NextResponse.json({ error: 'Illegal file path resolution' }, { status: 403 });
      }
      await fs.promises.writeFile(filePath, buffer);
    } catch (fsErr: any) {
      console.warn('Filesystem write notice (e.g. read-only serverless):', fsErr.message);
    }

    const newMaterial = {
      id: `mat-upload-${Date.now()}`,
      title: title.trim() || file.name.replace(/\.[^/.]+$/, ''),
      fileName: cleanFileName,
      filePath: `/api/pdf?file=${encodeURIComponent(cleanFileName)}`,
      level,
      category,
      description: description.trim() || `Added by faculty on ${new Date().toLocaleDateString()}`,
    };

    return NextResponse.json({
      success: true,
      material: newMaterial,
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Failed to process PDF upload', 500);
  }
}
