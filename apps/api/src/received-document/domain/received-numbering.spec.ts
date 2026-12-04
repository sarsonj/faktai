import {
  formatReceivedInternalNumber,
  nextReceivedSequence,
} from './received-numbering';

describe('received document internal numbering', () => {
  it('formats PD + year + four-digit sequence', () => {
    expect(formatReceivedInternalNumber(2026, 7)).toBe('PD20260007');
    expect(formatReceivedInternalNumber(2026, 12345)).toBe('PD202612345');
  });

  it('continues after the highest number of the year', () => {
    expect(nextReceivedSequence([], 2026)).toBe(1);
    expect(
      nextReceivedSequence(
        ['PD20260001', 'PD20260005', 'PD20250009', 'PD202612345'],
        2026,
      ),
    ).toBe(12346);
    expect(nextReceivedSequence(['PD20250009'], 2026)).toBe(1);
  });
});
