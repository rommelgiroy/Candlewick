/**
 * Lightweight 60fps ref-based event bus for synchronized crosshair timestamps
 * across multi-chart split-grid panes without triggering React re-renders.
 */
export interface CrosshairSyncEvent {
  sourceId: string;
  timestamp: number | null; // Unix seconds, or null when mouse leaves
}

type Listener = (event: CrosshairSyncEvent) => void;

class CrosshairSyncBus {
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(sourceId: string, timestamp: number | null): void {
    const event: CrosshairSyncEvent = { sourceId, timestamp };
    this.listeners.forEach((fn) => fn(event));
  }
}

export const crosshairBus = new CrosshairSyncBus();
