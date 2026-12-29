import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function detectLanIp() {
  const override = process.env.DEV_LAN_IP?.trim();
  if (override) return override;

  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(nets)) {
    if (!list) continue;
    const lower = name.toLowerCase();
    const isVirtual =
      lower.includes('wsl') ||
      lower.includes('vethernet') ||
      lower.includes('docker') ||
      lower.includes('hyper-v') ||
      lower.includes('virtualbox') ||
      lower.includes('vmware') ||
      lower.includes('loopback');
    for (const info of list) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      const priority = isVirtual ? 3 : lower.includes('wi-fi') || lower.includes('wlan') ? 0 : 1;
      candidates.push({ address: info.address, priority, name });
    }
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.address ?? 'localhost';
}

const lanIp = detectLanIp();
const isWin = process.platform === 'win32';
const npmExecPath = process.env.npm_execpath;
const isJsPnpm = Boolean(npmExecPath && /\.(c|m)?js$/i.test(npmExecPath));
const extraArgs = new Set(process.argv.slice(2));
const skipMobile = extraArgs.has('--no-mobile');
const androidMode = extraArgs.has('--android');

const apiUrlLan = `http://${lanIp}:8080`;
const viewerUrlLan = `http://${lanIp}:3000/embed/map?region=fi-hsl`;

console.log('');
console.log('==============================================================');
console.log('  Interscope Unified Dev Server');
console.log(`  PC Web        : http://localhost:3000`);
console.log(`  LAN Web       : http://${lanIp}:3000`);
console.log(`  Backend API   : ${apiUrlLan}`);
if (!skipMobile) {
  console.log(`  Mobile Mode   : ${androidMode ? 'Android Emulator (10.0.2.2)' : `Expo LAN (${lanIp})`}`);
}
console.log('  Press Ctrl+C to stop all services cleanly.');
console.log('==============================================================');
console.log('');

const children = [];
let shuttingDown = false;

function killChildTree(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (isWin && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      child.kill('SIGTERM');
    } catch {}
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('\n[dev:all] Stopping all services...');
  for (const child of children) killChildTree(child);
  setTimeout(() => process.exit(code), 350);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

function startService(name, args, envExtra = {}) {
  const cmd = isJsPnpm ? process.execPath : 'pnpm';
  const finalArgs = isJsPnpm ? [npmExecPath, ...args] : args;
  const child = spawn(cmd, finalArgs, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: !isJsPnpm && isWin,
    env: {
      ...process.env,
      ...envExtra,
    },
  });
  child.on('exit', (code) => {
    if (!shuttingDown && code && code !== 0) {
      console.error(`[dev:all] ${name} exited with code ${code}`);
    }
  });
  children.push(child);
  return child;
}

// 1. Backend API + Realtime WebSocket (bound to all interfaces so LAN phones can connect)
startService('backend', ['--filter', '@interscope/backend', 'dev'], {
  HOST: '0.0.0.0',
  PORT: '8080',
  CORS_ORIGIN: '*',
});

// 2. Web Portal + 3D Map Viewer (bound to 0.0.0.0; runtimeUrls auto-rewrites localhost -> LAN IP on phones)
startService('web', ['--filter', '@interscope/web', 'dev'], {
  HOST: '0.0.0.0',
});

// 3. Mobile App (Expo Dev Server + QR code for Expo Go or Android Emulator)
if (!skipMobile) {
  const mobileHost = androidMode ? '10.0.2.2' : lanIp;
  startService(
    'mobile',
    ['--filter', '@interscope/mobile', androidMode ? 'android' : 'start'],
    {
      EXPO_PUBLIC_API_URL: `http://${mobileHost}:8080`,
      EXPO_PUBLIC_VIEWER_URL: `http://${mobileHost}:3000/embed/map?region=fi-hsl`,
      REACT_NATIVE_PACKAGER_HOSTNAME: androidMode ? '127.0.0.1' : lanIp,
    },
  );
}
