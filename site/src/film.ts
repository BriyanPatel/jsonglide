// The film opens in a dialog. The video is loaded when someone asks for it and rests when the dialog is closed.
export function film() {
  const box = document.getElementById('film') as HTMLDialogElement, video = box.querySelector('video')!;
  if (!box.dataset.ready) {
    box.dataset.ready = 'yes';
    // Safari gives a button no focus when it is clicked, so the way back is said here.
    box.addEventListener('close', () => { video.pause(); document.getElementById('watch')!.focus({ preventScroll: true }); });
    // A click beside the film closes it too.
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    document.getElementById('film-close')!.addEventListener('click', () => box.close());
  }
  box.showModal();
  video.play().catch(() => { /* the controls are there */ });
}
