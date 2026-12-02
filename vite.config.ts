import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_SHEETS_DIR = path.resolve(__dirname, 'local-sheets');
const SKILL_LIBRARY_FILENAME = '_skill-library.json';
const MAX_BODY_BYTES = 30 * 1024 * 1024; // 30 Mo (fiches avec icônes WebP / fonds)

function sanitizeSlug(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str
    .replace(/[œŒ]/g, 'oe')
    .replace(/[æÆ]/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\.json$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  if (!cleaned || cleaned.startsWith('_')) {
    return `fiche-${Date.now().toString(36)}`;
  }
  return cleaned;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error('Corps de requête trop volumineux.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw.trim().length > 0 ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON invalide dans le corps de la requête.'));
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function localSheetsSyncPlugin(): Plugin {
  return {
    name: 'local-sheets-dev-sync',
    apply: 'serve', // Actif uniquement pendant `vite dev`, jamais bundlé dans `dist/`
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url ?? '').split('?')[0];

        if (!urlPath.startsWith('/api/local-sheets')) {
          next();
          return;
        }

        // GET /api/local-sheets : lit tous les .json de fiches + _skill-library.json
        if (req.method === 'GET' && urlPath === '/api/local-sheets') {
          try {
            let entries: string[] = [];
            try {
              entries = await fs.readdir(LOCAL_SHEETS_DIR);
            } catch {
              sendJson(res, 200, {
                available: true,
                sheets: [],
                savedSkills: [],
              });
              return;
            }

            const jsonFiles = entries
              .filter((name) => name.toLowerCase().endsWith('.json'))
              .sort((a, b) => a.localeCompare(b));

            const sheets: Array<{ filename: string; slug: string; sheet: unknown }> = [];
            let savedSkills: unknown[] = [];

            for (const filename of jsonFiles) {
              const fullPath = path.join(LOCAL_SHEETS_DIR, filename);
              try {
                const content = await fs.readFile(fullPath, 'utf-8');
                const parsed: unknown = JSON.parse(content);

                if (filename === SKILL_LIBRARY_FILENAME) {
                  if (Array.isArray(parsed)) {
                    savedSkills = parsed;
                  } else if (
                    typeof parsed === 'object' &&
                    parsed !== null &&
                    'savedSkills' in parsed &&
                    Array.isArray((parsed as { savedSkills: unknown }).savedSkills)
                  ) {
                    savedSkills = (parsed as { savedSkills: unknown[] }).savedSkills;
                  }
                } else if (!filename.startsWith('_')) {
                  sheets.push({
                    filename,
                    slug: filename.replace(/\.json$/i, ''),
                    sheet: parsed,
                  });
                }
              } catch {
                // Ignore silencieusement un fichier local malformé sans bloquer les autres
              }
            }

            sendJson(res, 200, {
              available: true,
              sheets,
              savedSkills,
            });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Impossible de lire local-sheets/.',
            });
          }
          return;
        }

        // POST /api/local-sheets/save : sauvegarde une fiche dans local-sheets/<slug>.json
        if (req.method === 'POST' && urlPath === '/api/local-sheets/save') {
          try {
            const body = await readJsonBody(req);
            if (typeof body !== 'object' || body === null) {
              sendJson(res, 400, { ok: false, error: 'Payload invalide.' });
              return;
            }

            const payload = body as {
              sheet?: Record<string, unknown>;
              slug?: string;
            };
            const sheet = payload.sheet;
            if (typeof sheet !== 'object' || sheet === null) {
              sendJson(res, 400, {
                ok: false,
                error: 'Champ "sheet" manquant.',
              });
              return;
            }

            const preferredSlug =
              payload.slug ??
              (typeof sheet.characterName === 'string' &&
              sheet.characterName.trim().length > 0
                ? sheet.characterName
                : typeof sheet.sheetTitle === 'string'
                  ? sheet.sheetTitle
                  : 'fiche');

            const safeSlug = sanitizeSlug(preferredSlug);
            const filename = `${safeSlug}.json`;
            const targetPath = path.resolve(LOCAL_SHEETS_DIR, filename);

            // Garde-fou anti path-traversal
            if (!targetPath.startsWith(LOCAL_SHEETS_DIR + path.sep)) {
              sendJson(res, 400, {
                ok: false,
                error: 'Nom de fichier non autorisé.',
              });
              return;
            }

            await fs.mkdir(LOCAL_SHEETS_DIR, { recursive: true });
            await fs.writeFile(
              targetPath,
              `${JSON.stringify(sheet, null, 2)}\n`,
              'utf-8'
            );

            sendJson(res, 200, { ok: true, filename, slug: safeSlug });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Échec de la sauvegarde sur le disque.',
            });
          }
          return;
        }

        // POST /api/local-sheets/library : sauvegarde local-sheets/_skill-library.json
        if (req.method === 'POST' && urlPath === '/api/local-sheets/library') {
          try {
            const body = await readJsonBody(req);
            const savedSkills = Array.isArray(body)
              ? body
              : typeof body === 'object' &&
                  body !== null &&
                  'savedSkills' in body &&
                  Array.isArray((body as { savedSkills: unknown }).savedSkills)
                ? (body as { savedSkills: unknown[] }).savedSkills
                : null;

            if (!savedSkills) {
              sendJson(res, 400, {
                ok: false,
                error: 'Champ "savedSkills" invalide.',
              });
              return;
            }

            await fs.mkdir(LOCAL_SHEETS_DIR, { recursive: true });
            const targetPath = path.join(
              LOCAL_SHEETS_DIR,
              SKILL_LIBRARY_FILENAME
            );
            const filePayload = {
              kind: 'jdr-skill-library',
              version: 1,
              updatedAt: new Date().toISOString(),
              savedSkills,
            };
            await fs.writeFile(
              targetPath,
              `${JSON.stringify(filePayload, null, 2)}\n`,
              'utf-8'
            );

            sendJson(res, 200, {
              ok: true,
              filename: SKILL_LIBRARY_FILENAME,
              count: savedSkills.length,
            });
          } catch (err) {
            sendJson(res, 500, {
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Échec de la sauvegarde de la bibliothèque.',
            });
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), localSheetsSyncPlugin()],
});
