import { CertificateStatus } from './certificates';
import { RequestedIngredient } from './upload-requests';

/** Halal questions sent with an upload link (25 Dec 2026). Mirrors HalalQuestionList and SupplierQuestionnaireResource. */
export type HalalAnswer = 'yes' | 'no' | 'na';
export type QuestionnaireStatus = 'waiting' | 'not_answered' | 'answered';

export interface QuestionnaireItem {
  readonly key: string;
  /** The full question as the supplier saw it. */
  readonly text: string;
  readonly answer: HalalAnswer | null;
  readonly comment: string | null;
}

/** A certificate the supplier sent with the same link. */
export interface QuestionnaireCertificate {
  readonly id: number;
  readonly name: string;
  readonly type_label: string;
  readonly status: CertificateStatus;
  readonly expires_on: string;
  readonly created_at: string | null;
}

export interface SupplierQuestionnaire {
  readonly id: number;
  readonly status: QuestionnaireStatus;
  readonly asked_at: string | null;
  readonly answered_at: string | null;
  readonly questions: readonly QuestionnaireItem[];
  readonly requested_by: string | null;
  readonly ingredients: readonly RequestedIngredient[];
  readonly type: string;
  readonly other_types: readonly string[];
  readonly certificates: readonly QuestionnaireCertificate[];
}

export const HALAL_ANSWERS: Record<HalalAnswer, string> = { yes: 'Yes', no: 'No', na: 'Does not apply' };

/** One question of the company's own list; key null = just added here. */
export interface QuestionDraft {
  readonly key: string | null;
  readonly text: string;
  readonly ask: boolean;
}

export interface HalalQuestionLists {
  /** The company's own list (our standard one until they change it). */
  readonly questions: readonly QuestionDraft[];
  readonly standard: readonly QuestionDraft[];
}

export const MAX_ASKED_QUESTIONS = 10;
export const MAX_KEPT_QUESTIONS = 20;
export const MAX_QUESTION_TEXT = 200;

/** Questions the customer added can be removed; our standard ones are only unticked. */
export const isOwnQuestion = (q: QuestionDraft): boolean => q.key === null || q.key.startsWith('own_');
