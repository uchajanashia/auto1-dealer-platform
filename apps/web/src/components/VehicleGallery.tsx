"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { LocalizedContent } from "./LocalizedContent";
import { VehicleIcon } from "./VehicleIcon";
import { VehicleMedia } from "./VehicleMedia";
import { VehiclePhoto } from "./VehiclePhoto";
import "./gallery.css";

type Point = { x: number; y: number };
type View = Point & { scale: number };
const fitted: View = { scale: 1, x: 0, y: 0 };
const maxScale = 4;
const zoomStep = 0.5;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const position = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });

function fitView(view: View, stage: HTMLDivElement): View {
  if (view.scale === 1) return fitted;
  const img = stage.querySelector("img");
  if (!img?.naturalWidth) return { ...fitted, scale: view.scale };
  const fit = Math.min(stage.clientWidth / img.naturalWidth, stage.clientHeight / img.naturalHeight);
  const x = Math.max(0, (img.naturalWidth * fit * view.scale - stage.clientWidth) / 2);
  const y = Math.max(0, (img.naturalHeight * fit * view.scale - stage.clientHeight) / 2);
  return { scale: view.scale, x: clamp(view.x, -x, x), y: clamp(view.y, -y, y) };
}

export function VehicleGallery({ images, title, videoUrl }: { images: string[]; title: string; videoUrl?: string | null }) {
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState(fitted);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const thumbnails = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const swipeStart = useRef<(Point & { id: number }) | null>(null);
  const swiped = useRef(false);
  const url = images[index] ?? null;
  const multiple = images.length > 1;

  function selectPhoto(next: number) {
    setIndex((next + images.length) % images.length);
    setView(fitted);
    pointers.current.clear();
  }

  function openPhoto() {
    if (swiped.current) { swiped.current = false; return; }
    setView(fitted);
    dialog.current?.showModal();
    setExpanded(true);
  }

  const zoom = useCallback((change: number | ((scale: number) => number), from?: Point, to = from) => {
    const element = stage.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const anchor = from ?? center;
    const destination = to ?? center;
    setView(current => {
      const scale = clamp(typeof change === "function" ? change(current.scale) : change, 1, maxScale);
      const ratio = scale / current.scale;
      return fitView({
        scale,
        x: destination.x - center.x - (anchor.x - center.x - current.x) * ratio,
        y: destination.y - center.y - (anchor.y - center.y - current.y) * ratio,
      }, element);
    });
  }, []);

  useEffect(() => {
    const element = stage.current;
    if (!expanded || !element) return;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      if (event.deltaY) zoom(scale => scale + (event.deltaY < 0 ? 0.25 : -0.25), { x: event.clientX, y: event.clientY });
    }
    const resize = new ResizeObserver(() => setView(current => fitView(current, element)));
    resize.observe(element);
    element.addEventListener("wheel", wheel, { passive: false });
    return () => { resize.disconnect(); element.removeEventListener("wheel", wheel); };
  }, [expanded, zoom]);

  useEffect(() => {
    const rail = thumbnails.current;
    const active = rail?.children[index] as HTMLButtonElement | undefined;
    if (!rail || !active) return;
    if (active.offsetLeft < rail.scrollLeft) rail.scrollLeft = active.offsetLeft - 2;
    else if (active.offsetLeft + active.offsetWidth > rail.scrollLeft + rail.clientWidth) {
      rail.scrollLeft = active.offsetLeft + active.offsetWidth - rail.clientWidth + 2;
    }
  }, [index]);

  function galleryKeys(event: KeyboardEvent<HTMLElement>) {
    if (multiple && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      selectPhoto(index + (event.key === "ArrowRight" ? 1 : -1));
    }
    if (expanded && ["+", "=", "-", "0"].includes(event.key)) {
      event.preventDefault();
      zoom(scale => event.key === "0" ? 1 : scale + (event.key === "-" ? -zoomStep : zoomStep));
    }
  }

  function previewDown(event: PointerEvent<HTMLElement>) {
    swiped.current = false;
    const target = event.target;
    if (event.pointerType !== "touch" || !multiple || !(target instanceof Element) || !target.closest(".gallery-open-photo")) return;
    swipeStart.current = { ...position(event), id: event.pointerId };
  }

  function previewUp(event: PointerEvent<HTMLElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(event.clientY - start.y)) {
      swiped.current = true;
      selectPhoto(index + (dx < 0 ? 1 : -1));
    }
  }

  function dragStart(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, position(event));
  }

  function dragPhoto(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const next = position(event);
    pointers.current.set(event.pointerId, next);
    if (pointers.current.size === 2) {
      const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (!other) return;
      const factor = distance(next, other) / Math.max(distance(previous, other), 1);
      zoom(scale => scale * factor, midpoint(previous, other), midpoint(next, other));
    } else {
      const element = event.currentTarget;
      setView(current => current.scale === 1 ? current : fitView({
        scale: current.scale, x: current.x + next.x - previous.x, y: current.y + next.y - previous.y,
      }, element));
    }
  }

  function dragEnd(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
  }

  return <LocalizedContent><div className="vehicle-gallery" role="region" aria-label="ავტომობილის ფოტოგალერეა" onKeyDown={galleryKeys}>
    <div className="gallery-swipe-area" onPointerDown={previewDown} onPointerUp={previewUp} onPointerCancel={() => { swipeStart.current = null; }}>
      <VehicleMedia key={url} imageUrl={url} videoUrl={videoUrl} title={title} detail onPhotoClick={url ? openPhoto : undefined} />
      {url && <>
        <span className="gallery-counter" aria-live="polite"><span className="sr-only">ფოტო</span>{index + 1} / {images.length}</span>
        {multiple && <>
          <button type="button" className="gallery-control gallery-prev" aria-label="წინა ფოტო" onClick={() => selectPhoto(index - 1)}><VehicleIcon name="left" /></button>
          <button type="button" className="gallery-control gallery-next" aria-label="შემდეგი ფოტო" onClick={() => selectPhoto(index + 1)}><VehicleIcon name="right" /></button>
        </>}
        <button type="button" className="gallery-control gallery-expand" aria-label="გადიდება" onClick={openPhoto}><VehicleIcon name="expand" /></button>
      </>}
    </div>
    {multiple && <div className="gallery-thumbnails" ref={thumbnails}>{images.map((image, i) => <button key={image} type="button" aria-label={`ფოტო ${i + 1}`} aria-pressed={i === index} onClick={() => selectPhoto(i)}>
      <VehiclePhoto url={image.startsWith("/api/v1/media/") ? image + "?size=thumb" : image} title={`${title} — ფოტო ${i + 1}`} sizes="100px" />
    </button>)}</div>}

    <dialog ref={dialog} className="gallery-dialog" aria-label="გადიდებული ფოტო" onClose={() => { setExpanded(false); pointers.current.clear(); }}>
      {expanded && <>
        <header className="gallery-dialog-heading"><div className="gallery-dialog-title"><strong>{title}</strong><span aria-live="polite">{index + 1} / {images.length}</span></div>
          <div className="gallery-dialog-tools">
            <button type="button" className="gallery-control" aria-label="ზუმის შემცირება" disabled={view.scale <= 1} onClick={() => zoom(scale => scale - zoomStep)}><VehicleIcon name="minus" /></button>
            <button type="button" className="gallery-zoom-level" aria-label="საწყის ზომაზე დაბრუნება" onClick={() => zoom(1)}>{Math.round(view.scale * 100)}%</button>
            <button type="button" className="gallery-control" aria-label="ზუმის გაზრდა" disabled={view.scale >= maxScale} onClick={() => zoom(scale => scale + zoomStep)}><VehicleIcon name="plus" /></button>
            <button type="button" className="gallery-control gallery-dialog-close" aria-label="დახურვა" onClick={() => dialog.current?.close()} autoFocus><VehicleIcon name="close" /></button>
          </div>
        </header>
        <div className="gallery-dialog-body">
          <div className="gallery-zoom-stage" ref={stage} data-zoomed={view.scale > 1} onPointerDown={dragStart} onPointerMove={dragPhoto} onPointerUp={dragEnd} onPointerCancel={dragEnd} onLostPointerCapture={dragEnd}
            onDoubleClick={event => zoom(view.scale > 1 ? 1 : 2, { x: event.clientX, y: event.clientY })}>
            <div className="gallery-zoom-image" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
              <VehiclePhoto key={url} url={url} title={title} priority original />
            </div>
          </div>
          {multiple && <>
            <button type="button" className="gallery-control gallery-prev" aria-label="წინა გადიდებული ფოტო" onClick={() => selectPhoto(index - 1)}><VehicleIcon name="left" /></button>
            <button type="button" className="gallery-control gallery-next" aria-label="შემდეგი გადიდებული ფოტო" onClick={() => selectPhoto(index + 1)}><VehicleIcon name="right" /></button>
          </>}
        </div>
      </>}
    </dialog>
  </div></LocalizedContent>;
}
