import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { supabaseServer } from '@/lib/supabaseServer';
import { safeErrorResponse } from '@/lib/security/errorHandler';

export const dynamic = 'force-dynamic';

function resolvePdfInDir(dir: string, fileName: string): string | null {
  const directPath = path.resolve(dir, fileName);
  if (!directPath.startsWith(dir + path.sep) && directPath !== dir) {
    return null;
  }
  if (fs.existsSync(directPath)) {
    return directPath;
  }
  if (!fs.existsSync(dir)) {
    return null;
  }

  const allFiles = fs.readdirSync(dir);
  const ciMatch = allFiles.find((f) => f.toLowerCase() === fileName.toLowerCase());
  if (ciMatch) {
    const matched = path.resolve(dir, ciMatch);
    return matched.startsWith(dir + path.sep) ? matched : null;
  }

  const cleanSearch = fileName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  if (!cleanSearch) return null;
  const fuzzyMatch = allFiles.find((f) => {
    const cleanFile = f.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    return cleanFile === cleanSearch || cleanFile.includes(cleanSearch);
  });
  if (fuzzyMatch) {
    const matched = path.resolve(dir, fuzzyMatch);
    return matched.startsWith(dir + path.sep) ? matched : null;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    let fileName = searchParams.get('file');
    const isDownload = searchParams.get('download') === '1';

    if (!fileName) {
      return new NextResponse('File parameter required', { status: 400 });
    }

    // Decode in case of double-encoding
    try {
      fileName = decodeURIComponent(fileName);
    } catch (e) {
      // keep original
    }

    // Strip path traversal attempts and isolate filename
    fileName = path.basename(fileName.replace(/^\/?materials\//i, '').replace(/^[/\\]+/, ''));

    const uploadMaterialsDir = path.resolve(process.cwd(), '.uploads', 'materials');
    const publicMaterialsDir = path.resolve(process.cwd(), 'public', 'materials');

    let targetPath =
      resolvePdfInDir(uploadMaterialsDir, fileName) ||
      resolvePdfInDir(publicMaterialsDir, fileName);

    // If file does not exist on local disk, check Supabase Cloud Storage & Database
    if (!targetPath) {
      try {
        // 1. Query study_materials table (escape LIKE wildcards %, _, \)
        const escapedFileName = fileName.replace(/[\\%_]/g, (ch) => `\\${ch}`);
        const { data: dbMatches } = await supabaseServer
          .from('study_materials')
          .select('*')
          .ilike('file_name', `%${escapedFileName}%`)
          .limit(1);

        if (dbMatches && dbMatches.length > 0 && dbMatches[0].file_url) {
          return NextResponse.redirect(dbMatches[0].file_url);
        }

        // 2. Query storage bucket directly
        const cleanSearch = fileName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        const { data: storageFiles } = await supabaseServer.storage.from('study-materials').list();
        if (storageFiles && storageFiles.length > 0) {
          const found = storageFiles.find((f: any) => {
            const cleanF = f.name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
            return cleanF.includes(cleanSearch) || cleanSearch.includes(cleanF);
          });
          if (found) {
            const { data: pUrl } = supabaseServer.storage.from('study-materials').getPublicUrl(found.name);
            if (pUrl?.publicUrl) {
              return NextResponse.redirect(pUrl.publicUrl);
            }
          }
        }
      } catch (cloudErr) {
        console.warn('[PDF API] Supabase cloud fallback notice:', cloudErr);
      }

      console.warn(`[PDF API] File not found: "${fileName}" in ${uploadMaterialsDir}, ${publicMaterialsDir}, or Supabase cloud`);
      return new NextResponse(`PDF "${fileName}" was not found in the materials library.`, {
        status: 404,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const fileBuffer = fs.readFileSync(targetPath);
    const actualName = path.basename(targetPath);

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': isDownload
          ? `attachment; filename="${encodeURIComponent(actualName)}"`
          : `inline; filename="${encodeURIComponent(actualName)}"`,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: any) {
    return safeErrorResponse(error, 'Error serving PDF document', 500);
  }
}
