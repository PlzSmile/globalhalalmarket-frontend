import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { CertificateDetailPage } from './certificate-detail';
import { CertificatesApi } from '../../core/api/certificates-api';
import { BrowserNavigation } from '../../core/browser/navigation';
import { CertificateDetail } from '../../core/models/certificates';
import { settle } from '../../../testing/settle';

const CERT: CertificateDetail = { id: 1, status: 'pending', body: { id: 9, name: 'Halal Monitoring Committee' }, body_name_other: null,
  supplier: { id: 5, name: 'Acme Gelatin' }, certificate_number: 'HMC-1', scope: 'Gelatin', issued_on: '2026-01-10', expires_on: '2027-01-09',
  ingredients_count: 1, ingredients: [{ id: 3, name: 'Gelatin' }], file: { original_name: 'acme.pdf', size: 204800 },
  reviewed_by: null, reviewed_at: null, rejection_reason: null, created_at: null, from_upload_link: false };

function setup(api: Record<string, unknown> = {}, dialogResult: unknown = true) {
  const certificates = { get: vi.fn(() => of(CERT)), approve: vi.fn(() => of({ ...CERT, status: 'approved' })), reject: vi.fn(() => of({ ...CERT, status: 'rejected' })),
    archive: vi.fn(() => of(undefined)), restore: vi.fn(() => of({ ...CERT, archived_at: null })), downloadLink: vi.fn(() => of({ url: '/files/certificates/1?signature=x', expires_at: 'soon' })), ...api };
  const tab = { location: { href: '' }, opener: {} as unknown, close: vi.fn() };
  const navigation = { assign: vi.fn(), openTab: vi.fn(() => tab) };
  const snackBar = { open: vi.fn() };
  const dialog = { open: vi.fn(() => ({ afterClosed: () => of(dialogResult) })) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CertificatesApi, useValue: certificates },
      { provide: BrowserNavigation, useValue: navigation },
      { provide: MatDialog, useValue: dialog },
      { provide: MatSnackBar, useValue: snackBar },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(CertificateDetailPage);
  fixture.componentRef.setInput('id', '1');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const page = fixture.componentInstance as unknown as Record<string, any>;
  return { fixture, page, certificates, navigation, tab, snackBar, dialog, navigate, el: fixture.nativeElement as HTMLElement };
}

describe('CertificateDetailPage', () => {
  it('shows the details, dates, file and status', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    expect(el.querySelector('h1')?.textContent).toContain('Halal Monitoring Committee');
    expect(el.textContent).toContain('Acme Gelatin');
    expect(el.textContent).toContain('9 Jan 2027');
    expect(el.textContent).toContain('acme.pdf');
    expect(el.textContent).toContain('200 KB');
    expect(el.textContent).toContain('Pending review');
  });

  it('shows in which of my markets the certifier counts, before and in the approve question (27 Dec 2026)', async () => {
    const markets = [{ code: 'JAKIM', authority: 'JAKIM', accepted: true, status_label: 'Recognised' }, { code: 'MOIAT', authority: 'MoIAT', accepted: false, status_label: 'Suspended' }];
    const { fixture, el, dialog } = setup({ get: vi.fn(() => of({ ...CERT, markets })) }, false);
    await settle(fixture);
    expect(el.querySelector('[data-test="market-JAKIM"]')?.textContent).toContain('Accepted');
    expect(el.querySelector('[data-test="market-MOIAT"]')?.textContent).toContain('Not accepted (Suspended)');
    expect(el.querySelector('[data-test="next-step"]')?.textContent).toContain('press Approve');
    (el.querySelector('[data-test="approve"]') as HTMLButtonElement).click();
    const data = (dialog.open.mock.calls[0] as unknown[])[1] as { data: { message: string } };
    expect(data.data.message).toMatch(/Accepted in: .*Malaysia.* Not accepted in: .*(UAE|Emirates)/);

    TestBed.resetTestingModule();
    const approved = setup({ get: vi.fn(() => of({ ...CERT, status: 'approved', expires_on: '2099-01-09', markets })) });
    await settle(approved.fixture);
    expect(approved.el.querySelector('[data-test="next-step"]')?.textContent).toContain('Ask Acme Gelatin for a certificate from a Halal Certifier accepted there');
  });

  it('asks to match a typed certifier name to the official lists (27 Dec 2026)', async () => {
    const typed = { ...CERT, body: null, body_name_other: 'Halal Food Authority', body_suggestions: [{ id: 40, name: 'Halal Food Authority Ltd. (HFA)' }] };
    const { fixture, el, dialog } = setup({ get: vi.fn(() => of(typed)) }, undefined);
    await settle(fixture);
    expect(el.querySelector('[data-test="next-step"]')?.textContent).toContain('"Halal Food Authority" is not matched to the official lists yet');
    (el.querySelector('[data-test="use-body"]') as HTMLButtonElement).click();
    expect((dialog.open.mock.calls[0] as unknown[])[1]).toMatchObject({ data: { certificate: { id: 1 }, body: { id: 40 } } });

    TestBed.resetTestingModule();
    const none = setup({ get: vi.fn(() => of({ ...typed, body_suggestions: [] })) });
    await settle(none.fixture);
    expect(none.el.querySelector('[data-test="next-step"]')?.textContent).toContain('If it is not there, no market accepts it');
  });

  it('opens the what-if for the certifier (21 Dec 2026)', async () => {
    const { fixture, el, dialog } = setup();
    await settle(fixture);

    (el.querySelector('[data-test="what-if"]') as HTMLButtonElement).click();
    const data = (dialog.open.mock.calls[0] as unknown[])[1] as { data: { bodyId: number; bodyName: string } };
    expect(data.data).toEqual({ bodyId: 9, bodyName: 'Halal Monitoring Committee' });
  });

  it('links to the certifier\'s own check page only when it has one (23 Dec 2026)', async () => {
    const url = 'https://certifier.example/check';
    const { fixture, el } = setup({ get: vi.fn(() => of({ ...CERT, body: { ...CERT.body, check_url: url } })) });
    await settle(fixture);
    const link = el.querySelector('[data-test="verify"]') as HTMLAnchorElement;
    expect([link.getAttribute('href'), link.target, link.rel]).toEqual([url, '_blank', 'noopener noreferrer']);

    TestBed.resetTestingModule();
    const without = setup();
    await settle(without.fixture);
    expect(without.el.querySelector('[data-test="verify"]')).toBeNull();
  });

  it('downloads through a fresh signed link without storing it', async () => {
    const { fixture, page, certificates, navigation } = setup();
    await settle(fixture);
    await page['download']();
    expect(certificates.downloadLink).toHaveBeenCalledWith(1);
    expect(navigation.assign).toHaveBeenCalledWith('/files/certificates/1?signature=x');
  });

  it('approves, and rejects with a reason from the dialog', async () => {
    const { fixture, page, certificates, snackBar, dialog } = setup();
    await settle(fixture);
    await page['approve']();
    const confirm = (dialog.open.mock.calls[0] as unknown[])[1] as { data: { title: string; tone: string } };
    expect(confirm.data.title).toBe('Approve this certificate?'); // asks first (Bilal, 16 Dec 2026)
    expect(confirm.data.tone).toBe('primary');
    expect(certificates.approve).toHaveBeenCalledWith(1);
    expect(snackBar.open).toHaveBeenCalledWith('Certificate approved.', 'Close', { duration: 4000 });
    await page['reject']();
    const data = (dialog.open.mock.calls[1] as unknown[])[1] as { data: { save: (reason: string) => unknown } };
    data.data.save('Unreadable scan');
    expect(certificates.reject).toHaveBeenCalledWith(1, 'Unreadable scan');
  });

  it('archives after confirming and goes back to the list', async () => {
    const { fixture, page, certificates, navigate, dialog, snackBar } = setup();
    await settle(fixture);
    await page['archiveCertificate']();
    const data = (dialog.open.mock.calls[0] as unknown[])[1] as { data: { title: string; message: string } };
    expect(data.data.title).toBe('Archive this certificate?');
    expect(data.data.message).toContain('The PDF and its details are kept');
    expect(certificates.archive).toHaveBeenCalledWith(1);
    expect(navigate).toHaveBeenCalledWith(['/certificates']);
    expect(snackBar.open).toHaveBeenCalledWith('Certificate archived.', 'Close', { duration: 4000 });
  });

  it('shows an archived certificate read-only with a restore button', async () => {
    const archived = { ...CERT, archived_at: '2026-09-30T10:00:00+00:00' };
    const { fixture, page, certificates, el } = setup({ get: vi.fn(() => of(archived)) });
    await settle(fixture);
    expect(el.querySelector('[data-test="archived"]')?.textContent).toContain('Archived on 30 Sep 2026');
    expect(el.querySelector('[data-test="approve"]')).toBeNull();
    expect(el.querySelector('[data-test="edit"]')).toBeNull();
    expect(el.querySelector('[data-test="download"]')).not.toBeNull();
    await page['restore']();
    expect(certificates.restore).toHaveBeenCalledWith(1);
  });

  it('shows not found', async () => {
    const { fixture, el } = setup({ get: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))) });
    await settle(fixture);
    expect(el.textContent).toContain('Certificate not found');
  });

  it('shows who reviewed it and when, without a stray space', async () => {
    const reviewed = { ...CERT, status: 'approved' as const, reviewed_by: { id: 2, name: 'Ana Reviewer' }, reviewed_at: '2026-09-29T09:00:00+00:00' };
    const { fixture, el } = setup({ get: vi.fn(() => of(reviewed)) });
    await settle(fixture);
    expect(el.textContent?.replace(/\s+/g, ' ')).toContain('Ana Reviewer, 29 Sep 2026');
  });

  it('only follows download links to the certificate file route', async () => {
    const { fixture, page, navigation, snackBar } = setup({ downloadLink: vi.fn(() => of({ url: 'https://evil.example/x.pdf', expires_at: 'soon' })) });
    await settle(fixture);
    await page['download']();
    expect(navigation.assign).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledWith('The PDF could not be downloaded. Please try again.', 'Close', { duration: 6000 });
  });

  it('says when the supplier uploaded the certificate through a link', async () => {
    const { fixture, el } = setup({ get: vi.fn(() => of({ ...CERT, from_upload_link: true, created_at: '2026-09-29T09:00:00+00:00' })) });
    await settle(fixture);
    expect(el.querySelector('[data-test="from-link"]')?.textContent).toContain('Uploaded by the supplier through an upload link');
    expect(el.querySelector('[data-test="added"]')?.textContent).toContain('29 Sep 2026, sent by the supplier');
  });
  it('shows the virus check progress, re-checks by itself and offers the download once the file is clean', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-30T21:00:30Z'));
      const pending = { ...CERT, created_at: '2026-10-30T21:00:00Z', file: { ...CERT.file, scan: 'pending' as const } };
      const get = vi.fn().mockReturnValueOnce(of(pending)).mockReturnValueOnce(of(pending)).mockReturnValue(of({ ...pending, file: { ...CERT.file, scan: 'clean' as const } }));
      const { fixture, el, snackBar } = setup({ get });
      await settle(fixture);
      expect(el.querySelector('[data-test="download"]')).toBeNull();
      expect(el.querySelector('[data-test="scan-refresh"]')).toBeNull(); // it checks by itself
      expect(el.querySelector('[data-test="scan-pending"]')?.textContent).toContain('about 60 seconds left');
      expect(el.querySelector('mat-progress-bar')?.getAttribute('aria-valuenow')).toBe('33');

      await vi.advanceTimersByTimeAsync(10_000);
      await settle(fixture);
      expect(get).toHaveBeenCalledTimes(2);
      expect(el.querySelector('[data-test="scan-pending"]')?.textContent).toContain('about 50 seconds left');

      await vi.advanceTimersByTimeAsync(10_000);
      await settle(fixture);
      expect(get).toHaveBeenCalledTimes(3);
      expect(el.querySelector('[data-test="scan-pending"]')).toBeNull();
      expect(el.querySelector('[data-test="download"]')).not.toBeNull();
      expect(snackBar.open).toHaveBeenCalledWith('File checked: no viruses found. You can download it now.', 'Close', { duration: 4000 });

      await vi.advanceTimersByTimeAsync(30_000);
      expect(get).toHaveBeenCalledTimes(3); // stopped
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops re-checking after 10 minutes and offers Check again', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      const pending = { ...CERT, created_at: null, file: { ...CERT.file, scan: 'pending' as const } };
      const get = vi.fn(() => of(pending));
      const { fixture, el } = setup({ get });
      await settle(fixture);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      await settle(fixture);
      expect(el.querySelector('[data-test="scan-pending"]')?.textContent).toContain('taking longer than usual');
      const calls = get.mock.calls.length;
      (el.querySelector('[data-test="scan-refresh"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(get.mock.calls.length).toBe(calls + 1);
      expect(el.querySelector('[data-test="scan-refresh"]')).toBeNull(); // watching again
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows Downloading with a spinner while the download starts', async () => {
    const { fixture, page, el } = setup({ get: vi.fn(() => of({ ...CERT, file: { ...CERT.file, scan: 'clean' as const } })) });
    await settle(fixture);
    await page['download']();
    fixture.detectChanges();
    const button = el.querySelector('[data-test="download"]') as HTMLButtonElement;
    expect(button.textContent).toContain('Downloading');
    expect(button.querySelector('hs-loader')).not.toBeNull();
    expect(button.disabled).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, CertificateDetailPage.DOWNLOAD_FEEDBACK_MS + 50));
    fixture.detectChanges();
    expect(button.textContent).toContain('Download PDF');
  });

  it('explains a file that failed or has no virus check result, with no download', async () => {
    for (const [scan, text] of [['infected', 'failed the virus check and was deleted'], ['failed', 'could not be checked for viruses']] as const) {
      TestBed.resetTestingModule();
      const { fixture, el } = setup({ get: vi.fn(() => of({ ...CERT, file: { ...CERT.file, scan } })) });
      await settle(fixture);
      expect(el.querySelector('[data-test="download"]')).toBeNull();
      expect(el.querySelector('[data-test="scan-refresh"]')).toBeNull();
      expect(el.querySelector(`[data-test="scan-${scan}"]`)?.textContent).toContain(text);
    }
  });
  // 16 Dec 2026 (Bilal): a View button with an eye icon opens the PDF in a new tab; nothing is downloaded.
  it('opens the PDF in a new tab through a fresh view link', async () => {
    const { fixture, page, certificates, navigation, tab, el } = setup({ get: vi.fn(() => of({ ...CERT, file: { ...CERT.file, scan: 'clean' } })) });
    await settle(fixture);
    expect(el.querySelector('[data-test="view"]')?.textContent).toContain('View PDF');
    await page['view']();
    expect(navigation.openTab).toHaveBeenCalled();
    expect(certificates.downloadLink).toHaveBeenCalledWith(1, true);
    expect(tab.location.href).toBe('/files/certificates/1?signature=x');
    expect(navigation.assign).not.toHaveBeenCalled();
  });

  it('closes the new tab and explains when the view link fails or points elsewhere', async () => {
    const { fixture, page, tab, snackBar } = setup({ downloadLink: vi.fn(() => of({ url: 'https://evil.example/x.pdf', expires_at: 'soon' })) });
    await settle(fixture);
    await page['view']();
    expect(tab.close).toHaveBeenCalled();
    expect(tab.location.href).toBe('');
    expect(snackBar.open).toHaveBeenCalledWith('The PDF could not be opened. Please try again.', 'Close', { duration: 6000 });
  });

  // 16 Dec 2026 (Bilal): no "Certificate number —" row when no number was saved.
  it('hides the certificate number row when no number was saved', async () => {
    const { fixture, el } = setup({ get: vi.fn(() => of({ ...CERT, certificate_number: null })) });
    await settle(fixture);
    expect(el.textContent).not.toContain('Certificate number');
  });

  it('shows the certificate number when there is one', async () => {
    const { fixture, el } = setup();
    await settle(fixture);
    expect(el.textContent).toContain('Certificate number');
    expect(el.textContent).toContain('HMC-1');
  });
  it('does not approve when the confirmation is cancelled', async () => {
    const { fixture, page, certificates } = setup({}, false);
    await settle(fixture);
    await page['approve']();
    expect(certificates.approve).not.toHaveBeenCalled();
  });
});
