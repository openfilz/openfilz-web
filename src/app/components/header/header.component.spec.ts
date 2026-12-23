import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { Router } from '@angular/router';
import { TranslatePipe, provideTranslateService } from '@ngx-translate/core';
import { EMPTY, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentApiService } from '../../services/document-api.service';
import { SearchService } from '../../services/search.service';
import { HeaderComponent } from './header.component';

/** Quick matches of the search box: the row itself opens the item, not only its action button. */
describe('HeaderComponent quick matches', () => {
  let fixture: ComponentFixture<HeaderComponent>;
  const navigate = vi.fn();
  const getSuggestions = vi.fn();
  const rows = () => [...fixture.nativeElement.querySelectorAll('.suggestion-card:not(.search-all-card)')] as HTMLElement[];

  beforeEach(() => {
    vi.useFakeTimers();
    navigate.mockReset();
    getSuggestions.mockReset().mockReturnValue(of([{ id: 'folder-1', s: 'client' }]));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: Router, useValue: { url: '/my-folder', events: EMPTY, navigate } },
        { provide: SearchService, useValue: { filters$: of({}), advancedFiltersRequested$: EMPTY, getSuggestions } },
        { provide: DocumentApiService, useValue: {} },
      ],
    });
    TestBed.overrideComponent(HeaderComponent, {
      set: { imports: [CommonModule, FormsModule, MatIconModule, MatMenuModule, TranslatePipe], schemas: [NO_ERRORS_SCHEMA] },
    });
    fixture = TestBed.createComponent(HeaderComponent);
    const header = fixture.componentInstance;
    header.searchQuery = 'samuel';
    header.suggestions = [
      { id: 'folder-1', s: 'samuel' },
      { id: 'file-1', s: 'samuel', ext: 'pdf', contentSnippet: 'cv of <mark>samuel</mark>' },
    ];
    header.suggestionsOpen = true;
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  const type = (query: string) => {
    fixture.componentInstance.searchQuery = query;
    fixture.componentInstance.onSearchInput();
    vi.advanceTimersByTime(300);
  };

  // A node replaced between mousedown and mouseup gets no click event from the browser.
  it('keeps the highlighted nodes when a press on the row runs change detection', () => {
    const marks = () => [...fixture.nativeElement.querySelectorAll('.suggestions-list mark')];
    const before = marks();
    expect(before.length).toBe(3);
    before[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    marks().forEach((mark, i) => expect(mark).toBe(before[i]));
  });

  it('opens the folder on a click on its name', () => {
    rows()[0].querySelector('mark')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(navigate).toHaveBeenCalledWith(['/my-folder'], { queryParams: { folderId: 'folder-1' } });
  });

  it('labels the action "Open" for a folder and "View" for a file', () => {
    const label = (row: HTMLElement) => row.querySelector('.suggestion-action-btn')!.getAttribute('aria-label');
    expect(rows().map(label)).toEqual(['common.open', 'common.view']);
  });

  it('finds the matches of a query typed again after a result was chosen', () => {
    const header = fixture.componentInstance;
    type('client');
    header.selectSuggestion(header.suggestions[0]);
    expect(header.suggestions).toEqual([]);
    type('client');
    expect(header.suggestions.map(s => s.id)).toEqual(['folder-1']);
  });

  it('keeps searching after a request that failed', () => {
    getSuggestions.mockReturnValueOnce(throwError(() => new Error('503')));
    type('clien');
    expect(fixture.componentInstance.suggestions).toEqual([]);
    type('client');
    expect(fixture.componentInstance.suggestions.length).toBe(1);
  });

  it('drops the matches of a query that left the box before the answer', () => {
    const header = fixture.componentInstance;
    header.onSearchInput();
    header.selectSuggestion(header.suggestions[0]);
    vi.advanceTimersByTime(300);
    expect(header.suggestions).toEqual([]);
  });
});
