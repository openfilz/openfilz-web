import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideTranslateService } from '@ngx-translate/core';

import { SignLinkStatusComponent } from './sign-link-status.component';
import { SigningLinkStatus } from '../../models/signature.models';
import { environment } from '../../../environments/environment';
import { registerAppLocales } from '../../i18n/app-locale';

const PUBLIC = `${environment.apiURL}/public/signatures`;
const TOKEN = 'old-tok';

const REPLACED: SigningLinkStatus = {
  reason: 'LINK_REPLACED', replacedAt: '2026-12-10T08:00:00Z', replacedBy: 'REMINDER',
  maskedEmail: 's•••@hyperchange.fr', renewable: true, retryAfterSeconds: 0
};

describe('SignLinkStatusComponent', () => {
  let fixture: ComponentFixture<SignLinkStatusComponent>;
  let component: SignLinkStatusComponent;
  let http: HttpTestingController;

  function setup(status: SigningLinkStatus, lang = 'en'): void {
    registerAppLocales();
    TestBed.configureTestingModule({
      imports: [SignLinkStatusComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideTranslateService()]
    });
    fixture = TestBed.createComponent(SignLinkStatusComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('status', status);
    fixture.componentRef.setInput('token', TOKEN);
    fixture.componentRef.setInput('lang', lang);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  function text(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function renewButton(): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector('button');
  }

  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('says when and to whom the newer link went, and offers the button', () => {
    setup(REPLACED);
    expect(text()).toContain('signature.sign.replaced.sent');
    expect(text()).not.toContain('signature.sign.invalidLink');
    expect(component.replacedDate).toBe('Dec 10, 2026');
    expect(renewButton()).not.toBeNull();
    expect(component.askSender).toBeUndefined();
  });

  it('formats the date in the page language', () => {
    setup(REPLACED, 'fr');
    expect(component.replacedDate).toBe('10 déc. 2026');
  });

  it('renews: posts the old token and shows where the new link went', () => {
    setup(REPLACED);
    renewButton()!.click();
    const req = http.expectOne(r => r.url === `${PUBLIC}/renew` && r.params.get('token') === TOKEN);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBeNull();
    req.flush({ maskedEmail: 's•••@hyperchange.fr' }, { status: 202, statusText: 'Accepted' });
    fixture.detectChanges();
    expect(component.sentTo).toBe('s•••@hyperchange.fr');
    expect(text()).toContain('signature.sign.replaced.renewed');
    // The button stays: a second click inside the cooldown gets the wait message (AC3).
    expect(renewButton()).not.toBeNull();
  });

  it('shows the wait in minutes on RENEW_COOLDOWN', () => {
    setup(REPLACED);
    component.renew();
    http.expectOne(`${PUBLIC}/renew?token=${TOKEN}`).flush(
      { reason: 'RENEW_COOLDOWN', retryAfterSeconds: 290 }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(component.cooldownMinutes).toBe(5);
    expect(text()).toContain('signature.sign.replaced.cooldown');
  });

  it('drops the button and names the sender on RENEW_EXHAUSTED', () => {
    setup(REPLACED);
    component.renew();
    http.expectOne(`${PUBLIC}/renew?token=${TOKEN}`).flush(
      { reason: 'RENEW_EXHAUSTED', senderEmail: 'boss@acme.test' }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();
    expect(component.canRenew).toBe(false);
    expect(component.askSender).toBe('boss@acme.test');
    expect(renewButton()).toBeNull();
    expect(text()).toContain('signature.sign.replaced.askSender');
  });

  it('switches to the closed banner when the envelope closed meanwhile', () => {
    setup(REPLACED);
    component.renew();
    http.expectOne(`${PUBLIC}/renew?token=${TOKEN}`).flush(
      { reason: 'ENVELOPE_CLOSED', envelopeStatus: 'CANCELLED', recipientStatus: 'PENDING' },
      { status: 410, statusText: 'Gone' });
    fixture.detectChanges();
    expect(component.closedKey).toBe('signature.sign.envelopeCANCELLED');
    expect(renewButton()).toBeNull();
  });

  it('renewal switched off: no button, the sender to ask', () => {
    setup({ ...REPLACED, renewable: false, senderEmail: 'boss@acme.test' });
    expect(renewButton()).toBeNull();
    expect(component.askSender).toBe('boss@acme.test');
    expect(text()).toContain('signature.sign.replaced.askSender');
  });

  it('a copied link says "replaced on", without "sent to"', () => {
    setup({ ...REPLACED, replacedBy: 'COPY' });
    expect(text()).toContain('signature.sign.replaced.copied');
    expect(text()).not.toContain('signature.sign.replaced.sent');
  });

  it('closed states pick the existing banners and show no button', () => {
    setup({ reason: 'ENVELOPE_CLOSED', envelopeStatus: 'EXPIRED', recipientStatus: 'PENDING' });
    expect(component.closedKey).toBe('signature.sign.envelopeEXPIRED');
    expect(renewButton()).toBeNull();

    fixture.componentRef.setInput('status', { reason: 'ENVELOPE_CLOSED', envelopeStatus: 'SENT', recipientStatus: 'SIGNED' });
    expect(component.closedKey).toBe('signature.sign.thanksPending');
    fixture.componentRef.setInput('status', { reason: 'ENVELOPE_CLOSED', envelopeStatus: 'COMPLETED', recipientStatus: 'SIGNED' });
    expect(component.closedKey).toBe('signature.sign.completedAll');
    fixture.componentRef.setInput('status', { reason: 'ENVELOPE_CLOSED', envelopeStatus: 'DECLINED', recipientStatus: 'DECLINED' });
    expect(component.closedKey).toBe('signature.sign.wasDeclined');
  });
});
