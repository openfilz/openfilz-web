import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, inject, Input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';

import { SigningLinkStatus } from '../../models/signature.models';
import { SignatureService } from '../../services/signature.service';
import { appLocale } from '../../i18n/app-locale';

/**
 * What the `/sign` page shows for a link that can no longer act but that the server still
 * recognises (`410` with a reason):
 *
 * - `LINK_REPLACED`: a newer link was sent (reminder, resend, copy, renewal). Says when and to
 *   which masked address, and offers "Send me a new link" when the server allows it; otherwise
 *   names the sender to ask.
 * - `ENVELOPE_CLOSED`: a replaced link of a closed envelope or of a recipient who is done: the
 *   existing status banner, and nothing else (no title, no addresses: the server sends none).
 */
@Component({
  selector: 'app-sign-link-status',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, TranslatePipe],
  template: `
    @if (status.reason === 'ENVELOPE_CLOSED') {
      <div class="banner" [class.ok]="status.recipientStatus === 'SIGNED'" [class.bad]="status.recipientStatus !== 'SIGNED'"
           role="status">
        <mat-icon aria-hidden="true">{{ status.recipientStatus === 'SIGNED' ? 'check_circle' : 'info' }}</mat-icon>
        <p>{{ closedKey | translate }}</p>
      </div>
    } @else {
      <section class="card replaced-card" aria-live="polite">
        <mat-icon class="card-icon" aria-hidden="true">link</mat-icon>
        <h2>{{ 'signature.sign.replaced.title' | translate }}</h2>
        <p class="replaced-text">
          @if (status.replacedBy === 'COPY') {
            {{ 'signature.sign.replaced.copied' | translate: { date: replacedDate } }}
          } @else {
            {{ 'signature.sign.replaced.sent' | translate: { date: replacedDate, email: status.maskedEmail } }}
          }
        </p>
        @if (sentTo) {
          <p class="ok-text" role="status">{{ 'signature.sign.replaced.renewed' | translate: { email: sentTo } }}</p>
        }
        @if (cooldownMinutes) {
          <p class="warn-text" role="status">{{ 'signature.sign.replaced.cooldown' | translate: { minutes: cooldownMinutes } }}</p>
        }
        @if (errorKey) {
          <p class="error-text" role="alert">{{ errorKey | translate }}</p>
        }
        @if (canRenew) {
          <button mat-flat-button color="primary" class="primary-btn" type="button" (click)="renew()" [disabled]="busy">
            @if (busy) { <mat-spinner diameter="18" class="btn-spinner"></mat-spinner> } @else { <mat-icon aria-hidden="true">forward_to_inbox</mat-icon> }
            <span>{{ 'signature.sign.replaced.renewBtn' | translate }}</span>
          </button>
        } @else if (askSender) {
          <p class="muted ask-sender">{{ 'signature.sign.replaced.askSender' | translate: { email: askSender } }}</p>
        }
      </section>
    }
  `,
  styles: [`
    /* Same look as the page's own OTP card and banners (sign.component.css): styles do not cross
       the component boundary, so the few rules this card uses are repeated here. */
    :host { display: block; }
    .card {
      margin: 40px auto; width: min(460px, calc(100% - 32px));
      background: var(--bg-primary); border: 1px solid var(--border-color); border-radius: 14px;
      padding: 28px 24px; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center;
    }
    .card-icon { font-size: 40px; width: 40px; height: 40px; color: var(--primary); }
    .card h2 { margin: 0; font-size: 20px; }
    .muted { color: var(--text-secondary); font-size: 14px; margin: 0; }
    .replaced-text { margin: 0 0 6px; line-height: 1.5; }
    .ok-text { color: #10b981; font-size: 14px; margin: 0; }
    .warn-text { color: #b45309; font-size: 14px; margin: 0; }
    .error-text { color: #ef4444; font-size: 13px; margin: 0; }
    .ask-sender { margin-top: 4px; }
    .primary-btn {
      border-radius: 999px; height: 46px; padding: 0 26px; margin-top: 4px;
      --mat-button-filled-container-color: var(--primary);
      --mat-button-filled-label-text-color: #fff;
      --mat-button-filled-state-layer-color: #fff;
    }
    .primary-btn mat-icon { margin-inline-end: 6px; }
    .btn-spinner { display: inline-block; margin-right: 8px; }
    .banner {
      display: flex; align-items: center; gap: 12px; margin: 16px 20px 0;
      padding: 14px 16px; border-radius: 12px; font-size: 14.5px;
      background: var(--bg-primary); border: 1px solid var(--border-color);
    }
    .banner p { margin: 0; }
    .banner.ok { border-color: #10b981; background: color-mix(in srgb, #10b981 12%, var(--bg-primary)); }
    .banner.ok mat-icon { color: #10b981; }
    .banner.bad { border-color: #ef4444; background: color-mix(in srgb, #ef4444 10%, var(--bg-primary)); }
    .banner.bad mat-icon { color: #ef4444; }
  `]
})
export class SignLinkStatusComponent {
  private api = inject(SignatureService);
  private cdr = inject(ChangeDetectorRef);

  private given!: SigningLinkStatus;
  /** The envelope closed while the page was open (answer of a renewal): wins over the input. */
  private closedMeanwhile?: SigningLinkStatus;

  @Input({ required: true })
  set status(value: SigningLinkStatus) {
    this.given = value;
    this.closedMeanwhile = undefined;
    this.sentTo = undefined;
    this.cooldownMinutes = undefined;
    this.exhaustedSender = undefined;
    this.errorKey = '';
  }
  get status(): SigningLinkStatus { return this.closedMeanwhile ?? this.given; }

  /** The replaced token itself: the only credential the renewal call has. */
  @Input({ required: true }) token = '';

  /** UI language code, for the date format. */
  @Input() lang = 'en';

  busy = false;
  /** Masked address the last renewal went to. */
  sentTo?: string;
  /** Minutes to wait, after a renewal refused for its cooldown. */
  cooldownMinutes?: number;
  /** The sender's address once the renewal cap is reached. */
  private exhaustedSender?: string;
  errorKey = '';

  get replacedDate(): string {
    const at = this.status.replacedAt;
    if (!at) return '';
    try {
      return formatDate(at, 'mediumDate', appLocale(this.lang));
    } catch {
      return formatDate(at, 'mediumDate', 'en-US');
    }
  }

  get canRenew(): boolean {
    return !!this.status.renewable && !this.exhaustedSender;
  }

  /** The sender to ask, whenever there is no button. */
  get askSender(): string | undefined {
    return this.exhaustedSender ?? (this.status.renewable ? undefined : this.status.senderEmail);
  }

  /** The existing banner of the closed state, picked from the two statuses. */
  get closedKey(): string {
    const s = this.status;
    if (s.recipientStatus === 'SIGNED') {
      return s.envelopeStatus === 'COMPLETED' ? 'signature.sign.completedAll' : 'signature.sign.thanksPending';
    }
    if (s.recipientStatus === 'DECLINED') return 'signature.sign.wasDeclined';
    return 'signature.sign.envelope' + s.envelopeStatus;
  }

  renew(): void {
    if (this.busy || !this.canRenew) return;
    this.busy = true;
    this.errorKey = '';
    this.cooldownMinutes = undefined;
    this.api.renew(this.token).subscribe({
      next: (r) => {
        this.busy = false;
        this.sentTo = r.maskedEmail;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.busy = false;
        const s = SignatureService.linkStatus(err);
        if (s?.reason === 'RENEW_COOLDOWN') {
          this.cooldownMinutes = Math.max(1, Math.ceil((s.retryAfterSeconds ?? 60) / 60));
        } else if (s?.reason === 'RENEW_EXHAUSTED') {
          this.sentTo = undefined;
          this.exhaustedSender = s.senderEmail ?? this.status.senderEmail ?? '';
        } else if (s?.reason === 'ENVELOPE_CLOSED') {
          this.closedMeanwhile = s;
        } else {
          this.errorKey = (err as HttpErrorResponse)?.status === 404
            ? 'signature.sign.replaced.renewOff' : 'signature.sign.replaced.renewError';
        }
        this.cdr.markForCheck();
      }
    });
  }
}
