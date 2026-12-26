import { ActionItem } from '../app/core/models/actions';

/** Sample action for the specs. Never export it from a spec: files share a worker, so an imported spec counts as empty. */
export const ACTION: ActionItem = {
  id: 7, product: { id: 3, name: 'Chicken nuggets' }, market: { code: 'JAKIM', short_name: 'JAKIM' },
  status_at_open: 'red', worst_status: 'red', current_status: 'red', reason: 'No approved certificate for Gelatin',
  owner: null, due_on: null, overdue: false, note: null, opened_at: '2026-12-21T10:00:00+00:00',
  closed_at: null, closed_reason: null, closed_label: null,
};
