import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let server: http.Server | null = null;
let serverPort = 0;
const sessionToken = crypto.randomBytes(18).toString('hex');

export function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.ogv': 'video/ogg',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
    '.opus': 'audio/opus',
    '.wma': 'audio/x-ms-wma',
    '.aiff': 'audio/aiff',
    '.aif': 'audio/aiff',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
  };
  return map[ext] || 'application/octet-stream';
}

export function buildLocalMediaUrl(filePath: string): string {
  if (serverPort > 0) {
    return `http://127.0.0.1:${serverPort}/media?token=${sessionToken}&path=${encodeURIComponent(filePath)}`;
  }
  return `cutforge-media://local?path=${encodeURIComponent(filePath)}`;
}

export function startLocalMediaServer(): Promise<number> {
  if (server && serverPort > 0) return Promise.resolve(serverPort);

  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const corsHeaders: Record<string, string> = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, Origin, Accept, Content-Type',
        'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length, Content-Type',
      };

      if (req.method === 'OPTIONS') {
        res.writeHead(204, corsHeaders);
        res.end();
        return;
      }

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, corsHeaders);
        res.end('Method Not Allowed');
        return;
      }

      let urlObj: URL;
      try {
        urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      } catch {
        res.writeHead(400, corsHeaders);
        res.end('Bad Request');
        return;
      }

      if (urlObj.pathname !== '/media' || urlObj.searchParams.get('token') !== sessionToken) {
        res.writeHead(403, corsHeaders);
        res.end('Forbidden');
        return;
      }

      const filePath = urlObj.searchParams.get('path');
      if (!filePath || !fs.existsSync(filePath)) {
        res.writeHead(404, corsHeaders);
        res.end('Not Found');
        return;
      }

      let stat: fs.Stats;
      try {
        stat = fs.statSync(filePath);
        if (!stat.isFile()) {
          res.writeHead(404, corsHeaders);
          res.end('Not a File');
          return;
        }
      } catch {
        res.writeHead(404, corsHeaders);
        res.end('Not Found');
        return;
      }

      const total = stat.size;
      const mime = getMimeType(filePath);
      const rangeHeader = req.headers.range;
      const isHead = req.method === 'HEAD';

      if (rangeHeader && total > 0) {
        // Parse RFC 7233 ranges: bytes=start-end, bytes=start-, bytes=-suffix
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (!match) {
          res.writeHead(416, { ...corsHeaders, 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }

        let start: number;
        let end: number;

        if (match[1] === '' && match[2] !== '') {
          // Suffix range: last N bytes (critical for MP4 moov atom at EOF!)
          const suffixLen = parseInt(match[2], 10);
          start = Math.max(0, total - suffixLen);
          end = total - 1;
        } else {
          start = match[1] ? parseInt(match[1], 10) : 0;
          end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
        }

        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
          res.writeHead(416, { ...corsHeaders, 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }

        const chunkSize = end - start + 1;
        res.writeHead(206, {
          ...corsHeaders,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': mime,
        });

        if (isHead) {
          res.end();
          return;
        }

        const stream = fs.createReadStream(filePath, { start, end, highWaterMark: 256 * 1024 });
        const cleanup = () => {
          if (!stream.destroyed) stream.destroy();
        };
        res.on('close', cleanup);
        res.on('error', cleanup);
        stream.on('error', () => {
          if (!res.headersSent) res.writeHead(500, corsHeaders);
          res.end();
        });
        stream.pipe(res);
        return;
      }

      res.writeHead(200, {
        ...corsHeaders,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(total),
        'Content-Type': mime,
      });

      if (isHead) {
        res.end();
        return;
      }

      const stream = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
      const cleanup = () => {
        if (!stream.destroyed) stream.destroy();
      };
      res.on('close', cleanup);
      res.on('error', cleanup);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500, corsHeaders);
        res.end();
      });
      stream.pipe(res);
    });

    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        server = srv;
        serverPort = addr.port;
        resolve(serverPort);
      } else {
        reject(new Error('Failed to bind local media server'));
      }
    });
  });
}

export function stopLocalMediaServer() {
  if (server) {
    server.close();
    server = null;
    serverPort = 0;
  }
}
