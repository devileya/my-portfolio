import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type MouseEvent, type WheelEvent } from 'react';
import { jobsApi } from '../../lib/api';
import { PORTAL_LABEL, type Portal } from '../../lib/jobs-types';

const SPECIAL = new Set(['Enter', 'Backspace', 'Tab', 'Escape', 'Delete', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End']);

// The worker's Chrome tab, streamed as JPEGs, with clicks and typing relayed
// back: sign in or clear a CAPTCHA from this device.
export default function RemoteBrowser({ portal, onClose }: { portal: Portal; onClose: () => void }) {
  const [active, setActive] = useState(false);
  const [seen, setSeen] = useState(false);
  const [url, setUrl] = useState('');
  const [src, setSrc] = useState('');
  const img = useRef<HTMLImageElement>(null);
  const typing = useRef<HTMLTextAreaElement>(null);
  const alive = useRef(true);

  // Is a sign-in tab open on the worker? It takes a few seconds to appear.
  useEffect(() => {
    alive.current = true;
    const poll = () =>
      jobsApi
        .remoteState(portal)
        .then((s) => {
          if (!alive.current) return;
          setActive(s.active);
          setUrl(s.url);
          if (s.active) setSeen(true);
        })
        .catch(() => {});
    poll();
    const t = setInterval(poll, 3000);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [portal]);

  // Frame loop: the next frame is requested once the last one has loaded.
  useEffect(() => {
    if (active) setSrc(jobsApi.remoteFrameUrl(portal));
  }, [active, portal]);
  const next = (delay: number) => setTimeout(() => alive.current && active && setSrc(jobsApi.remoteFrameUrl(portal)), delay);

  function send(ev: Parameters<typeof jobsApi.remoteInput>[1]) {
    jobsApi.remoteInput(portal, ev).catch(() => {});
  }
  function point(e: MouseEvent | WheelEvent) {
    const el = img.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * el.naturalWidth) / r.width, y: ((e.clientY - r.top) * el.naturalHeight) / r.height };
  }
  function click(e: MouseEvent) {
    const p = point(e);
    if (p) send({ type: 'click', ...p });
    typing.current?.focus();
  }
  function wheel(e: WheelEvent) {
    const p = point(e);
    if (p) send({ type: 'scroll', ...p, dy: e.deltaY });
  }
  function key(e: KeyboardEvent) {
    if (SPECIAL.has(e.key)) {
      e.preventDefault();
      send({ type: 'key', key: e.key });
    }
  }
  function paste(e: ClipboardEvent) {
    const text = e.clipboardData.getData('text');
    if (text) {
      e.preventDefault();
      send({ type: 'text', text });
    }
  }

  return (
    <div className="job-remote">
      <div className="job-remote-bar">
        <strong>{PORTAL_LABEL[portal]} on the worker</strong>
        <span className="adm-muted job-remote-url">{url}</span>
        <button type="button" className="adm-btn adm-btn--ghost" onClick={onClose}>
          Close
        </button>
      </div>
      {!active && !seen && <p className="adm-muted">Waiting for the worker to open Chrome… (a few seconds)</p>}
      {!active && seen && <p className="adm-muted">The sign-in window has closed. If you finished signing in, the account will show as connected shortly.</p>}
      {active && src && (
        <>
          <img
            ref={img}
            src={src}
            alt="The worker's browser"
            className="job-remote-frame"
            onClick={click}
            onWheel={wheel}
            onLoad={() => next(250)}
            onError={() => next(1500)}
            draggable={false}
          />
          <textarea
            ref={typing}
            className="job-remote-input"
            aria-label="Type into the remote page"
            placeholder="Click the page, then type here (paste works too)"
            rows={1}
            value=""
            onChange={(e) => {
              if (e.target.value) send({ type: 'text', text: e.target.value });
            }}
            onKeyDown={key}
            onPaste={paste}
          />
        </>
      )}
    </div>
  );
}
