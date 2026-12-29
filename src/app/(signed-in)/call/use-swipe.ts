import { useRef, useState, type PointerEvent } from "react";
import { swipeDirection, type Swipe } from "@/features/recommendations/deck";

const STILL = { x: 0, y: 0 };

/** Follows a finger or mouse dragging a card, and reports the swipe when it lets go. */
export function useSwipe(onSwipe: (swipe: Swipe) => void) {
  const from = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState(STILL);

  const moved = (event: PointerEvent) =>
    from.current && { x: event.clientX - from.current.x, y: event.clientY - from.current.y };

  const release = () => {
    from.current = null;
    setDrag(STILL);
  };

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // A second finger means this is not a swipe: forget the drag, save nothing.
      if (!event.isPrimary) return release();
      from.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent) => {
      if (!event.isPrimary) return;
      const by = moved(event);
      // Up means nothing, so the card does not follow that way.
      if (by) setDrag({ x: by.x, y: Math.max(0, by.y) });
    },
    onPointerUp: (event: PointerEvent) => {
      if (!event.isPrimary) return;
      const by = moved(event);
      release();
      const swipe = by && swipeDirection(by.x, by.y);
      if (swipe) onSwipe(swipe);
    },
    onPointerCancel: (event: PointerEvent) => {
      if (event.isPrimary) release();
    },
  };
  return { drag, pending: swipeDirection(drag.x, drag.y), handlers };
}
