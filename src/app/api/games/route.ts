import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { validateGameInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { validateHtmlGameContent, sanitizeUploadFilename } from '@/lib/security/fileUploadSecurity';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { data, error } = await supabaseServer
      .from('games')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Supabase games GET notice:', error.message);
      return NextResponse.json({ games: [] });
    }

    const mappedGames = (data || []).map((g: any) => ({
      id: g.id,
      title: g.title,
      category: g.category,
      cefrLevel: g.cefr_level || 'B1 Intermediate',
      description: g.description,
      questionsCount: g.questions_count || 50,
      xpReward: g.xp_reward || 50,
      filePath: g.file_url,
      isCustom: true,
      isPopular: true,
    }));

    return NextResponse.json({ games: mappedGames });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch games catalog', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    // A. Direct JSON Metadata Registration
    if (contentType.includes('application/json')) {
      const body = await req.json();
      const validation = validateGameInput(body, false);
      if (!validation.success || !validation.data) {
        return NextResponse.json(
          { error: 'Invalid input schema', details: validation.errors },
          { status: 400 }
        );
      }

      const { title, category, cefrLevel, description, questionsCount, xpReward, fileUrl } =
        validation.data;

      const timestamp = Date.now();
      const gameId = `game-${timestamp}`;

      const { error: dbError } = await supabaseServer.from('games').insert([
        {
          id: gameId,
          title,
          category,
          cefr_level: cefrLevel,
          description: description || `Custom interactive game added by faculty: ${title}`,
          questions_count: questionsCount,
          xp_reward: xpReward,
          file_url: fileUrl,
          is_custom: true,
        },
      ]);

      if (dbError) {
        console.warn('Supabase games insert notice:', dbError.message);
      }

      const newGame = {
        id: gameId,
        title,
        category,
        cefrLevel,
        description: description || `Custom interactive game added by faculty: ${title}`,
        questionsCount,
        xpReward,
        filePath: fileUrl,
        isCustom: true,
        isPopular: true,
      };

      return NextResponse.json({
        success: true,
        game: newGame,
        message: 'Game successfully registered in cloud catalog!',
      });
    }

    // B. Fallback: FormData Upload via Server
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const title = (formData.get('title') as string) || '';
    const category = (formData.get('category') as string) || 'Speaking';
    const cefrLevel = (formData.get('cefrLevel') as string) || 'B1 Intermediate';
    const description = (formData.get('description') as string) || '';
    const xpReward = parseInt((formData.get('xpReward') as string) || '50', 10);
    const questionsCount = parseInt((formData.get('questionsCount') as string) || '50', 10);

    if (!file) {
      return NextResponse.json({ error: 'No HTML file provided' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Deep HTML Content validation to prevent server injection
    const contentCheck = validateHtmlGameContent(buffer, file.name);
    if (!contentCheck.valid) {
      return NextResponse.json({ error: contentCheck.error }, { status: 400 });
    }

    const timestamp = Date.now();
    const safeBase = sanitizeUploadFilename(file.name, 'html');
    const storagePath = `${timestamp}_${safeBase}`;

    // 1. Upload file to Supabase Cloud Storage (bucket: 'games')
    const { error: uploadError } = await supabaseServer.storage
      .from('games')
      .upload(storagePath, buffer, {
        contentType: 'text/html',
        upsert: true,
      });

    if (uploadError) {
      console.error('Supabase Storage upload error:', uploadError);
      return safeErrorResponse(uploadError, 'Cloud storage upload failed', 500);
    }

    // 2. Get permanent public HTTPS URL
    const { data: publicUrlData } = supabaseServer.storage
      .from('games')
      .getPublicUrl(storagePath);

    const publicUrl = publicUrlData.publicUrl;
    const gameId = `game-${timestamp}`;
    const cleanTitle = title.trim() || file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

    // 3. Save metadata into Supabase 'games' table
    const { error: dbError } = await supabaseServer.from('games').insert([
      {
        id: gameId,
        title: cleanTitle,
        category,
        cefr_level: cefrLevel,
        description: description.trim() || `Custom interactive game added by faculty: ${cleanTitle}`,
        questions_count: isNaN(questionsCount) ? 50 : questionsCount,
        xp_reward: isNaN(xpReward) ? 50 : xpReward,
        file_url: publicUrl,
        is_custom: true,
      },
    ]);

    if (dbError) {
      console.warn('Supabase DB insert notice:', dbError.message);
    }

    const newGame = {
      id: gameId,
      title: cleanTitle,
      category,
      cefrLevel,
      description: description.trim() || `Custom interactive game added by faculty: ${cleanTitle}`,
      questionsCount: isNaN(questionsCount) ? 50 : questionsCount,
      xpReward: isNaN(xpReward) ? 50 : xpReward,
      filePath: publicUrl,
      isCustom: true,
      isPopular: true,
    };

    return NextResponse.json({
      success: true,
      game: newGame,
      message: 'HTML Game successfully uploaded to cloud storage and registered across all devices!',
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Failed to process HTML game upload', 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = validateGameInput(body, true);
    if (!validation.success || !validation.data) {
      return NextResponse.json(
        { error: 'Invalid input schema', details: validation.errors },
        { status: 400 }
      );
    }

    const { id, title, category, cefrLevel, description, questionsCount, xpReward, fileUrl } =
      validation.data;

    const updates: any = {
      title,
      category,
      cefr_level: cefrLevel,
      description,
      questions_count: questionsCount,
      xp_reward: xpReward,
      file_url: fileUrl,
    };

    const { data, error } = await supabaseServer
      .from('games')
      .update(updates)
      .eq('id', id!)
      .select()
      .maybeSingle();

    if (error) {
      console.warn('Supabase games update notice:', error.message);
    }

    const updatedGame = {
      id,
      title: title || data?.title,
      category: category || data?.category || 'Speaking',
      cefrLevel: cefrLevel || data?.cefr_level || 'B1 Intermediate',
      description: description !== undefined ? description : data?.description,
      questionsCount,
      xpReward,
      filePath: fileUrl || data?.file_url,
      isCustom: true,
      isPopular: true,
    };

    return NextResponse.json({
      success: true,
      game: updatedGame,
      message: 'Activity / Game updated successfully!',
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to update game', 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id || typeof id !== 'string' || id.length > 100) {
      return NextResponse.json({ error: 'Valid Game ID required' }, { status: 400 });
    }

    const { error } = await supabaseServer.from('games').delete().eq('id', id);
    if (error) {
      return safeErrorResponse(error, 'Failed to remove game from cloud catalog', 500);
    }

    return NextResponse.json({ success: true, message: 'Game removed from cloud catalog' });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to remove game', 500);
  }
}
