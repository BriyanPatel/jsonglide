// Runs inside an empty, sandboxed frame that has the app's policy. The address to try is the frame's name.
const rule = new Promise((go) => { addEventListener('securitypolicyviolation', (e) => go(e.effectiveDirective)); setTimeout(go, 1500, ''); });
fetch(name).then(() => true, () => false).then(async (sent) => parent.postMessage({ sent, rule: sent ? '' : await rule }, '*'));
