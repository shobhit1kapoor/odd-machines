import React, {useEffect, useRef, useState} from 'react';
import type {GiftRoom, MachineGift} from './giftWorkshopTypes';
import {MAX_GIFTS, ROOM_CODE} from './giftWorkshopTypes';
import {HolidaySprig} from './HolidayDecor';
import {useOverlayFocusNavigation} from './utils/helper';
import {getPartFootprint} from './levels';
import {drawPartVisual} from './partRenderer';
import {MAJOR_CELL_PX} from './constants';

function MachinePreview({gift, assets}: {gift: MachineGift; assets: Record<string, HTMLImageElement | null>}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    const parts = gift.blueprint.parts.map(p => ({...p, fp: getPartFootprint(p.type, p.variant, p.rotation, p.w, p.h)}));
    const x1 = Math.min(...parts.map(p => p.gx)), y1 = Math.min(...parts.map(p => p.gy));
    const x2 = Math.max(...parts.map(p => p.gx + p.fp.w)), y2 = Math.max(...parts.map(p => p.gy + p.fp.h));
    const scale = Math.min(18, 184 / Math.max(1, x2 - x1), 84 / Math.max(1, y2 - y1));
    ctx.clearRect(0, 0, 220, 112);
    for (const p of parts) {
      ctx.save();
      ctx.translate(110 + (p.gx + p.fp.w / 2 - (x1 + x2) / 2) * scale, 56 + (p.gy + p.fp.h / 2 - (y1 + y2) / 2) * scale);
      ctx.scale(scale / (MAJOR_CELL_PX / 4), scale / (MAJOR_CELL_PX / 4));
      drawPartVisual(ctx, assets, p.type, {variant: p.variant, rotationDeg: p.rotation, footprintW: p.fp.w, footprintH: p.fp.h, reducedMotion: true, renderSize: scale * 4, showWheelStrut: false});
      ctx.restore();
    }
  }, [gift, assets]);
  return <canvas ref={ref} width={440} height={224} className="gift-preview" aria-label={`Gifted machine with ${gift.blueprint.parts.length} parts`} role="img" />;
}

async function api(path: string, options?: RequestInit): Promise<GiftRoom> {
  const response = await fetch(`/api/workshop${path}`, {...options, signal: AbortSignal.timeout(15_000)});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'The workshop is unavailable. Please try again.');
  if (!data.code || !Array.isArray(data.gifts)) throw new Error('The workshop returned an unexpected response. Please try again.');
  return data;
}

export default function GiftWorkshop({initialCode, currentBlueprint, assets, onClose, onLoad}: {
  initialCode: string;
  currentBlueprint: string | null;
  assets: Record<string, HTMLImageElement | null>;
  onClose: () => void;
  onLoad: (gift: MachineGift) => string | null;
}) {
  const modal = useRef<HTMLDivElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLElement>(null);
  const unwrapButtonRef = useRef<HTMLButtonElement | null>(null);
  const generation = useRef(0);
  const requestId = useRef<string | null>(null);
  const [code, setCode] = useState(initialCode);
  const [room, setRoom] = useState<GiftRoom | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [connection, setConnection] = useState('Connecting…');
  const [pendingGift, setPendingGift] = useState<MachineGift | null>(null);
  const [retry, setRetry] = useState(0);
  useOverlayFocusNavigation(modal);

  useEffect(() => {
    if (!pendingGift) return;
    const frame = requestAnimationFrame(() => {
      confirmationRef.current?.scrollIntoView({block: 'nearest'});
      confirmationRef.current?.focus({preventScroll: true});
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingGift]);

  const receive = (next: GiftRoom) => setRoom(previous => !previous || previous.code !== next.code || previous.revision <= next.revision ? next : previous);
  useEffect(() => {
    if (!code) return;
    let active = true;
    let events: EventSource | null = null;
    let poll: ReturnType<typeof setInterval> | undefined;
    setRoom(null); setError(''); setConnection('Connecting…');
    const refresh = () => api(`/rooms/${code}`).then(next => {if (active) receive(next);}).catch(e => {if (active) setError(e.message);});
    void api(`/rooms/${code}`).then(next => {
      if (!active) return;
      receive(next);
      events = new EventSource(`/api/workshop/rooms/${code}/events`);
      events.addEventListener('room', event => {
        if (!active) return;
        try { receive(JSON.parse((event as MessageEvent).data)); setConnection('Live gift updates'); setError(''); }
        catch { setConnection('Use Refresh gifts to update'); }
      });
      events.onopen = () => {if (active) {setConnection('Live gift updates'); if (poll) {clearInterval(poll); poll = undefined;}}};
      events.onerror = () => {
        if (!active) return;
        setConnection('Reconnecting · gifts stay saved');
        if (!poll) poll = setInterval(() => void refresh(), 6000);
      };
    }).catch(e => {if (active) {setError(e.message); setConnection('Not connected');}});
    return () => {active = false; events?.close(); if (poll) clearInterval(poll);};
  }, [code, retry]);
  useEffect(() => () => {generation.current++;}, []);
  useEffect(() => {
    const close = (e: KeyboardEvent) => {if (e.key === 'Escape') {e.preventDefault(); e.stopImmediatePropagation(); onClose();}};
    window.addEventListener('keydown', close, true);
    return () => window.removeEventListener('keydown', close, true);
  }, [onClose]);

  const act = async (task: () => Promise<void>) => {
    if (busy) return;
    const current = ++generation.current;
    setBusy(true); setError(''); setNotice('');
    try {await task();} catch (e) {if (generation.current === current) setError(e instanceof Error ? e.message : 'Please try again.');}
    finally {if (generation.current === current) setBusy(false);}
  };
  const shareUrl = code ? `${window.location.origin}/?room=${encodeURIComponent(code)}` : '';
  const enterRoom = (next: string) => {
    requestId.current = null; setCode(next); setPendingGift(null);
    const url = new URL(window.location.href); url.searchParams.set('room', next);
    window.history.replaceState(null, '', url);
    try {sessionStorage.setItem('odd-machines-gift-room', next);} catch {}
  };
  const join = (e: React.FormEvent) => {
    e.preventDefault();
    let value = joinCode.trim();
    try {if (value.includes('://')) value = new URL(value).searchParams.get('room') ?? '';} catch {}
    if (!ROOM_CODE.test(value)) {setError('Paste a full workshop link or its 16-character room code.'); return;}
    if (value === code) {
      if (room) setNotice('You are already in this workshop.');
      else setRetry(previous => previous + 1);
      return;
    }
    enterRoom(value);
  };
  const copy = () => act(async () => {
    try {await navigator.clipboard.writeText(shareUrl); setNotice('Workshop link copied. Send it to a friend!');}
    catch {linkRef.current?.focus(); linkRef.current?.select(); setNotice('Link selected. Copy it from the field below.');}
  });

  return <div className="gift-backdrop" data-playground-modal="true" onPointerDown={e => e.stopPropagation()}>
    <div ref={modal} role="dialog" aria-modal="true" aria-labelledby="gift-title" tabIndex={-1} className="gift-workshop">
      <header className="gift-heading">
        <div><span className="gift-eyebrow">MAKE SOMETHING · GIVE SOMETHING</span><h2 id="gift-title">Christmas Gift Workshop</h2></div>
        <button type="button" aria-label="Close Gift Workshop" className="gift-close" onClick={onClose}>✕</button>
      </header>
      <HolidaySprig className="gift-sprig" />
      <p className="gift-intro">The best little machines are the ones you share. Invite a friend, wrap a blueprint, and take their creation for a spin.</p>
      <div className="gift-notices" aria-live="polite">
        {error && <p role="alert" className="gift-error">{error}</p>}
        {notice && <p role="status" className="gift-success">{notice}</p>}
      </div>
      {!code ? <section className="gift-welcome">
        <div className="gift-parcel" aria-hidden="true">🎁</div>
        <h3>A workshop for your favorite people.</h3>
        <p>Create a room, then share its link. No account needed.</p>
        <button type="button" className="gift-primary" disabled={busy} onClick={() => void act(async () => {const next = await api('/rooms', {method: 'POST'}); enterRoom(next.code);})}>{busy ? 'Opening workshop…' : 'Create a workshop'}</button>
      </section> : <>
        <section className="gift-invite">
          <div className="gift-invite-top"><span className="gift-status"><i data-live={connection === 'Live gift updates'} />{connection}</span><span>{room?.gifts.length ?? 0}/{MAX_GIFTS} gifts</span></div>
          <label htmlFor="gift-room-link">Your workshop invitation</label>
          <div className="gift-link-row"><input id="gift-room-link" ref={linkRef} value={shareUrl} readOnly onFocus={e => e.currentTarget.select()} /><button type="button" className="gift-secondary" disabled={busy} onClick={() => void copy()}>Copy link</button></div>
          <p>Anyone with this link can see and add machine blueprints.</p>
        </section>
        <div className="gift-shelf-heading"><h3>Under the tree</h3><button type="button" className="gift-text-button" disabled={busy} onClick={() => {if (!room) setRetry(previous => previous + 1); else void act(async () => {receive(await api(`/rooms/${code}`));});}}>Refresh gifts</button></div>
        {room ? <div className="gift-shelf">
          {room.gifts.length ? [...room.gifts].reverse().map((gift, i) => <article className="gift-machine" key={gift.id}>
            <span className="gift-number">GIFT {room.gifts.length - i < 10 ? '0' : ''}{room.gifts.length - i}</span>
            <MachinePreview gift={gift} assets={assets} />
            <h4>{gift.courseName}</h4><p>{gift.blueprint.parts.length} parts · ready to unwrap</p>
            <button type="button" className="gift-secondary" onClick={event => {unwrapButtonRef.current = event.currentTarget; setPendingGift(gift); setError('');}}>Unwrap machine</button>
          </article>) : <div className="gift-empty"><span aria-hidden="true">✧</span><h4>Something wonderful belongs here.</h4><p>Build a machine, open Gift Workshop from the workbench, and wrap the first gift.</p></div>}
        </div> : <p className="gift-empty">{error ? 'Try another invitation below, or create a new workshop.' : 'Looking under the tree…'}</p>}
        <section className="gift-wrap"><div><h3>Wrap your machine</h3><p>{currentBlueprint ? 'Share the blueprint currently on your workbench.' : 'Return to a workbench, build a machine, then open Gift Workshop to share it here.'}</p></div>
          <button type="button" className="gift-primary" disabled={busy || !currentBlueprint || !room || room.gifts.length >= MAX_GIFTS} onClick={() => void act(async () => {
            requestId.current ??= crypto.randomUUID();
            const next = await api(`/rooms/${code}/gifts`, {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': requestId.current}, body: JSON.stringify({blueprint: JSON.parse(currentBlueprint!)})});
            receive(next); requestId.current = null; setNotice('Your machine is wrapped! Everyone in this workshop can unwrap it now.');
          })}>{busy ? 'Wrapping…' : 'Wrap this machine'}</button>
        </section>
        {pendingGift && <section ref={confirmationRef} tabIndex={-1} className="gift-confirm" role="region" aria-label="Confirm gifted machine">
          <h3>Build {pendingGift.courseName}?</h3><p>This opens its original course and replaces that course’s current machine. Your previous machine will be available in Undo.</p>
          <div><button type="button" className="gift-primary" onClick={() => {const message = onLoad(pendingGift); if (message) setError(message);}}>Load into workbench</button><button type="button" className="gift-secondary" onClick={() => {setPendingGift(null); unwrapButtonRef.current?.focus();}}>Keep browsing</button></div>
        </section>}
      </>}
      <form className="gift-join" onSubmit={join}><label htmlFor="gift-join-code">Have an invitation?</label><div className="gift-link-row"><input id="gift-join-code" placeholder="Paste a room link or code" autoComplete="off" spellCheck={false} maxLength={500} value={joinCode} onChange={e => setJoinCode(e.target.value)} /><button className="gift-secondary" type="submit" disabled={busy}>Join room</button></div></form>
      {code && <button type="button" className="gift-text-button" disabled={busy} onClick={() => void act(async () => {const next = await api('/rooms', {method: 'POST'}); enterRoom(next.code);})}>Create a different workshop</button>}
      <footer className="gift-footer">No names, emails, or chat. Only machine blueprints are shared. Room links work for 30 days; stored blueprints may remain until the site owner removes them. Keep your invitation within your circle.<br /><span>Live gift exchange powered by Netlify Server. <a href="/credits.txt" target="_blank" rel="noreferrer" className="underline">Credits</a></span></footer>
    </div>
  </div>;
}
