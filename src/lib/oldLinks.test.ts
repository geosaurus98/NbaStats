import { describe, expect, it } from 'vitest';
import { movedLink } from './oldLinks';

const at = (page: Parameters<typeof movedLink>[0], q: string) => movedLink(page, new URLSearchParams(q));

describe('old links to merged views', () => {
  it('sends each one to its new home', () => {
    expect(at('insights', 'tab=clutchshots')).toBe('/insights?tab=clutch&view=shots');
    expect(at('insights', 'tab=rest')).toBe('/rankings?tab=rest&view=players');
    expect(at('insights', 'tab=styles')).toBe('/rankings?tab=styles');
    expect(at('draft', 'tab=race')).toBe('/draft?tab=order&view=weeks');
    expect(at('awards', 'award=rookies')).toBe('/awards?award=roy&view=watch');
  });
  it('keeps the rest of the address', () => {
    expect(at('draft', 'tab=grades&year=2011')).toBe('/draft?tab=classes&view=grades&year=2011');
  });
  it('leaves current links alone', () => {
    for (const q of ['', 'tab=clutch', 'tab=clutch&view=shots', 'tab=hot']) expect(at('insights', q)).toBeUndefined();
    expect(at('draft', 'tab=classes&view=redraft')).toBeUndefined();
    expect(at('awards', 'award=roy&view=watch')).toBeUndefined();
  });
});
