import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CameraIcon, ImagePlusIcon, Loader2Icon, XIcon } from 'lucide-react';

type Props = { title: string; description: string; onClose: () => void; onComplete: (file: File) => Promise<void> | void };

export function ImageCropDialog({ title, description, onClose, onComplete }: Props) {
  const [source, setSource] = useState('');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const box = 280;
  useEffect(() => () => { if (source) URL.revokeObjectURL(source); }, [source]);
  const dims = useMemo(() => {
    if (!size.width || !size.height) return { width: box, height: box };
    const scale = Math.max(box / size.width, box / size.height) * zoom;
    return { width: size.width * scale, height: size.height * scale };
  }, [size, zoom]);
  const choose = (file?: File) => {
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setError('Choose a JPG, PNG, or WebP image.');
    if (file.size > 5 * 1024 * 1024) return setError('The image must be 5 MB or smaller.');
    setSource(URL.createObjectURL(file)); setSize({ width: 0, height: 0 }); setZoom(1); setOffset({ x: 0, y: 0 });
  };
  const save = async () => {
    if (!image.current || !size.width || !size.height) return;
    setSaving(true); setError('');
    try {
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 512;
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Your browser could not prepare this image.');
      const left = (box - dims.width) / 2 + offset.x, top = (box - dims.height) / 2 + offset.y;
      const scale = dims.width / size.width;
      const sx = Math.max(0, Math.min(size.width - box / scale, -left / scale));
      const sy = Math.max(0, Math.min(size.height - box / scale, -top / scale));
      const side = Math.min(size.width - sx, size.height - sy, box / scale);
      ctx.drawImage(image.current, sx, sy, side, side, 0, 0, 512, 512);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Could not crop this image.')), 'image/jpeg', 0.9));
      await onComplete(new File([blob], 'cropped-image.jpg', { type: 'image/jpeg' })); onClose();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save this image.'); }
    finally { setSaving(false); }
  };
  const down = (e: React.PointerEvent<HTMLDivElement>) => { if (!source) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }); };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const mx = Math.max(0, (dims.width - box) / 2), my = Math.max(0, (dims.height - box) / 2);
    setOffset({ x: Math.max(-mx, Math.min(mx, drag.ox + e.clientX - drag.x)), y: Math.max(-my, Math.min(my, drag.oy + e.clientY - drag.y)) });
  };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-label={title}>
    <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
      <div className="mb-5 flex items-start justify-between gap-4"><div><h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">{title}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p></div><button type="button" onClick={onClose} aria-label="Close" className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><XIcon className="h-5 w-5" /></button></div>
      {!source ? <div className="rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center dark:border-slate-700"><ImagePlusIcon className="mx-auto mb-3 h-9 w-9 text-brand-600" /><p className="font-semibold text-slate-800 dark:text-slate-100">Choose an image</p><p className="mt-1 text-xs text-slate-500">JPG, PNG or WebP · up to 5 MB</p><div className="mt-5 flex flex-wrap justify-center gap-2"><button type="button" onClick={() => input.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white"><ImagePlusIcon className="h-4 w-4" /> Browse files</button><button type="button" onClick={() => { if (input.current) { input.current.setAttribute('capture', 'user'); input.current.click(); input.current.removeAttribute('capture'); } }} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"><CameraIcon className="h-4 w-4" /> Use camera</button></div></div> :
      <div className="flex flex-col items-center"><div className="relative touch-none overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-800" style={{ width: box, height: box, maxWidth: '100%' }} onPointerDown={down} onPointerMove={move} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}><img ref={image} src={source} alt="Crop preview" draggable={false} onLoad={e => setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })} className="pointer-events-none absolute max-w-none select-none" style={{ width: dims.width, height: dims.height, left: (box - dims.width) / 2 + offset.x, top: (box - dims.height) / 2 + offset.y }} /><div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-inset ring-white/80" /></div><p className="mt-3 text-xs text-slate-500">Drag to reposition, then adjust the zoom.</p><label className="mt-4 w-full max-w-xs text-sm font-semibold text-slate-700 dark:text-slate-200">Zoom<input type="range" min="1" max="3" step="0.01" value={zoom} onChange={e => { setZoom(Number(e.target.value)); setOffset({ x: 0, y: 0 }); }} className="mt-2 w-full accent-brand-600" /></label><button type="button" onClick={() => input.current?.click()} className="mt-3 text-sm font-semibold text-brand-600">Choose a different image</button></div>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => { choose(e.target.files?.[0]); e.currentTarget.value = ''; }} />
      {error && <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button><button type="button" onClick={save} disabled={!source || !size.width || saving} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving && <Loader2Icon className="h-4 w-4 animate-spin" />}{saving ? 'Saving…' : 'Crop and save'}</button></div>
    </div>
  </div>;
}
