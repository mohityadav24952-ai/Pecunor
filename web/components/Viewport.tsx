"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";

const MOST = 5;
type View = { x: number; y: number; k: number };
const WHOLE: View = { x: 0, y: 0, k: 1 };

type Props = {
  width: number;
  height: number;
  /** Largest height on screen. A small drawing never grows to this size. */
  tall?: number;
  label: string;
  className?: string;
  children: ReactNode;
};

/** A drawing that can be zoomed and moved. `buttons` stand in the bar under the drawing. */
export function useViewport({ width, height, tall = 540, label, className = "", children }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [view, setView] = useState(WHOLE);

  const keepInside = ({ x, y, k }: View): View => ({
    k,
    x: Math.min(Math.max(x, 0), width - width / k),
    y: Math.min(Math.max(y, 0), height - height / k),
  });
  /** The point (px, py) of the drawing, in shares of what is visible, stays where it is. */
  const zoom = (by: number, px = 0.5, py = 0.5) =>
    setView((v) => {
      const k = Math.min(Math.max(v.k * by, 1), MOST);
      return keepInside({ k, x: v.x + px * (width / v.k - width / k), y: v.y + py * (height / v.k - height / k) });
    });
  const move = (dx: number, dy: number) => setView((v) => keepInside({ ...v, x: v.x + dx, y: v.y + dy }));

  // Ctrl and wheel, or two fingers on a touchpad. The plain wheel still scrolls the page.
  const onWheel = useRef<(e: WheelEvent) => void>(undefined);
  useEffect(() => {
    onWheel.current = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const box = svg.current!.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
    };
  });
  useEffect(() => {
    const element = svg.current;
    const listen = (e: WheelEvent) => onWheel.current?.(e);
    element?.addEventListener("wheel", listen, { passive: false });
    return () => element?.removeEventListener("wheel", listen);
  }, []);

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const from = drag.current;
    if (!from) return;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    if (!from.moved && Math.hypot(dx, dy) < 5) return;
    // From now on the drawing owns the pointer, so the end of the drag is not a click on a payment.
    if (!from.moved) e.currentTarget.setPointerCapture(e.pointerId);
    const box = e.currentTarget.getBoundingClientRect();
    const scale = Math.max(width / view.k / box.width, height / view.k / box.height);
    move(-dx * scale, -dy * scale);
    drag.current = { x: e.clientX, y: e.clientY, moved: true };
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = 60 / view.k;
    const keys: Record<string, () => void> = { "+": () => zoom(1.4), "=": () => zoom(1.4), "-": () => zoom(1 / 1.4), "0": () => setView(WHOLE) };
    if (view.k > 1)
      Object.assign(keys, { ArrowLeft: () => move(-step, 0), ArrowRight: () => move(step, 0), ArrowUp: () => move(0, -step), ArrowDown: () => move(0, step) });
    const action = e.ctrlKey || e.metaKey ? undefined : keys[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  };

  return {
    drawing: (
      <div className={`trail${view.k > 1 ? " zoomed" : ""} ${className}`} tabIndex={0} role="group" onKeyDown={onKeyDown}
        aria-label="Money trail. Plus and minus zoom, the arrow keys move the drawing.">
        <svg ref={svg} viewBox={`${view.x} ${view.y} ${width / view.k} ${height / view.k}`} role="img" aria-label={label}
          style={{ "--least": `${width * 0.44}px`, aspectRatio: `${width} / ${height}`, maxHeight: Math.min(height * 1.3, tall) } as CSSProperties}
          onPointerDown={(e) => { if (view.k > 1) drag.current = { x: e.clientX, y: e.clientY, moved: false }; }}
          onPointerMove={onPointerMove} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
          {children}
        </svg>
      </div>
    ),
    buttons: (
      <div className="zoom" role="group" aria-label="Zoom">
        <button aria-label="Zoom out" disabled={view.k === 1} onClick={() => zoom(1 / 1.4)}>−</button>
        <button aria-label="Zoom in" disabled={view.k === MOST} onClick={() => zoom(1.4)}>+</button>
        <button disabled={view.k === 1} onClick={() => setView(WHOLE)}>Fit</button>
      </div>
    ),
  };
}
