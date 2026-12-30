import { execFileSync } from 'node:child_process';
import { cpus, loadavg, totalmem } from 'node:os';

export const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };
export const spread = (list) => ({ median: middle(list), min: Math.min(...list), max: Math.max(...list), runs: list.length });

const say = (...a) => { try { return execFileSync(a[0], a.slice(1), { encoding: 'utf8' }).trim(); } catch { return ''; } };
export function machine(browser) {
  return {
    date: new Date().toISOString(), cpu: cpus()[0].model, cores: cpus().length, memoryGB: totalmem() / 2 ** 30,
    system: `macOS ${say('sw_vers', '-productVersion')}`, browser: `Google Chrome ${browser}`, load: loadavg().map((n) => Number(n.toFixed(2))),
    power: say('pmset', '-g', 'batt').includes('AC Power') ? 'mains' : 'battery',
  };
}

// Waits until the rest of the machine is quiet: less than `most` of all cores busy for a few seconds.
export async function quiet(most = 0.25, patience = 90) {
  let busy = 1;
  for (let i = 0; i < patience; i += 2) {
    const before = cpus().map((c) => c.times);
    await new Promise((go) => setTimeout(go, 2000));
    const after = cpus().map((c) => c.times);
    let idle = 0, all = 0;
    after.forEach((t, k) => { for (const key in t) { const d = t[key] - before[k][key]; all += d; if (key === 'idle') idle += d; } });
    busy = 1 - idle / all;
    if (busy < most) break;
  }
  return Number(busy.toFixed(3));
}

// What can spoil a run from outside: the lid, sleep, the charger, and a person at the keyboard.
export const outside = () => ({
  power: say('pmset', '-g', 'batt').includes('AC Power') ? 'mains' : 'battery',
  slept: say('sysctl', '-n', 'kern.sleeptime').match(/sec = (\d+)/)?.[1] ?? '',
  idle: Number(say('ioreg', '-c', 'IOHIDSystem').match(/"HIDIdleTime" = (\d+)/)?.[1] ?? 1e18) / 1e9,
});
// Waits until nobody has touched the keyboard or the mouse for a while.
export async function alone(seconds = 60) {
  while (outside().idle < seconds) await new Promise((go) => setTimeout(go, 5000));
}
// Why a run between two moments does not count, or nothing.
export const spoilt = (before, after, seconds) => (after.slept !== before.slept ? 'the Mac slept' : after.power !== before.power ? 'the charger was plugged in or out' : after.idle < seconds ? 'somebody used the Mac' : '');
