/** What is wrong, without the advice after it ("If you no longer buy from this supplier, …"). Older saved texts used a dash. */
export const shortReason = (reason: string): string => reason.replace(/(\.| \u2014) if you no longer buy.*$/i, '');
