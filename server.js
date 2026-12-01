import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import scheduleHandler from './api/schedule.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json());

// API routes
app.all('/api/schedule', (req, res) => scheduleHandler(req, res));

app.get('/api/firebase-config', (req, res) => {
  res.json({
    apiKey: process.env.FIREBASE_API_KEY || '',
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
    projectId: process.env.FIREBASE_PROJECT_ID || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.FIREBASE_APP_ID || ''
  });
});

// Block direct static access to server/config files
const blockedFiles = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/vercel.json',
  '/.env',
  '/.env.example'
]);

app.use((req, res, next) => {
  if (blockedFiles.has(req.path) || req.path.startsWith('/api/') || req.path.startsWith('/.')) {
    return res.status(404).end();
  }
  next();
});

// Headers matching vercel.json
app.get(['/OneSignalSDKWorker.js', '/OneSignalSDKUpdaterWorker.js'], (req, res, next) => {
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  next();
});

app.get('/manifest.json', (req, res, next) => {
  res.setHeader('Content-Type', 'application/manifest+json');
  next();
});

app.use(express.static(__dirname));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Odak server running at http://${HOST}:${PORT}`);
});
