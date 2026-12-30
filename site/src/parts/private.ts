// A try at breaking the app's policy.

import probe from './_probe.js?raw';

// Asks an empty page with the app's own policy to contact this site, and says what the browser did.
// Only the browser's own report of a broken rule counts as proof. A failed request alone can have other causes.
export default function policy() {
  const button = document.getElementById('send') as HTMLButtonElement, said = document.getElementById('sent')!, wire = document.querySelector('.try-line')!;
  const text = document.getElementById('policy')!.textContent!;
  button.addEventListener('click', () => {
    button.disabled = true;
    const began = performance.now();
    wire.classList.remove('runs');
    void (wire as HTMLElement).offsetWidth;
    wire.classList.add('runs');
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.name = new URL('?letter', location.href).href;
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="${text.replace(/"/g, '&quot;')}"><script>${probe}<\/script>`;
    // The answer is told when the mark on the line has reached the plate.
    const done = (text: string, state: string) => { setTimeout(() => { said.textContent = text; said.dataset.is = state; button.disabled = false; }, Math.max(0, 560 - (performance.now() - began))); removeEventListener('message', hear); clearTimeout(late); frame.remove(); };
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || typeof e.data?.sent !== 'boolean') return;
      if (e.data.sent) done('It went through. Please report this, because it should not.', 'bad');
      else if (e.data.rule === 'connect-src') done("Your browser refused, and named the rule: connect-src, which falls under default-src 'none'. Nothing was sent.", 'good');
      else done('Could not tell. The request failed, but your browser did not say that the policy stopped it.', 'unsure');
    };
    const late = setTimeout(() => done('Could not tell. Your browser gave no answer.', 'unsure'), 4000);
    addEventListener('message', hear);
    document.body.append(frame);
  });
}
