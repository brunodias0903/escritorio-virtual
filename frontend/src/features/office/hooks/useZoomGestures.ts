import { useEffect, useRef, useState, type TouchEvent } from 'react';

import { pinchZoom, touchDistance, wheelZoom } from '../model/camera';

const distanceOf = (touches: TouchEvent['touches']): number =>
  touchDistance(
    { x: touches[0]!.pageX, y: touches[0]!.pageY },
    { x: touches[1]!.pageX, y: touches[1]!.pageY },
  );

const isInsideScrollableOverlay = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest(
    '[data-scroll-lock="true"], [role="dialog"], [role="menu"]',
  ) !== null;

const isInteractiveControl = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest(
    'button, a, input, select, textarea, [role="button"], [data-scroll-lock="true"], [role="dialog"], [role="menu"]',
  ) !== null;

const TOUCH_PAN_THRESHOLD_PX = 6;

/**
 * Gestos de navegação e zoom no mapa:
 * - Trackpad 2 dedos (wheel sem Ctrl/Meta): desloca livremente a câmera (`onPan`);
 * - Pinça no trackpad (wheel com Ctrl/Meta) ou pinça 2 dedos no touch: ajusta o zoom;
 * - Arraste com 1 dedo no celular/tablet: desloca livremente a câmera (`onPan`).
 * Quando `onPan` não é passado, mantém comportamento clássico de zoom no scroll.
 */
export function useZoomGestures(
  element: HTMLElement | null,
  zoom: number,
  onZoom: (zoom: number) => void,
  onPan?: (screenDx: number, screenDy: number) => void,
): {
  onTouchStart: (event: TouchEvent<HTMLElement>) => void;
  onTouchMove: (event: TouchEvent<HTMLElement>) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
} {
  const [pinch, setPinch] = useState<{
    zoom: number;
    distance: number;
  } | null>(null);
  const singleTouchRef = useRef<{
    x: number;
    y: number;
    panning: boolean;
  } | null>(null);

  useEffect(() => {
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (isInsideScrollableOverlay(event.target)) return;
      event.preventDefault();
      // No macOS/touchpad, gesto de pinça dispara wheel com ctrlKey=true.
      if (event.ctrlKey || event.metaKey || !onPan) {
        onZoom(wheelZoom(zoom, event.deltaY));
        return;
      }
      const modeScale =
        event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? 240 : 1;
      onPan(event.deltaX * modeScale, event.deltaY * modeScale);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [element, zoom, onZoom, onPan]);

  const onTouchStart = (event: TouchEvent<HTMLElement>) => {
    if (isInsideScrollableOverlay(event.target)) return;
    if (event.touches.length === 2) {
      singleTouchRef.current = null;
      setPinch({ zoom, distance: distanceOf(event.touches) });
      return;
    }
    if (
      event.touches.length === 1 &&
      onPan &&
      !isInteractiveControl(event.target)
    ) {
      const touch = event.touches[0]!;
      singleTouchRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        panning: false,
      };
    }
  };

  const onTouchMove = (event: TouchEvent<HTMLElement>) => {
    if (isInsideScrollableOverlay(event.target)) return;
    if (event.touches.length === 2) {
      singleTouchRef.current = null;
      if (!pinch) {
        setPinch({ zoom, distance: distanceOf(event.touches) });
        return;
      }
      onZoom(pinchZoom(pinch.zoom, pinch.distance, distanceOf(event.touches)));
      return;
    }
    if (event.touches.length === 1 && onPan && singleTouchRef.current) {
      const touch = event.touches[0]!;
      const dx = touch.clientX - singleTouchRef.current.x;
      const dy = touch.clientY - singleTouchRef.current.y;
      if (
        !singleTouchRef.current.panning &&
        Math.hypot(dx, dy) < TOUCH_PAN_THRESHOLD_PX
      ) {
        return;
      }
      singleTouchRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        panning: true,
      };
      // Arrastar o dedo para a direita puxa o mapa para a direita (centro da câmera vai para a esquerda).
      onPan(-dx, -dy);
    }
  };

  const end = () => {
    setPinch(null);
    singleTouchRef.current = null;
  };

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd: end,
    onTouchCancel: end,
  };
}
