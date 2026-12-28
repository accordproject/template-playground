import { describe, it, expect } from 'vitest';
import { hasUnsavedTemplateChanges } from '../../utils/templateChanges';

const model = 'namespace test@1.0.0\n\n@template\nconcept Person {\n  o String name\n}';
const data = { $class: 'test@1.0.0.Person', name: 'John' };
const formattedData = JSON.stringify(data, null, 2);

const sample = {
  NAME: 'Hello World',
  MODEL: model,
  TEMPLATE: 'Hello {{name}}',
  DATA: data,
  LOGIC: '',
};

const baseSources = {
  editorValue: 'Hello {{name}}',
  editorModelCto: model,
  editorAgreementData: formattedData,
  editorLogicTs: '',
};

describe('hasUnsavedTemplateChanges', () => {
  it('returns true when there is no sample', () => {
    expect(hasUnsavedTemplateChanges(baseSources, undefined)).toBe(true);
  });

  it('returns false when every field matches the sample', () => {
    expect(hasUnsavedTemplateChanges(baseSources, sample)).toBe(false);
  });

  it('returns true when the template text differs', () => {
    expect(hasUnsavedTemplateChanges({ ...baseSources, editorValue: 'Goodbye {{name}}' }, sample)).toBe(true);
  });

  it('returns true when the model differs', () => {
    expect(
      hasUnsavedTemplateChanges({ ...baseSources, editorModelCto: 'namespace other@1.0.0' }, sample),
    ).toBe(true);
  });

  it('returns true when the agreement data differs', () => {
    expect(hasUnsavedTemplateChanges({ ...baseSources, editorAgreementData: '{}' }, sample)).toBe(true);
  });

  it('returns true when logic differs', () => {
    expect(hasUnsavedTemplateChanges({ ...baseSources, editorLogicTs: 'const x = 1;' }, sample)).toBe(true);
  });

  it('treats an omitted LOGIC as empty string', () => {
    const noLogic = {
      NAME: 'Hello World',
      MODEL: model,
      TEMPLATE: 'Hello {{name}}',
      DATA: data,
    };
    expect(hasUnsavedTemplateChanges(baseSources, noLogic)).toBe(false);
    expect(hasUnsavedTemplateChanges({ ...baseSources, editorLogicTs: 'const x = 1;' }, noLogic)).toBe(true);
  });
});
