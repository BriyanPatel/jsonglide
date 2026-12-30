import { spawn } from 'node:child_process';
import { win32 } from 'node:path';

// Over SSH a browser would open on the wrong screen, or a text browser would take the terminal.
export function canOpen(env = process.env, platform = process.platform) {
  if (platform === 'darwin' || platform === 'win32') return !env.SSH_CONNECTION;
  return Boolean(env.DISPLAY || env.WAYLAND_DISPLAY);
}

// Windows looks for a bare name in the current folder first, where a downloaded program could be
// waiting. Hence the full path.
export function opener(env = process.env, platform = process.platform) {
  if (platform === 'darwin') return ['open'];
  if (platform === 'win32') return [win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'), 'url.dll,FileProtocolHandler'];
  return ['xdg-open'];
}

// No shell is involved. The address is made by the server and holds only a port and a random token.
export function openBrowser(url, failed) {
  const [command, ...before] = opener();
  // Detached, so that Ctrl+C does not close a browser that was started by this.
  const child = spawn(command, [...before, url], { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', failed);
  child.on('exit', (code) => { if (code) failed(); });
  child.unref();
}
