/** Halal questions sent with an upload link (25 Dec 2026). Mirrors App\Enums\HalalQuestion and SupplierQuestionnaireResource. */
export type HalalQuestionKey = 'dedicated_line' | 'cleaned_between' | 'cleaning_records' | 'stored_apart' | 'traceable' | 'inputs_certified' | 'responsible_person' | 'tells_changes';
export type HalalAnswer = 'yes' | 'no' | 'na';
export type QuestionnaireStatus = 'waiting' | 'not_answered' | 'answered';

export interface QuestionnaireItem {
  readonly key: HalalQuestionKey;
  /** The full question as the supplier saw it. */
  readonly text: string;
  readonly answer: HalalAnswer | null;
  readonly comment: string | null;
}

export interface SupplierQuestionnaire {
  readonly id: number;
  readonly status: QuestionnaireStatus;
  readonly asked_at: string | null;
  readonly answered_at: string | null;
  readonly questions: readonly QuestionnaireItem[];
}

export const HALAL_ANSWERS: Record<HalalAnswer, string> = { yes: 'Yes', no: 'No', na: 'Does not apply' };

/** Short names for the Send email window; the supplier sees the full question. */
export const HALAL_QUESTIONS: readonly { readonly key: HalalQuestionKey; readonly label: string }[] = [
  { key: 'dedicated_line', label: 'Line used only for halal products' },
  { key: 'cleaned_between', label: 'Shared line cleaned before each halal run' },
  { key: 'cleaning_records', label: 'Written cleaning records' },
  { key: 'stored_apart', label: 'Halal goods stored and moved apart' },
  { key: 'traceable', label: 'Batches traced to raw materials' },
  { key: 'inputs_certified', label: 'Their own suppliers hold halal certificates' },
  { key: 'responsible_person', label: 'Someone responsible for halal' },
  { key: 'tells_changes', label: 'Tells you before changes' },
];
