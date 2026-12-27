import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Clipboard } from '@angular/cdk/clipboard';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EmailTemplatesApi } from '../../core/api/email-templates-api';
import { UploadRequestsApi } from '../../core/api/upload-requests-api';
import { SupplierDetail } from '../../core/models/catalogue';
import { CERTIFICATE_TYPES, CertificateType } from '../../core/models/certificates';
import { EmailTemplate, MAX_RECIPIENTS } from '../../core/models/email-templates';
import { HalalQuestionLists, QuestionDraft, questionsProblem } from '../../core/models/questionnaires';
import { SentUploadRequest } from '../../core/models/upload-requests';
import { errorMessage } from '../../shared/forms/error-message';
import { ukDateTime } from '../../shared/format/uk-date';
import { EmailChips } from '../../shared/ui/email-chips';
import { EmailComposer } from '../../shared/ui/email-composer';
import { SecurityBadge } from '../../shared/ui/security-badge';
import { AuthService } from '../../core/auth/auth.service';
import { QuestionEditor } from './question-editor';

export interface UploadRequestDialogData {
  readonly supplier: SupplierDetail;
  /** The supplier already has an open link (sending a new one replaces it). */
  readonly hasOpenLink?: boolean;
  /** Ticked at first (e.g. only the missing ones); all when left out. */
  readonly ingredientIds?: readonly number[];
}

/** As tall as it needs, up to the window: then only the middle scrolls. */
export const UPLOAD_REQUEST_DIALOG_SIZE = { autoFocus: false, width: '1400px', maxWidth: 'calc(100vw - 32px)', maxHeight: 'calc(100dvh - 32px)' } as const;

const SENT_WIDTH = '440px';

/**
 * "Send email" for a certificate request (12 Nov 2026, Bilal: like Xero). The customer picks the ingredients, the
 * recipients (To, Cc, Bcc) and can change the subject and message (filled from their email template) while a live
 * preview shows the email as the supplier gets it. "Create link only" makes the link without an email. The link is
 * shown once afterwards (copy for WhatsApp/Teams).
 */
@Component({
  selector: 'hs-upload-request-dialog',
  imports: [MatButtonModule, MatCheckboxModule, MatDialogModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, EmailChips, EmailComposer, QuestionEditor, SecurityBadge],
  template: `
    @if (sent(); as s) {
      <!-- 25 Dec 2026 (Bilal): a small card, not the big Send email window -->
      @let failed = emailWanted() && s.email.status !== 'sent';
      <mat-dialog-content class="done">
        <span class="done__icon" [class.done__icon--warning]="failed" aria-hidden="true"><mat-icon [svgIcon]="failed ? 'alert' : 'check'" /></span>
        <h2 class="done__title">{{ failed ? 'Email not sent' : s.email.status === 'sent' ? 'Request sent' : 'Upload link ready' }}</h2>
        @if (s.email.status === 'sent') {
          <p class="done__text" data-test="sent-to">Emailed to <strong>{{ s.email.to }}</strong><br />{{ time(s.email.at) }}</p>
        } @else if (failed) {
          <p class="done__text" role="alert">The email could not be sent. Copy the link and send it yourself.</p>
        } @else {
          <p class="done__text">Not emailed. Copy the link and send it to the supplier.</p>
        }
        <div class="done__link">
          <input class="done__input" [value]="s.link" readonly aria-label="Upload link" data-test="link" (focus)="$any($event.target).select()" />
          <button mat-stroked-button type="button" (click)="copy()" data-test="copy">Copy link</button>
        </div>
        <p class="done__note">Anyone with this link can upload for this supplier. Share it only with them.@if (s.email.status === 'sent') { If the email does not arrive, ask them to check spam.}</p>
        <button mat-flat-button type="button" class="done__close" [mat-dialog-close]="true" cdkFocusInitial>Done</button>
      </mat-dialog-content>
    } @else {
      <h2 mat-dialog-title>Send email</h2>
      <form class="send-form" (submit)="$event.preventDefault(); submit(true)" novalidate>
        <mat-dialog-content class="send">
          @if (formError(); as message) { <p class="notice notice--error" role="alert" #errorBox data-test="form-error">{{ message }}</p> }
          @if (data.hasOpenLink) { <p class="notice notice--info" data-test="replaces">Sending a new link stops the open link for this supplier.</p> }
          @if (template(); as t) {
            <hs-email-composer kind="upload_request" [placeholders]="t.placeholders" [supplierId]="data.supplier.id" [ingredientIds]="ingredientIds()"
              [certificateType]="certificateType()" [withQuestions]="askedCount() > 0" [(subject)]="subject" [(message)]="message">
              <!-- 19 Nov 2026 (Bilal): ask for one certificate type, as in the manual; halal by default. -->
              <mat-form-field appearance="outline" class="type-field">
                <mat-label>Certificate type</mat-label>
                <mat-select [value]="certificateType()" (selectionChange)="certificateType.set($event.value)" data-test="certificate-type">
                  @for (type of certificateTypes; track type.value) { <mat-option [value]="type.value">{{ type.label }}</mat-option> }
                </mat-select>
                <mat-hint>The supplier can only send this type.{{ certificateType() === 'halal' ? '' : ' You still need a halal certificate too.' }}</mat-hint>
              </mat-form-field>
              <fieldset class="ingredients">
                <legend class="field-label">Ingredients that need a certificate</legend>
                @for (ingredient of data.supplier.ingredients; track ingredient.id) {
                  <mat-checkbox [checked]="selected().has(ingredient.id)" (change)="toggle(ingredient.id, $event.checked)">{{ ingredient.name }}</mat-checkbox>
                }
              </fieldset>
              <!-- 25 Dec 2026: halal questions, answered on the same page as the upload. Off unless the customer wants them. -->
              <mat-checkbox class="ask" [checked]="askQuestions()" (change)="toggleQuestions($event.checked)" data-test="ask-questions">Also ask halal questions</mat-checkbox>
              @if (askQuestions()) {
                @if (lists(); as l) {
                  <hs-question-editor [(questions)]="questions" [standard]="l.standard" />
                  <p class="muted">{{ auth.canManageTeam() ? 'When you send, this list is kept for the next supplier.' : 'Your changes are for this request only.' }}</p>
                } @else {
                  <p class="muted" role="status">{{ questionsError() ? 'Your questions could not be loaded. Turn this off and on to try again.' : 'Loading your questions…' }}</p>
                }
              }
              <hs-email-chips label="To" [(emails)]="to" />
              @if (showCopies()) {
                <hs-email-chips label="Cc" [(emails)]="cc" />
                <hs-email-chips label="Bcc" [(emails)]="bcc" />
              } @else {
                <button mat-button type="button" class="copies" (click)="showCopies.set(true)" data-test="show-copies">Add Cc or Bcc</button>
              }
            </hs-email-composer>
          } @else {
            <p>{{ loadError() ?? 'Loading your email template…' }}</p>
          }
          <hs-security-badge />
        </mat-dialog-content>
        <mat-dialog-actions class="actions">
          <button mat-button type="button" class="btn" mat-dialog-close>Cancel</button>
          <span class="actions__space"></span>
          <button mat-stroked-button type="button" class="btn" (click)="submit(false)" [disabled]="busy()" data-test="link-only">Create link only</button>
          <button mat-flat-button type="submit" class="btn" [disabled]="busy() || !template()" data-test="send">Send email</button>
        </mat-dialog-actions>
      </form>
    }
  `,
  styles: `
    /* 13 Nov and 25 Dec 2026 (Bilal): one scroll only (the middle part), no empty space under the buttons. */
    :host { display: flex; flex-direction: column; max-height: calc(100dvh - 32px); }
    @media (max-width: 767px) { :host { max-height: 92dvh; } }
    .send-form { display: flex; flex-direction: column; flex: 0 1 auto; min-height: 0; }
    .send.mat-mdc-dialog-content { position: relative; display: grid; gap: var(--space-3); flex: 0 1 auto; max-height: none; min-height: 0; overflow: hidden auto; }
    .done.mat-mdc-dialog-content { display: grid; justify-items: center; gap: var(--space-3); padding: var(--space-6) var(--space-5) var(--space-5); text-align: center; }
    .done > * { margin: 0; }
    .done__icon { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 50%; background: var(--color-success-bg); color: var(--color-success-fg); }
    .done__icon--warning { background: var(--color-warning-bg); color: var(--color-warning-fg); }
    .done__icon mat-icon { width: 30px; height: 30px; }
    .done__title { font-size: var(--text-xl); }
    .done__text { overflow-wrap: anywhere; }
    .done__link { display: flex; align-items: center; gap: var(--space-2); width: 100%; }
    .done__input { flex: 1; min-width: 0; height: var(--touch-target); padding: 0 var(--space-3); border: 1px solid var(--color-border-strong); border-radius: var(--radius-box);
      background: var(--color-surface-muted); color: var(--color-text-muted); font: inherit; font-size: var(--text-sm); text-overflow: ellipsis; }
    @media (max-width: 767px) { .done__input { font-size: var(--text-input); } }
    .done__link button { flex: none; }
    .done__note { font-size: var(--text-sm); color: var(--color-text-muted); }
    .done__close { min-width: 120px; }
    .type-field { width: 100%; }
    /* Ingredients side by side, wrapping onto the next line when they do not fit. */
    .ingredients { border: 0; margin: 0 0 var(--space-2); padding: 0; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
    .ingredients .field-label { flex-basis: 100%; margin-bottom: var(--space-1); }
    /* Each ingredient is a small bordered box with 3px corners, green when ticked (Bilal, 13 Nov 2026). */
    .ingredients mat-checkbox { min-height: var(--touch-target); display: flex; align-items: center; padding-inline-end: var(--space-3);
      border: 1px solid var(--color-border); border-radius: var(--radius-box); background: var(--color-surface); }
    .ingredients mat-checkbox.mat-mdc-checkbox-checked { border-color: var(--color-primary); background: var(--color-primary-soft); }
    .ask { min-height: var(--touch-target); display: flex; align-items: center; }
    .field-label { font-weight: var(--weight-semibold); }
    .copies { justify-self: start; margin-bottom: var(--space-2); }
    .btn { min-height: var(--touch-target); }
    .notice { margin: 0; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .actions__space { flex: 1; }
    @media (max-width: 767px) { .actions .btn { flex: 1 1 auto; } .actions__space { display: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UploadRequestDialog {
  protected readonly data = inject<UploadRequestDialogData>(MAT_DIALOG_DATA);
  private readonly api = inject(UploadRequestsApi);
  private readonly templates = inject(EmailTemplatesApi);
  private readonly snackBar = inject(MatSnackBar);
  private readonly clipboard = inject(Clipboard);

  protected readonly selected = signal<ReadonlySet<number>>(new Set(this.data.supplier.ingredients.map((i) => i.id).filter((id) => this.data.ingredientIds?.includes(id) ?? true)));
  protected readonly ingredientIds = computed(() => this.data.supplier.ingredients.map((i) => i.id).filter((id) => this.selected().has(id)));
  protected readonly to = signal<readonly string[]>(this.data.supplier.contact_email ? [this.data.supplier.contact_email.toLowerCase()] : []);
  protected readonly cc = signal<readonly string[]>([]);
  protected readonly bcc = signal<readonly string[]>([]);
  protected readonly showCopies = signal(false);
  /** 19 Nov 2026 (Bilal): the certificate type the request asks for. */
  protected readonly certificateType = signal<CertificateType>('halal');
  protected readonly certificateTypes = CERTIFICATE_TYPES;
  /** 25 Dec 2026: the company's own list, loaded when the customer turns the questions on. */
  protected readonly auth = inject(AuthService);
  protected readonly askQuestions = signal(false);
  protected readonly lists = signal<HalalQuestionLists | null>(null);
  protected readonly questions = signal<readonly QuestionDraft[]>([]);
  protected readonly questionsError = signal(false);
  protected readonly askedCount = computed(() => (this.askQuestions() ? this.questions().filter((q) => q.ask).length : 0));
  protected readonly subject = signal('');
  protected readonly message = signal('');
  protected readonly template = signal<EmailTemplate | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly sent = signal<SentUploadRequest | null>(null);
  /** Whether the user asked for the email (to tell a failed email apart from "not emailed"). */
  protected readonly emailWanted = signal(false);

  private readonly dialogRef = inject<MatDialogRef<UploadRequestDialog>>(MatDialogRef);
  private readonly injector = inject(Injector);
  private readonly errorBox = viewChild<ElementRef<HTMLElement>>('errorBox');

  constructor() {
    void this.loadTemplate();
  }

  private async loadTemplate(): Promise<void> {
    try {
      const all = await firstValueFrom(this.templates.list());
      const t = all.find((x) => x.kind === 'upload_request') ?? null;
      if (t) {
        this.subject.set(t.subject);
        this.message.set(t.message);
      }
      this.template.set(t);
    } catch {
      this.loadError.set('Your email template could not be loaded. You can still create the link only.');
    }
  }

  protected toggle(id: number, checked: boolean): void {
    const next = new Set(this.selected());
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    this.selected.set(next);
    this.formError.set(null);
  }

  protected async toggleQuestions(on: boolean): Promise<void> {
    this.askQuestions.set(on);
    this.formError.set(null);
    if (!on || this.lists()) return;
    this.questionsError.set(false);
    try {
      const lists = await firstValueFrom(this.api.halalQuestions());
      this.questions.set(lists.questions);
      this.lists.set(lists);
    } catch {
      this.questionsError.set(true);
    }
  }

  /** The error sits above the form and the buttons below it: bring it into view, or on a phone nothing seems to happen. */
  private showError(message: string): void {
    this.formError.set(message);
    afterNextRender(() => this.errorBox()?.nativeElement.scrollIntoView?.({ block: 'center' }), { injector: this.injector });
  }

  /** Why the email cannot go yet, or null. */
  private emailProblem(): string | null {
    const count = this.to().length + this.cc().length + this.bcc().length;
    if (this.to().length === 0) return 'Add at least one email address in To.';
    if (count > MAX_RECIPIENTS) return `Send to at most ${MAX_RECIPIENTS} addresses in total (To, Cc and Bcc).`;
    if (this.subject().trim() === '') return 'Enter a subject.';
    if (this.message().trim() === '') return 'Enter a message.';
    return null;
  }

  private questionProblem(): string | null {
    if (!this.askQuestions()) return null;
    if (this.askedCount() === 0) return 'Choose at least one question, or turn the questions off.';
    return questionsProblem(this.questions());
  }

  protected async submit(sendEmail: boolean): Promise<void> {
    if (this.busy()) return;
    if (this.ingredientIds().length === 0) {
      this.showError('Choose at least one ingredient.');
      return;
    }
    const questionProblem = this.questionProblem();
    if (questionProblem) {
      this.showError(questionProblem);
      return;
    }
    const problem = sendEmail ? this.emailProblem() : null;
    if (problem) {
      this.showError(problem);
      return;
    }
    this.busy.set(true);
    this.formError.set(null);
    this.emailWanted.set(sendEmail);
    try {
      const sent = await firstValueFrom(this.api.send(this.data.supplier.id, {
        ingredient_ids: this.ingredientIds(),
        certificate_type: this.certificateType(),
        ...(this.askQuestions() ? { questions: this.questions() } : {}),
        note: null,
        send_email: sendEmail,
        ...(sendEmail ? { email: { to: this.to(), cc: this.cc(), bcc: this.bcc(), subject: this.subject().trim(), message: this.message() } } : {}),
      }));
      this.sent.set(sent);
      this.dialogRef.updateSize(SENT_WIDTH);
    } catch (error) {
      this.showError(errorMessage(error, 'The request could not be sent. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected time(iso: string | null): string {
    return iso ? ukDateTime(iso) : '';
  }

  protected copy(): void {
    const link = this.sent()?.link;
    if (link && this.clipboard.copy(link)) {
      this.snackBar.open('Link copied.', 'Close', { duration: 3000 });
    }
  }
}
