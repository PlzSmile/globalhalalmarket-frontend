import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators, FormControl } from '@angular/forms';
import { catchError, firstValueFrom, of } from 'rxjs';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { CountriesApi } from '../../core/api/countries-api';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { Country, SUPPLIER_TYPES, SupplierDetail, SupplierType } from '../../core/models/catalogue';
import { collapseSpaces } from '../../shared/forms/normalise';
import { applyServerErrorsOr, clearServerErrors, serverError } from '../../shared/forms/server-errors';

/** Same size wherever the dialog opens (suppliers list, supplier page, product page). */
export const SUPPLIER_DIALOG_SIZE = { autoFocus: 'first-tabbable', width: '760px', maxWidth: 'calc(100vw - 32px)' } as const;

/** Optional one-line text fields: blank is sent as null. */
const TEXTS = ['supplier_code', 'registration_number', 'website', 'contact_name', 'contact_role', 'contact_phone', 'address', 'city', 'postcode'] as const;

/** name: already typed for a new supplier (product page). */
export interface SupplierDialogData { readonly supplier: SupplierDetail | null; readonly name?: string; }

/** The country field holds a Country (picked) or text (typing); only a picked country or empty is valid. */
function countryPicked(control: AbstractControl<Country | string>): ValidationErrors | null {
  const value = control.value;
  return value === '' || typeof value === 'object' ? null : { country: true };
}

@Component({
  selector: 'hs-supplier-dialog',
  imports: [ReactiveFormsModule, MatAutocompleteModule, MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule],
  template: `
    <h2 mat-dialog-title>{{ data.supplier ? 'Edit supplier' : 'Add supplier' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content class="fields">
        @if (formError(); as message) { <p class="notice notice--error" role="alert">{{ message }}</p> }
        <p class="intro">Only the name is required. You can add the rest later.</p>
        <fieldset class="group">
          <legend class="group__title">Company</legend>
          <mat-form-field appearance="outline" class="wide">
            <mat-label>Supplier company name</mat-label>
            <input matInput formControlName="name" maxlength="160" required cdkFocusInitial />
            @if (form.controls.name.hasError('required')) { <mat-error>Enter the supplier's name.</mat-error> }
            @else if (serverError(form.controls.name); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Supplier type</mat-label>
            <mat-select formControlName="supplier_type">
              <mat-option value="">Not set</mat-option>
              @for (type of types; track type.value) { <mat-option [value]="type.value">{{ type.label }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Your supplier code</mat-label>
            <input matInput formControlName="supplier_code" maxlength="60" autocomplete="off" />
            @if (serverError(form.controls.supplier_code); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Company registration number</mat-label>
            <input matInput formControlName="registration_number" maxlength="60" autocomplete="off" />
            @if (serverError(form.controls.registration_number); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Website</mat-label>
            <input matInput formControlName="website" maxlength="255" autocomplete="off" inputmode="url" placeholder="example.com" />
            @if (serverError(form.controls.website); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
        </fieldset>
        <fieldset class="group">
          <legend class="group__title">Contact person</legend>
          <mat-form-field appearance="outline">
            <mat-label>Contact name</mat-label>
            <input matInput formControlName="contact_name" maxlength="120" autocomplete="off" />
            @if (serverError(form.controls.contact_name); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Job title</mat-label>
            <input matInput formControlName="contact_role" maxlength="120" autocomplete="off" />
            @if (serverError(form.controls.contact_role); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Contact email</mat-label>
            <input matInput type="email" formControlName="contact_email" maxlength="254" autocomplete="off" />
            <mat-hint>Needed to send upload links for certificates.</mat-hint>
            @if (form.controls.contact_email.hasError('email')) { <mat-error>Enter a valid email address.</mat-error> }
            @else if (serverError(form.controls.contact_email); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Phone</mat-label>
            <input matInput formControlName="contact_phone" maxlength="40" autocomplete="off" type="tel" />
            @if (serverError(form.controls.contact_phone); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
        </fieldset>
        <fieldset class="group">
          <legend class="group__title">Address</legend>
          <mat-form-field appearance="outline" class="wide">
            <mat-label>Address</mat-label>
            <input matInput formControlName="address" maxlength="255" autocomplete="off" />
            @if (serverError(form.controls.address); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>City</mat-label>
            <input matInput formControlName="city" maxlength="120" autocomplete="off" />
            @if (serverError(form.controls.city); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Postcode</mat-label>
            <input matInput formControlName="postcode" maxlength="20" autocomplete="off" />
            @if (serverError(form.controls.postcode); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Country</mat-label>
            <input matInput formControlName="country" [matAutocomplete]="countries" autocomplete="off" />
            <mat-autocomplete #countries="matAutocomplete" [displayWith]="displayCountry">
              @for (country of filteredCountries(); track country.code) {
                <mat-option [value]="country">{{ country.name }}</mat-option>
              }
            </mat-autocomplete>
            @if (form.controls.country.hasError('country')) { <mat-error>Choose a country from the list.</mat-error> }
            @else if (serverError(form.controls.country); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
        </fieldset>
        <fieldset class="group">
          <legend class="group__title">Notes</legend>
          <mat-form-field appearance="outline" class="wide">
            <mat-label>Notes for your team</mat-label>
            <textarea matInput formControlName="notes" rows="3" maxlength="2000"></textarea>
            <mat-hint>Only your company sees this.</mat-hint>
            @if (serverError(form.controls.notes); as message) { <mat-error>{{ message }}</mat-error> }
          </mat-form-field>
        </fieldset>
        <mat-checkbox [formControl]="autoChase" class="chase" data-test="auto-chase">
          Ask this supplier automatically for the renewed halal certificate before it expires, on the day set in Settings › Reminders (needs a contact email).
        </mat-checkbox>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" class="btn" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" class="btn" [disabled]="busy()" data-test="save-supplier">Save</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    /* 22 Dec 2026 (Bilal): every supplier detail, in groups; two columns from 768px. */
    .fields { display: grid; gap: var(--space-4); }
    .fields mat-form-field { width: 100%; }
    .intro { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
    .group { display: grid; gap: var(--space-2) var(--space-3); min-width: 0; margin: 0; padding: 0; border: 0; }
    .group__title { padding: 0; margin-bottom: var(--space-3); font-weight: var(--weight-semibold); color: var(--color-text); }
    @media (min-width: 768px) { .group { grid-template-columns: repeat(2, minmax(0, 1fr)); } .wide { grid-column: 1 / -1; } }
    .btn { min-height: var(--touch-target); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplierDialog {
  protected readonly data = inject<SupplierDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<SupplierDialog, SupplierDetail>>(MatDialogRef);
  private readonly api = inject(SuppliersApi);
  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly serverError = serverError;
  protected readonly busy = signal(false);
  /** Phase 6b: a separate control (the main form keeps its shape). */
  protected readonly autoChase = new FormControl(this.data.supplier?.auto_chase ?? true, { nonNullable: true });
  protected readonly formError = signal<string | null>(null);

  protected readonly form = this.fb.group({
    name: [this.data.supplier?.name ?? this.data.name ?? '', [Validators.required, Validators.maxLength(160)]],
    contact_email: [this.data.supplier?.contact_email ?? '', [Validators.email, Validators.maxLength(254)]],
    supplier_type: this.fb.control<SupplierType | ''>(this.data.supplier?.supplier_type ?? ''),
    supplier_code: [this.data.supplier?.supplier_code ?? ''],
    registration_number: [this.data.supplier?.registration_number ?? ''],
    website: [this.data.supplier?.website ?? ''],
    contact_name: [this.data.supplier?.contact_name ?? ''],
    contact_role: [this.data.supplier?.contact_role ?? ''],
    contact_phone: [this.data.supplier?.contact_phone ?? ''],
    address: [this.data.supplier?.address ?? ''],
    city: [this.data.supplier?.city ?? ''],
    postcode: [this.data.supplier?.postcode ?? ''],
    notes: [this.data.supplier?.notes ?? ''],
    country: this.fb.control<Country | string>(this.data.supplier?.country ?? '', countryPicked),
  });

  // A failed request must not break the dialog (a toSignal of an errored observable throws when read).
  private readonly countries = toSignal(inject(CountriesApi).list().pipe(catchError(() => of([] as readonly Country[]))), { initialValue: [] as readonly Country[] });
  private readonly countryValue = toSignal(this.form.controls.country.valueChanges, { initialValue: this.form.controls.country.value });
  protected readonly filteredCountries = computed(() => {
    const value = this.countryValue();
    const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return this.countries().filter((c) => !text || c.name.toLowerCase().includes(text)).slice(0, 50);
  });
  protected readonly types = (Object.keys(SUPPLIER_TYPES) as SupplierType[]).map((value) => ({ value, label: SUPPLIER_TYPES[value] }));
  protected readonly displayCountry = (value: Country | string | null): string => (typeof value === 'string' ? value : value?.name ?? '');

  protected async save(): Promise<void> {
    if (this.busy()) {
      return;
    }
    clearServerErrors(this.form);
    this.formError.set(null);
    const name = collapseSpaces(this.form.controls.name.value);
    const email = collapseSpaces(this.form.controls.contact_email.value);
    const country = this.form.controls.country.value;
    this.form.patchValue({ name, contact_email: email, country: typeof country === 'string' ? collapseSpaces(country) : country });
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    try {
      const picked = this.form.controls.country.value;
      const texts = Object.fromEntries(TEXTS.map((key) => [key, collapseSpaces(this.form.controls[key].value) || null])) as Record<(typeof TEXTS)[number], string | null>;
      const input = {
        ...texts, supplier_type: this.form.controls.supplier_type.value || null, notes: this.form.controls.notes.value.trim() || null,
        name, contact_email: email === '' ? null : email, country_code: typeof picked === 'object' ? picked.code : null, auto_chase: this.autoChase.value,
      };
      const supplier = this.data.supplier;
      this.dialogRef.close(await firstValueFrom(supplier ? this.api.update(supplier.id, input) : this.api.create(input)));
    } catch (error) {
      this.formError.set(applyServerErrorsOr(this.form, error, 'The supplier could not be saved. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
