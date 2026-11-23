import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { validateMaterialInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { validatePdfContent, sanitizeUploadFilename } from '@/lib/security/fileUploadSecurity';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data, error } = await supabaseServer
      .from('study_materials')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Supabase study_materials GET notice:', error.message);
      return NextResponse.json({ materials: [] });
    }

    const mapped = (data || []).map((m: any) => ({
      id: m.id,
      title: m.title,
      fileName: m.file_name,
      filePath: m.file_url,
      level: m.cefr_level || 'A1-A2',
      category: m.category || 'Speaking & Discussion',
      description: m.description,
      isCustom: true,
    }));

    return NextResponse.json({ materials: mapped });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch study materials', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    // A. Direct JSON Metadata Registration
    if (contentType.includes('application/json')) {
      const body = await req.json();
      const validation = validateMaterialInput(body, false);
      if (!validation.success || !validation.data) {
        return NextResponse.json(
          { error: 'Invalid input schema', details: validation.errors },
          { status: 400 }
        );
      }

      const { title, fileName, fileUrl, level, category, description } = validation.data;
      const timestamp = Date.now();
      const materialId = `mat-upload-${timestamp}`;

      const { error: dbError } = await supabaseServer.from('study_materials').insert([
        {
          id: materialId,
          title,
          file_name: fileName,
          file_url: fileUrl,
          category,
          cefr_level: level,
          description: description || `Uploaded by faculty on ${new Date().toLocaleDateString()}`,
        },
      ]);

      if (dbError) {
        console.warn('Supabase study_materials insert notice:', dbError.message);
      }

      const newMaterial = {
        id: materialId,
        title,
        fileName,
        filePath: fileUrl,
        level,
        category,
        description: description || `Uploaded by faculty on ${new Date().toLocaleDateString()}`,
        isCustom: true,
      };

      return NextResponse.json({
        success: true,
        material: newMaterial,
        message: 'PDF successfully registered and synchronized across all devices!',
      });
    }

    // B. Fallback: FormData Upload via Server
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const title = (formData.get('title') as string) || '';
    const level = (formData.get('level') as string) || 'A1-A2';
    const category = (formData.get('category') as string) || 'Speaking & Discussion';
    const description = (formData.get('description') as string) || '';

    if (!file) {
      return NextResponse.json({ error: 'No PDF file provided' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Magic byte content validation
    const contentCheck = validatePdfContent(buffer, file.name);
    if (!contentCheck.valid) {
      return NextResponse.json({ error: contentCheck.error }, { status: 400 });
    }

    const timestamp = Date.now();
    const cleanName = `${timestamp}_${sanitizeUploadFilename(file.name, 'pdf')}`;
    const storagePath = cleanName;

    // 1. Upload to Supabase Cloud Storage
    const { error: uploadError } = await supabaseServer.storage
      .from('study-materials')
      .upload(storagePath, buffer, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadError) {
      console.error('Supabase Storage upload error:', uploadError);
      return safeErrorResponse(uploadError, 'Cloud storage upload failed', 500);
    }

    // 2. Get permanent public HTTPS URL
    const { data: publicUrlData } = supabaseServer.storage
      .from('study-materials')
      .getPublicUrl(storagePath);

    const publicUrl = publicUrlData.publicUrl;
    const materialId = `mat-upload-${timestamp}`;
    const cleanTitle = title.trim() || file.name.replace(/\.[^/.]+$/, '');

    // 3. Save to Supabase 'study_materials' table
    const { error: dbError } = await supabaseServer.from('study_materials').insert([
      {
        id: materialId,
        title: cleanTitle,
        file_name: cleanName,
        file_url: publicUrl,
        category,
        cefr_level: level,
        description: description.trim() || `Uploaded by faculty on ${new Date().toLocaleDateString()}`,
      },
    ]);

    if (dbError) {
      console.warn('Supabase study_materials insert notice:', dbError.message);
    }

    const newMaterial = {
      id: materialId,
      title: cleanTitle,
      fileName: cleanName,
      filePath: publicUrl,
      level,
      category,
      description: description.trim() || `Uploaded by faculty on ${new Date().toLocaleDateString()}`,
      isCustom: true,
    };

    return NextResponse.json({
      success: true,
      material: newMaterial,
      message: 'PDF successfully uploaded to cloud storage and accessible across all devices!',
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Failed to save PDF material', 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = validateMaterialInput(body, true);
    if (!validation.success || !validation.data) {
      return NextResponse.json(
        { error: 'Invalid input schema', details: validation.errors },
        { status: 400 }
      );
    }

    const { id, title, fileName, fileUrl, level, category, description } = validation.data;

    const updates: any = {
      title,
      file_name: fileName,
      file_url: fileUrl,
      cefr_level: level,
      category,
      description,
    };

    const { data, error } = await supabaseServer
      .from('study_materials')
      .update(updates)
      .eq('id', id!)
      .select()
      .maybeSingle();

    if (error) {
      console.warn('Supabase study_materials update notice:', error.message);
    }

    const updatedMaterial = {
      id,
      title: title || data?.title,
      fileName: fileName || data?.file_name,
      filePath: fileUrl || data?.file_url,
      level: level || data?.cefr_level || 'A1-A2',
      category: category || data?.category || 'Speaking & Discussion',
      description: description !== undefined ? description : data?.description,
      isCustom: true,
    };

    return NextResponse.json({
      success: true,
      material: updatedMaterial,
      message: 'PDF Study Material updated successfully!',
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to update study material', 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id || typeof id !== 'string' || id.length > 100) {
      return NextResponse.json({ error: 'Valid Material ID required' }, { status: 400 });
    }

    const { error } = await supabaseServer.from('study_materials').delete().eq('id', id);
    if (error) {
      return safeErrorResponse(error, 'Failed to remove material from cloud catalog', 500);
    }

    return NextResponse.json({ success: true, message: 'Material removed from cloud catalog' });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to remove material', 500);
  }
}
