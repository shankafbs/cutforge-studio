import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { buildLocalMediaUrl } from './mediaServer';

export type StartupBehavior = 'ask' | 'auto_resume' | 'new';
export type AppThemeId = 'standart' | 'gece' | 'gunduz' | 'premiere' | 'capcut' | 'davinci';

const VALID_THEMES: AppThemeId[] = ['standart', 'gece', 'gunduz', 'premiere', 'capcut', 'davinci'];

export interface AppPreferences {
  startupBehavior: StartupBehavior;
  theme?: AppThemeId;
}

export interface AutoSessionMeta {
  projectName: string;
  savedAt: string;
  clipCount: number;
  assetCount: number;
  projectFilePath?: string | null;
}

function getSessionFilePath(): string {
  return path.join(app.getPath('userData'), 'last_session.cforge');
}

function getSessionMetaPath(): string {
  return path.join(app.getPath('userData'), 'last_session_meta.json');
}

function getPreferencesPath(): string {
  return path.join(app.getPath('userData'), 'preferences.json');
}

export function getAppPreferences(): AppPreferences {
  const prefPath = getPreferencesPath();
  try {
    if (fs.existsSync(prefPath)) {
      const parsed = JSON.parse(fs.readFileSync(prefPath, 'utf-8'));
      const startupBehavior: StartupBehavior =
        parsed?.startupBehavior === 'auto_resume' || parsed?.startupBehavior === 'new' || parsed?.startupBehavior === 'ask'
          ? parsed.startupBehavior
          : 'ask';
      const theme: AppThemeId = VALID_THEMES.includes(parsed?.theme) ? parsed.theme : 'standart';
      return { startupBehavior, theme };
    }
  } catch {
    // ignore malformed preferences
  }
  return { startupBehavior: 'ask', theme: 'standart' };
}

export function saveAppPreferences(partial: Partial<AppPreferences>): AppPreferences {
  const next: AppPreferences = {
    ...getAppPreferences(),
    ...partial,
  };
  const prefPath = getPreferencesPath();
  fs.mkdirSync(path.dirname(prefPath), { recursive: true });
  fs.writeFileSync(prefPath, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function saveAutoSession(
  content: string,
  meta: Omit<AutoSessionMeta, 'savedAt'>
): AutoSessionMeta {
  const sessionPath = getSessionFilePath();
  const metaPath = getSessionMetaPath();
  fs.mkdirSync(path.dirname(sessionPath), { recursive: true });

  const fullMeta: AutoSessionMeta = {
    projectName: meta.projectName || 'Adsız Proje',
    clipCount: Number(meta.clipCount || 0),
    assetCount: Number(meta.assetCount || 0),
    projectFilePath: meta.projectFilePath || null,
    savedAt: new Date().toISOString(),
  };

  const tmpSession = `${sessionPath}.tmp`;
  fs.writeFileSync(tmpSession, content, 'utf-8');
  fs.renameSync(tmpSession, sessionPath);

  const tmpMeta = `${metaPath}.tmp`;
  fs.writeFileSync(tmpMeta, JSON.stringify(fullMeta, null, 2), 'utf-8');
  fs.renameSync(tmpMeta, metaPath);

  return fullMeta;
}

export function loadLastSession(): { meta: AutoSessionMeta; content: string } | null {
  const sessionPath = getSessionFilePath();
  const metaPath = getSessionMetaPath();
  if (!fs.existsSync(sessionPath)) return null;

  try {
    let raw = fs.readFileSync(sessionPath, 'utf-8');
    // Re-bind all media asset URLs to the current live local HTTP/1.1 media server session!
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.mediaAssets)) {
        for (const asset of parsed.mediaAssets) {
          if (asset && typeof asset.filePath === 'string' && fs.existsSync(asset.filePath)) {
            asset.url = buildLocalMediaUrl(asset.filePath);
          }
        }
        raw = JSON.stringify(parsed);
      }
    } catch {
      // keep raw
    }

    let meta: AutoSessionMeta = {
      projectName: 'Son Proje',
      savedAt: new Date().toISOString(),
      clipCount: 0,
      assetCount: 0,
    };
    if (fs.existsSync(metaPath)) {
      meta = { ...meta, ...JSON.parse(fs.readFileSync(metaPath, 'utf-8')) };
    }
    return { meta, content: raw };
  } catch {
    return null;
  }
}

export function clearLastSession(): boolean {
  try {
    const s = getSessionFilePath();
    const m = getSessionMetaPath();
    if (fs.existsSync(s)) fs.unlinkSync(s);
    if (fs.existsSync(m)) fs.unlinkSync(m);
  } catch {
    // ignore
  }
  return true;
}
