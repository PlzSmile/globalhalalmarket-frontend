import { CertificateType } from './certificates';
import { NamedRef } from './catalogue';
import { EmailDraftInput } from './email-templates';
import { QuestionDraft } from './questionnaires';

/** Mirrors App\Http\Resources\UploadRequestResource. */
export type UploadRequestStatus = 'open' | 'closed' | 'expired';
export type UploadClosedReason = 'finished' | 'covered' | 'limit' | 'cancelled' | 'replaced';

export type UploadEmailStatus = 'sent' | 'failed' | 'not_sent';

export interface UploadRequestEmail {
  readonly status: UploadEmailStatus;
  readonly to: string | null;
  readonly at: string | null;
}

/** A requested ingredient and whether a certificate for it came with this link (25 Dec 2026). */
export interface RequestedIngredient extends NamedRef { readonly received: boolean; }

/** Known only once something was sent (any type); a link closed as "all covered" misses nothing. */
export function missingIngredients(ingredients: readonly RequestedIngredient[], sent: boolean, closedReason: UploadClosedReason | null): readonly RequestedIngredient[] {
  return closedReason === 'covered' || !sent ? [] : ingredients.filter((i) => !i.received);
}

export interface UploadRequestItem {
  readonly id: number;
  readonly status: UploadRequestStatus;
  readonly closed_reason: UploadClosedReason | null;
  readonly ingredients: readonly RequestedIngredient[];
  /** The type asked for, as in a sentence ("halal", "IFS Food"), and the types that came but were not asked for (26 Dec 2026). */
  readonly type: string;
  readonly other_types: readonly string[];
  readonly note: string | null;
  readonly expires_at: string;
  readonly emailed_to_saved_address: boolean;
  /** Where and when the email went, or that it failed (4 Nov 2026). */
  readonly email: UploadRequestEmail;
  /** Open and the link can be shown again (5 Nov 2026). */
  readonly can_copy_link: boolean;
  readonly uploads_count: number;
  readonly max_uploads: number;
  readonly created_at: string | null;
  readonly requested_by: NamedRef | null;
}

/** Only the response to sending contains the link (it is never shown again). */
export interface SentUploadRequest extends UploadRequestItem { readonly link: string; }

export interface SendUploadRequestInput {
  readonly ingredient_ids: readonly number[];
  /** 19 Nov 2026: what the request asks for; halal when left out. */
  readonly certificate_type?: CertificateType;
  /** 25 Dec 2026: the company's list of halal questions; the ticked ones go to the supplier. None when left out. */
  readonly questions?: readonly QuestionDraft[];
  readonly note: string | null;
  readonly send_email: boolean;
  /** 12 Nov 2026: the "Send email" dialog; without it the saved template goes to the supplier's address. */
  readonly email?: EmailDraftInput;
}

export const CLOSED_REASON_TEXT: Record<UploadClosedReason, string> = {
  finished: 'Finished by supplier',
  covered: 'All ingredients covered',
  limit: '5 certificates reached',
  cancelled: 'Cancelled',
  replaced: 'Replaced by a newer link',
};
