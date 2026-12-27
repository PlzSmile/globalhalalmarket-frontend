import { CertificateStatus } from './certificates';
import { RequestedIngredient } from './upload-requests';

/** Halal questions sent with an upload link (25 Dec 2026). Mirrors HalalQuestionList and SupplierQuestionnaireResource. */
export type QuestionnaireStatus = 'waiting' | 'not_answered' | 'answered';

export interface QuestionnaireItem {
  readonly key: string;
  /** The full question as the supplier saw it. */
  readonly text: string;
  readonly answer: string | null;
  /** The answer in words, as the supplier saw it (26 Dec 2026: the customer can change the answers). */
  readonly answer_label: string | null;
  /** An answer the customer wants to look at: it gets a Check tag. */
  readonly check: boolean;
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
  /** 26 Dec 2026: who followed up the answers with a Check tag. */
  readonly followed_up?: { readonly at: string; readonly by: string | null; readonly note?: string | null } | null;
  readonly questions: readonly QuestionnaireItem[];
  readonly requested_by: string | null;
  readonly ingredients: readonly RequestedIngredient[];
  readonly type: string;
  readonly other_types: readonly string[];
  readonly certificates: readonly QuestionnaireCertificate[];
}

/** 27 Dec 2026: one row of the Follow-ups page. To do: all open answers of a supplier, newest first; done: one set. */
export type FollowUpState = 'todo' | 'done';
export interface FollowUpRow {
  readonly supplier: { readonly id: number; readonly name: string; readonly archived: boolean };
  readonly sets: readonly SupplierQuestionnaire[];
}

export interface AnswerOption {
  readonly label: string;
  readonly check: boolean;
}

/** One question of the company's own list; key null = just added here. */
export interface QuestionDraft {
  readonly key: string | null;
  readonly text: string;
  readonly ask: boolean;
  readonly options: readonly AnswerOption[];
}

export interface HalalQuestionLists {
  /** The company's own list (our standard one until they change it). */
  readonly questions: readonly QuestionDraft[];
  readonly standard: readonly QuestionDraft[];
}

export const MAX_ASKED_QUESTIONS = 10;
export const MAX_KEPT_QUESTIONS = 20;
export const MAX_QUESTION_TEXT = 200;
export const MIN_ANSWERS = 2;
export const MAX_ANSWERS = 5;
export const MAX_ANSWER_TEXT = 40;
export const MAX_FOLLOW_UP_NOTE = 1000;

/** What stops the list from being saved or sent, or null. */
export function questionsProblem(questions: readonly QuestionDraft[]): string | null {
  if (questions.filter((q) => q.ask).length > MAX_ASKED_QUESTIONS) return `Ask at most ${MAX_ASKED_QUESTIONS} questions at once.`;
  if (questions.some((q) => q.text.trim() === '')) return 'Write the question, or remove it.';
  for (const [i, q] of questions.entries()) {
    const labels = q.options.map((o) => o.label.trim().toLowerCase());
    if (labels.includes('')) return `Question ${i + 1}: write the answer, or remove it.`;
    if (new Set(labels).size < labels.length) return `Question ${i + 1}: two answers are the same. Change one of them.`;
  }
  return null;
}

/** Questions the customer added can be removed; our standard ones are only unticked. */
export const isOwnQuestion = (q: QuestionDraft): boolean => q.key === null || q.key.startsWith('own_');
