/**
 * 22 Dec 2026 (Bilal): each person arranges their own dashboard: order, half or full width, hidden sections.
 * The ids match the backend's DashboardLayoutController::SECTIONS.
 */
export type SectionId = 'kpis' | 'actions' | 'certificates' | 'compliant' | 'ship' | 'changes' | 'expiring' | 'matrix';
export type SectionSize = 'half' | 'full';

export interface SectionPlace { readonly id: SectionId; readonly size: SectionSize; readonly hidden: boolean; }

export const SECTION_TITLES: Readonly<Record<SectionId, string>> = {
  kpis: 'Summary numbers',
  actions: 'Open actions',
  certificates: 'Certificates',
  compliant: 'Compliant products',
  ship: 'What is safe to ship',
  changes: 'Latest changes',
  expiring: 'Expiring in the next 60 days',
  matrix: 'Products by market',
};

/** The standard dashboard (as it was before 22 Dec 2026). */
export const DEFAULT_LAYOUT: readonly SectionPlace[] = [
  { id: 'kpis', size: 'full', hidden: false },
  { id: 'actions', size: 'full', hidden: false },
  { id: 'certificates', size: 'half', hidden: false },
  { id: 'compliant', size: 'half', hidden: false },
  { id: 'ship', size: 'half', hidden: false },
  { id: 'changes', size: 'half', hidden: false },
  { id: 'expiring', size: 'full', hidden: false },
  { id: 'matrix', size: 'full', hidden: false },
];

const IDS = new Set<string>(DEFAULT_LAYOUT.map((s) => s.id));

/** A saved layout made safe: unknown or repeated sections dropped, sections added since then shown at the end. */
export function mergeLayout(saved: readonly { id: string; size: string; hidden: boolean }[] | null): SectionPlace[] {
  if (!saved?.length) return DEFAULT_LAYOUT.map((s) => ({ ...s }));
  const seen = new Set<string>();
  const out: SectionPlace[] = [];
  for (const s of saved) {
    if (!IDS.has(s.id) || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({ id: s.id as SectionId, size: s.size === 'half' ? 'half' : 'full', hidden: s.hidden === true });
  }
  for (const s of DEFAULT_LAYOUT) if (!seen.has(s.id)) out.push({ ...s });
  return out;
}

/** Move a section up (-1) or down (+1) past the next shown section; hidden ones keep their place. */
export function moveSection(layout: readonly SectionPlace[], id: SectionId, dir: -1 | 1): SectionPlace[] {
  const list = [...layout];
  const from = list.findIndex((s) => s.id === id);
  if (from < 0) return list;
  let to = from + dir;
  while (to >= 0 && to < list.length && list[to].hidden) to += dir;
  if (to < 0 || to >= list.length) return list;
  [list[from], list[to]] = [list[to], list[from]];
  return list;
}

/** After a drag: the shown sections in their new order, the hidden ones after them. */
export function reorderShown(layout: readonly SectionPlace[], shownIds: readonly SectionId[], from: number, to: number): SectionPlace[] {
  const order = [...shownIds];
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  const byId = new Map(layout.map((s) => [s.id, s] as const));
  const shown = order.map((id) => byId.get(id)).filter((s): s is SectionPlace => !!s);
  return [...shown, ...layout.filter((s) => !order.includes(s.id))];
}

export function updateSection(layout: readonly SectionPlace[], id: SectionId, change: Partial<Omit<SectionPlace, 'id'>>): SectionPlace[] {
  return layout.map((s) => (s.id === id ? { ...s, ...change } : s));
}

export function isDefault(layout: readonly SectionPlace[]): boolean {
  return JSON.stringify(layout) === JSON.stringify(DEFAULT_LAYOUT);
}
