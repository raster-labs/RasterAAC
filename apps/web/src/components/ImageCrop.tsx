import { useEffect, useRef, useState } from 'react';
import { cropRectangle, decodeLocalImage, encodeCrop, type DecodedImage } from '../data/image-processing';
import { Field, Toggle } from './common';

export function ImageCrop({ source, onConfirm, onCancel }: { source: Blob; onConfirm: (image: Blob) => Promise<void>; onCancel: () => void }) {
  const [image, setImage] = useState<DecodedImage>(); const [zoom, setZoom] = useState(1);
  const [horizontal, setHorizontal] = useState(0); const [vertical, setVertical] = useState(0);
  const [format, setFormat] = useState<'image/png' | 'image/jpeg'>('image/png');
  const [keepGif, setKeepGif] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const preview = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; horizontal: number; vertical: number } | undefined>(undefined);
  useEffect(() => {
    let active = true; let decoded: DecodedImage | undefined;
    setImage(undefined); setError(''); setZoom(1); setHorizontal(0); setVertical(0); setKeepGif(false);
    decodeLocalImage(source).then(result => { decoded = result; if (active) { setImage(result); setFormat(result.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png'); } else result.dispose(); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'This image could not be opened.'); });
    return () => { active = false; decoded?.dispose(); };
  }, [source]);
  useEffect(() => {
    if (!image || !preview.current) return;
    const canvas = preview.current; const context = canvas.getContext('2d'); if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const rect = cropRectangle(image.width, image.height, zoom, horizontal, vertical);
    if (keepGif) {
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
      context.drawImage(image.source, (canvas.width - image.width * scale) / 2, (canvas.height - image.height * scale) / 2, image.width * scale, image.height * scale);
    } else context.drawImage(image.source, rect.x, rect.y, rect.width, rect.height, 0, 0, canvas.width, canvas.height);
  }, [image, zoom, horizontal, vertical, keepGif]);
  const ready = !!image && !busy;
  return <section aria-label="Crop picture" style={{ border: '1px solid var(--border)', padding: 16, borderRadius: 12, margin: '16px 0' }}>
    <h3>Choose the picture area</h3><p>Drag the preview, or use the position controls. Cropping creates a still picture up to 1024 pixels wide.</p>
    {error && <p role="alert" className="notice">{error}</p>}
    {!image && !error && <p role="status">Checking and opening your picture…</p>}
    {image && <>
      <canvas ref={preview} width={320} height={320} aria-label="Selected picture crop preview" style={{ display: 'block', width: 'min(100%, 320px)', aspectRatio: '1', margin: '0 auto 16px', borderRadius: 8, border: '1px solid var(--border)', background: '#f2f2f2', touchAction: 'none', cursor: keepGif ? 'default' : 'grab' }}
        onPointerDown={event => { if (keepGif || busy) return; event.currentTarget.setPointerCapture(event.pointerId); drag.current = { x: event.clientX, y: event.clientY, horizontal, vertical }; }}
        onPointerMove={event => {
          if (!drag.current || keepGif || busy) return;
          const rect = cropRectangle(image.width, image.height, zoom, horizontal, vertical); const pixels = event.currentTarget.getBoundingClientRect().width;
          const position = (start: number, delta: number, available: number) => available > 0 ? Math.max(-1, Math.min(1, start - 2 * delta * rect.width / pixels / available)) : 0;
          setHorizontal(position(drag.current.horizontal, event.clientX - drag.current.x, image.width - rect.width));
          setVertical(position(drag.current.vertical, event.clientY - drag.current.y, image.height - rect.height));
        }} onPointerUp={() => { drag.current = undefined; }} onPointerCancel={() => { drag.current = undefined; }}/>
      {image.mime === 'image/gif' && <Toggle label="Keep original GIF animation" hint="Keeps the complete original file without cropping. The preview above shows one frame." value={keepGif} onChange={setKeepGif}/>}
      {!keepGif && <><Field label={`Zoom · ${zoom.toFixed(1)}×`}><input type="range" min={1} max={5} step={.05} value={zoom} disabled={busy} onChange={event => setZoom(Number(event.target.value))}/></Field>
        <Field label="Horizontal position"><input type="range" min={-1} max={1} step={.01} value={horizontal} disabled={busy} onChange={event => setHorizontal(Number(event.target.value))}/></Field>
        <Field label="Vertical position"><input type="range" min={-1} max={1} step={.01} value={vertical} disabled={busy} onChange={event => setVertical(Number(event.target.value))}/></Field>
        <Field label="Saved picture format"><select value={format} disabled={busy} onChange={event => setFormat(event.target.value as typeof format)}><option value="image/png">PNG · preserve transparency</option><option value="image/jpeg">JPEG · smaller photograph, white background</option></select></Field>
        {image.mime === 'image/gif' && <p className="notice">The cropped picture will be a still frame. Enable “Keep original GIF animation” to retain movement.</p>}
        <button disabled={busy} onClick={() => { setZoom(1); setHorizontal(0); setVertical(0); }}>Reset crop</button></>}
    </>}
    <div className="button-row"><button disabled={busy} onClick={onCancel}>Cancel picture</button><button className="primary" disabled={!ready} onClick={async () => {
      if (!image) return; setBusy(true); setError('');
      try { const blob = keepGif ? source.slice(0, source.size, 'image/gif') : await encodeCrop(image, cropRectangle(image.width, image.height, zoom, horizontal, vertical), format); await onConfirm(blob); }
      catch (reason) { setError(reason instanceof Error ? reason.message : 'The picture could not be saved.'); } finally { setBusy(false); }
    }}>{busy ? 'Saving picture…' : keepGif ? 'Use original GIF' : 'Use cropped picture'}</button></div>
  </section>;
}
