import { DEFAULT_LAYOUT, SectionId, isDefault, mergeLayout, moveSection, reorderShown, updateSection } from './layout';

const ids = (l: readonly { id: string }[]) => l.map((s) => s.id);

describe('dashboard layout', () => {
  it('uses the standard layout when nothing is saved', () => {
    expect(mergeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(isDefault(mergeLayout([]))).toBe(true);
  });

  it('keeps the saved order, drops unknown and repeated sections, adds new ones at the end', () => {
    const merged = mergeLayout([
      { id: 'matrix', size: 'half', hidden: false },
      { id: 'old-thing', size: 'full', hidden: false },
      { id: 'matrix', size: 'full', hidden: true },
      { id: 'kpis', size: 'full', hidden: true },
    ]);
    expect(ids(merged).slice(0, 2)).toEqual(['matrix', 'kpis']);
    expect(merged[0]).toEqual({ id: 'matrix', size: 'half', hidden: false });
    expect(merged[1].hidden).toBe(true);
    expect(merged).toHaveLength(DEFAULT_LAYOUT.length);
  });

  it('moves past hidden sections and stops at the ends', () => {
    let l = updateSection(DEFAULT_LAYOUT, 'certificates', { hidden: true });
    l = moveSection(l, 'compliant', -1); // jumps over hidden certificates
    expect(ids(l).slice(0, 4)).toEqual(['kpis', 'compliant', 'certificates', 'actions']);
    expect(moveSection(DEFAULT_LAYOUT, 'kpis', -1)).toEqual(DEFAULT_LAYOUT);
    expect(ids(moveSection(DEFAULT_LAYOUT, 'matrix', 1)).at(-1)).toBe('matrix');
  });

  it('applies a drag to the shown sections and keeps hidden ones', () => {
    const l = updateSection(DEFAULT_LAYOUT, 'actions', { hidden: true });
    const shown = l.filter((s) => !s.hidden).map((s) => s.id) as SectionId[];
    const next = reorderShown(l, shown, shown.indexOf('matrix'), 0);
    expect(ids(next)[0]).toBe('matrix');
    expect(next.find((s) => s.id === 'actions')?.hidden).toBe(true);
    expect(next).toHaveLength(DEFAULT_LAYOUT.length);
  });
});
