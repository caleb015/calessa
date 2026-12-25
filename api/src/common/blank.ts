import { Transform } from 'class-transformer';

/**
 * For editing an optional text field: trims it, and turns a blank answer into null so saving an
 * empty box clears the field (forms send '' for empty inputs). Without this, a blank email would be
 * checked as an email and refused.
 */
export const blankToNull = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value));

/** Trims a text field that must not be left blank. */
export const trimmed = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/**
 * For an optional text field where blank means "not provided": trims it, and turns a blank answer into
 * undefined so it is skipped by validation and leaves any saved value alone (forms send '' for empty inputs).
 */
export const blankToUndefined = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value));
