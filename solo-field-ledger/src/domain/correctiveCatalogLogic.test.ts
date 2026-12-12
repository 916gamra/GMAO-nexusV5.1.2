import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDefaultCorrectiveCatalogState,
  sanitizeCorrectiveCatalogState,
} from './correctiveCatalogLogic.js';

test('sanitizeCorrectiveCatalogState restores defaults when given malformed or array input', () => {
  const defaults = getDefaultCorrectiveCatalogState();
  assert.deepEqual(sanitizeCorrectiveCatalogState(null), defaults);
  assert.deepEqual(sanitizeCorrectiveCatalogState('invalid'), defaults);
  assert.deepEqual(sanitizeCorrectiveCatalogState([]), defaults);
});

test('sanitizeCorrectiveCatalogState strips prototype keys and sanitizes enums/bounds', () => {
  const poisoned = JSON.parse(
    JSON.stringify({
      failureModes: [
        {
          code: 'brk_1!',
          label: '  Rupture axe  ',
          category: 'INVALID_CAT',
          defaultCriticality: 'Z',
          suggestedCauseCodes: ['WEA', '', '  MCH  '],
          __proto__: { polluted: true },
          extraField: 'should_drop',
        },
      ],
      preventiveProcedures: [
        {
          id: 'proc_1',
          code: 'STD-01',
          assemblyCategory: 'Transmission',
          isoActivity: 'BAD',
          strategy: 'UNKNOWN',
          title: 'Contrôle jeu',
          defaultFrequencyValue: -5,
          defaultFrequencyUnit: 'YEARS',
          machineCondition: 'OTHER',
          acceptanceCriteria: 'OK',
          steps: ['Step 1', ''],
          isCustom: true,
        },
      ],
    })
  );

  const sanitized = sanitizeCorrectiveCatalogState(poisoned);
  assert.equal(sanitized.failureModes.length, 1);
  assert.equal(sanitized.failureModes[0].code, 'BRK_1');
  assert.equal(sanitized.failureModes[0].category, 'MECANIQUE');
  assert.equal(sanitized.failureModes[0].defaultCriticality, 'B');
  assert.deepEqual(sanitized.failureModes[0].suggestedCauseCodes, ['WEA', 'MCH']);
  assert.equal('extraField' in sanitized.failureModes[0], false);
  assert.equal((sanitized.failureModes[0] as unknown as { polluted?: boolean }).polluted, undefined);

  assert.equal(sanitized.preventiveProcedures[0].isoActivity, 'INS');
  assert.equal(sanitized.preventiveProcedures[0].strategy, 'SYSTEMATIC');
  assert.equal(sanitized.preventiveProcedures[0].defaultFrequencyValue, 30);
  assert.equal(sanitized.preventiveProcedures[0].defaultFrequencyUnit, 'DAYS');
  assert.equal(sanitized.preventiveProcedures[0].machineCondition, 'SHUTDOWN');
  assert.deepEqual(sanitized.preventiveProcedures[0].steps, ['Step 1']);
});
