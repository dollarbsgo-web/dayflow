/** Hands a generated file to the person. Throws when it couldn't, so callers never report a false success. */
export async function saveFile(filename: string, data: Blob): Promise<void> {
  const claude = (window as any).claude;
  if (claude?.use) {
    const downloads = await Promise.race([claude.use('downloads'), new Promise((r) => setTimeout(() => r(null), 8000))]) as any;
    if (!downloads) throw new Error('downloads-unavailable');
    await downloads.save({ filename, data });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const inPreviewFrame = () => !!(window as any).claude?.use;

let audio: AudioContext | null = null;
/** Browsers only allow sound after a tap, so this runs on the first one. */
export const unlockAudio = () => { try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no audio here */ } };
export function chime() {
  if (!audio || audio.state !== 'running') return;
  [660, 880, 1100].forEach((f, i) => {
    const o = audio!.createOscillator(), g = audio!.createGain(), t = audio!.currentTime + i * 0.16;
    o.frequency.value = f; o.type = 'sine';
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g).connect(audio!.destination); o.start(t); o.stop(t + 0.75);
  });
}
export const canNotify = () => typeof Notification !== 'undefined' && !inPreviewFrame();
export const permission = (): 'granted' | 'denied' | 'default' | 'unsupported' => (canNotify() ? Notification.permission : 'unsupported');
export const askPermission = async () => (canNotify() ? Notification.requestPermission() : 'unsupported');
export async function systemNotify(title: string, body: string, tag: string) {
  if (permission() !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, tag, icon: './icon-192.png', badge: './icon-192.png' });
    else new Notification(title, { body, tag });
  } catch (e) { console.warn('Notification could not be shown', e); }
}
export function shrinkImage(file: File, size = 192): Promise<string> {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'), s = Math.min(img.width, img.height);
      c.width = c.height = size;
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('Not an image')); };
    img.src = url;
  });
}
