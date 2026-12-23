import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { FileExplorerComponent } from './file-explorer.component';

/** `?targetFileId=`: a file result of the search box, "Show in folder", a link from the dashboard or a task. */
describe('FileExplorerComponent target file', () => {
  const open = (openViewer: boolean) => {
    const file = { id: 'file-1', type: 'FILE', selected: false };
    const explorer = {
      items: [] as unknown[],
      documentApi: { listFolder: () => of([file]) },
      populateFolderContents(items: unknown[]) { this.items = items; },
      syncMetadataPanelToClick: vi.fn(),
      focusFileItem: vi.fn(),
      openFileViewer: vi.fn(),
    };
    vi.useFakeTimers();
    (FileExplorerComponent.prototype as any).loadItemsAndFocusFile.call(explorer, 'file-1', openViewer);
    vi.runAllTimers();
    vi.useRealTimers();
    return { explorer, file };
  };

  it('selects the file and shows its details, like a click on it', () => {
    const { explorer, file } = open(false);
    expect(file.selected).toBe(true);
    expect(explorer.syncMetadataPanelToClick).toHaveBeenCalledWith(file, true);
    expect(explorer.openFileViewer).not.toHaveBeenCalled();
  });

  it('leaves the details closed when the viewer opens', () => {
    const { explorer } = open(true);
    expect(explorer.syncMetadataPanelToClick).not.toHaveBeenCalled();
    expect(explorer.openFileViewer).toHaveBeenCalled();
  });
});
