import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { validateHtmlGameContent, sanitizeUploadFilename } from '@/lib/security/fileUploadSecurity';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const title = (formData.get('title') as string) || '';
    const category = (formData.get('category') as any) || 'Grammar';
    const cefrLevel = (formData.get('cefrLevel') as any) || 'B1 Intermediate';
    const description = (formData.get('description') as string) || '';
    const rawXp = parseInt((formData.get('xpReward') as string) || '50', 10);
    const rawQuestions = parseInt((formData.get('questionsCount') as string) || '50', 10);
    const xpReward = Math.min(Math.max(Number.isFinite(rawXp) ? rawXp : 50, 5), 500);
    const questionsCount = Math.min(Math.max(Number.isFinite(rawQuestions) ? rawQuestions : 50, 1), 200);

    if (!file) {
      return NextResponse.json({ error: 'No HTML file provided' }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Deep Content Verification: Prevent server-side scripting injection in uploaded games
    const contentCheck = validateHtmlGameContent(buffer, file.name);
    if (!contentCheck.valid) {
      return NextResponse.json(
        { error: contentCheck.error || 'Invalid or unverified HTML game content' },
        { status: 400 }
      );
    }

    const base64Data = buffer.toString('base64');
    const dataUrl = `data:text/html;charset=utf-8;base64,${base64Data}`;

    const safeBaseName = sanitizeUploadFilename(file.name, 'html');
    const cleanFileName = `${Date.now()}_${safeBaseName}`;

    let savedPath = dataUrl;

    try {
      const gamesDir = path.resolve(process.cwd(), '.uploads', 'games');
      if (!fs.existsSync(gamesDir)) {
        fs.mkdirSync(gamesDir, { recursive: true });
      }
      const fullPath = path.resolve(gamesDir, cleanFileName);
      if (!fullPath.startsWith(gamesDir)) {
        return NextResponse.json({ error: 'Illegal file path resolution' }, { status: 403 });
      }
      await fs.promises.writeFile(fullPath, buffer);
    } catch (fsErr: any) {
      console.warn('Filesystem write notice (e.g. read-only serverless):', fsErr.message);
    }

    const gameId = `custom-game-${Date.now()}`;
    const cleanTitle = title.trim() || file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

    const newGame = {
      id: gameId,
      title: cleanTitle,
      category,
      cefrLevel,
      description: description.trim() || 'Custom standalone HTML5 game added by faculty.',
      xpReward,
      questionsCount,
      filePath: savedPath,
      isCustom: true,
      isPopular: true,
    };

    return NextResponse.json({
      success: true,
      game: newGame,
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Failed to process HTML game upload', 500);
  }
}
