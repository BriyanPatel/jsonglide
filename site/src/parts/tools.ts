// The line for the terminal can be copied.
export default function tools(part: HTMLElement) {
  part.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy!); b.textContent = 'Copied'; } catch { b.textContent = 'Select the text to copy it'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1800);
  }));
}
