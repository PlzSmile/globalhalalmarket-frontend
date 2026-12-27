import { SupplierScorecard } from '../app/core/models/scorecard';

/** Sample scorecard for the specs. */
export const SCORECARD: SupplierScorecard = {
  standing: 'attention', reasons: ['No reply to your request for 9 days', '1 answer to check'],
  certificates: { valid: 3, expiring: 1, expired: 0, missing: 0, waiting: 0 }, reply_days: 4, replies: 5, answers_to_check: 1, check_request_ids: [21], checks_until: '2026-12-20T10:00:00+00:00',
};
