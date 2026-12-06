import test from 'node:test';
import assert from 'node:assert/strict';
import { computePopoverPosition, filterSelectOptions, SelectOption } from './oneUiSelectUtils';

test('computePopoverPosition keeps popover inside right viewport boundary', () => {
  const pos = computePopoverPosition(
    { top: 120, bottom: 162, left: 1300, right: 1420, width: 120 },
    { width: 1440, height: 900 },
    320,
    240
  );
  assert.equal(pos.openAbove, false);
  assert.equal(pos.width, 240);
  assert.equal(pos.left + pos.width <= 1440 - 12, true);
});

test('computePopoverPosition flips upward when near bottom of viewport', () => {
  const pos = computePopoverPosition(
    { top: 760, bottom: 804, left: 100, right: 340, width: 240 },
    { width: 1440, height: 900 },
    320,
    220
  );
  assert.equal(pos.openAbove, true);
  assert.equal(pos.top < 760, true);
});

test('filterSelectOptions matches label, badge, and subtitle case-insensitively', () => {
  const options: SelectOption[] = [
    { value: 'ALL', label: 'Toutes les machines (3)' },
    { value: 'm1', label: 'Chariot élévateur électrique 48V', badge: 'ELV-06', subtitle: 'Chariot Élévateur' },
    { value: 'm2', label: 'Presse mécanique à volant', badge: 'PRM-11', subtitle: 'Riveteuse' },
  ];

  assert.equal(filterSelectOptions(options, '').length, 3);
  assert.deepEqual(
    filterSelectOptions(options, 'elv-06').map((o) => o.value),
    ['m1']
  );
  assert.deepEqual(
    filterSelectOptions(options, 'riveteuse').map((o) => o.value),
    ['m2']
  );
});
