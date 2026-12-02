import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabaseServer';
import { validateGameInput } from '@/lib/security/validator';
import { safeErrorResponse } from '@/lib/security/errorHandler';
import { validateHtmlGameContent, sanitizeUploadFilename } from '@/lib/security/fileUploadSecurity';
import { getSessionFromRequest } from '@/lib/security/session';
import {
  deleteCloudGame,
  getCloudGamesRegistry,
  SyncedGameRecord,
  upsertCloudGame,
} from '@/lib/gamesSyncRegistry';

export const dynamic = 'force-dynamic';

async function uploadGameHtmlToStorage(
  buffer: Buffer,
  fileName: string
): Promise<string> {
  const timestamp = Date.now();
  const safeBase = sanitizeUploadFilename(fileName, 'html');
  const storagePath = `${timestamp}_${safeBase}`;

  // Try 'games' bucket first, fallback cleanly to 'study-materials/games/...'
  const primary = await supabaseServer.storage
    .from('games')
    .upload(storagePath, buffer, { contentType: 'text/html', upsert: true });

  if (!primary.error) {
    const { data } = supabaseServer.storage.from('games').getPublicUrl(storagePath);
    return data.publicUrl;
  }

  const fallbackPath = `games/${storagePath}`;
  const fallback = await supabaseServer.storage
    .from('study-materials')
    .upload(fallbackPath, buffer, { contentType: 'text/html', upsert: true });

  if (!fallback.error) {
    const { data } = supabaseServer.storage
      .from('study-materials')
      .getPublicUrl(fallbackPath);
    return data.publicUrl;
  }

  throw new Error(primary.error?.message || fallback.error?.message || 'Cloud storage upload failed');
}

export async function GET() {
  try {
    const [dbRes, cloudRegistry] = await Promise.all([
      supabaseServer.from('games').select('*').order('created_at', { ascending: false }),
      getCloudGamesRegistry(),
    ]);

    const deletedSet = new Set(cloudRegistry.deletedIds);
    const mergedMap = new Map<string, SyncedGameRecord>();

    if (!dbRes.error && Array.isArray(dbRes.data)) {
      for (const g of dbRes.data) {
        if (!g?.id || deletedSet.has(g.id)) continue;
        mergedMap.set(g.id, {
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
        });
      }
    }

    // Cloud storage overrides/additions take precedence
    for (const cg of cloudRegistry.games) {
      if (!cg?.id || deletedSet.has(cg.id)) continue;
      mergedMap.set(cg.id, cg);
    }

    return NextResponse.json(
      {
        games: Array.from(mergedMap.values()),
        deletedIds: cloudRegistry.deletedIds,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to fetch games catalog', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'teacher' && session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden: teacher or admin access required' },
        { status: 403 }
      );
    }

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

      const gameId = `game-${Date.now()}`;
      const newGame: SyncedGameRecord = {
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

      await upsertCloudGame(newGame);

      await supabaseServer.from('games').insert([
        {
          id: gameId,
          title,
          category,
          cefr_level: cefrLevel,
          description: newGame.description,
          questions_count: questionsCount,
          xp_reward: xpReward,
          file_url: fileUrl,
          is_custom: true,
        },
      ]);

      return NextResponse.json({
        success: true,
        game: newGame,
        message: 'Game successfully registered in cloud catalog!',
      });
    }

    // B. FormData Upload via Server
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

    const contentCheck = validateHtmlGameContent(buffer, file.name);
    if (!contentCheck.valid) {
      return NextResponse.json({ error: contentCheck.error }, { status: 400 });
    }

    const publicUrl = await uploadGameHtmlToStorage(buffer, file.name);
    const gameId = `game-${Date.now()}`;
    const cleanTitle = title.trim() || file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

    const newGame: SyncedGameRecord = {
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

    await upsertCloudGame(newGame);

    await supabaseServer.from('games').insert([
      {
        id: gameId,
        title: cleanTitle,
        category,
        cefr_level: cefrLevel,
        description: newGame.description,
        questions_count: newGame.questionsCount,
        xp_reward: newGame.xpReward,
        file_url: publicUrl,
        is_custom: true,
      },
    ]);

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
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'teacher' && session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden: teacher or admin access required' },
        { status: 403 }
      );
    }

    const contentType = req.headers.get('content-type') || '';
    let payloadBody: Record<string, any> = {};

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      const existingFileUrl = ((formData.get('fileUrl') as string) || '').trim();
      let resolvedFileUrl = existingFileUrl;

      if (file) {
        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);
        const contentCheck = validateHtmlGameContent(buffer, file.name);
        if (!contentCheck.valid) {
          return NextResponse.json({ error: contentCheck.error }, { status: 400 });
        }
        resolvedFileUrl = await uploadGameHtmlToStorage(buffer, file.name);
      }

      payloadBody = {
        id: formData.get('id'),
        title: formData.get('title'),
        category: formData.get('category'),
        cefrLevel: formData.get('cefrLevel'),
        description: formData.get('description'),
        questionsCount: formData.get('questionsCount'),
        xpReward: formData.get('xpReward'),
        fileUrl: resolvedFileUrl,
      };
    } else {
      payloadBody = await req.json();
    }

    const validation = validateGameInput(payloadBody, true);
    if (!validation.success || !validation.data) {
      return NextResponse.json(
        { error: validation.errors?.[0] || 'Invalid input schema', details: validation.errors },
        { status: 400 }
      );
    }

    const { id, title, category, cefrLevel, description, questionsCount, xpReward, fileUrl } =
      validation.data;

    const updatedGame: SyncedGameRecord = {
      id: id!,
      title,
      category,
      cefrLevel,
      description,
      questionsCount,
      xpReward,
      filePath: fileUrl,
      isCustom: true,
      isPopular: true,
    };

    await upsertCloudGame(updatedGame);

    await supabaseServer
      .from('games')
      .upsert([
        {
          id: id!,
          title,
          category,
          cefr_level: cefrLevel,
          description,
          questions_count: questionsCount,
          xp_reward: xpReward,
          file_url: fileUrl,
          is_custom: true,
        },
      ]);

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
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (session.role !== 'teacher' && session.role !== 'admin') {
      return NextResponse.json(
        { error: 'Forbidden: teacher or admin access required' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();

    if (!id || id.length > 100) {
      return NextResponse.json({ error: 'Valid Game ID required' }, { status: 400 });
    }

    const next = await deleteCloudGame(id);
    await supabaseServer.from('games').delete().eq('id', id);

    return NextResponse.json({
      success: true,
      deletedIds: next.deletedIds,
      message: 'Game removed from cloud catalog',
    });
  } catch (err: any) {
    return safeErrorResponse(err, 'Failed to remove game', 500);
  }
}
