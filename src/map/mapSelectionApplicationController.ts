export type MapSelectionApplicationResult<T> = {
  selected: T | null;
  alternatives: T[];
};

export type MapSelectionApplicationCallbacks<T> = {
  clearSelection: () => void;
  openAlternatives: (candidates: T[]) => void;
  activateSelection: (selection: T) => void;
  /** true인 동안(예: 지도에서 정차역을 고르는 중) 지도 탭으로 선택을 바꾸거나 풀지 않는다. */
  isSuspended?: () => boolean;
};

/** Applies a resolved map hit to the existing application callbacks. Returns false when selection is suspended. */
export class MapSelectionApplicationController<T> {
  constructor(private readonly callbacks: MapSelectionApplicationCallbacks<T>) {}

  apply(result: MapSelectionApplicationResult<T>): boolean {
    if (this.callbacks.isSuspended?.()) return false;

    if (!result.selected) {
      this.callbacks.clearSelection();
      return true;
    }

    if (result.alternatives.length > 0) {
      this.callbacks.openAlternatives([result.selected, ...result.alternatives]);
      return true;
    }

    this.callbacks.activateSelection(result.selected);
    return true;
  }
}
