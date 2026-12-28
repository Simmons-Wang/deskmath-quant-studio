import type { AnswerKind, MinuteSplit, Operation, TrainingMode } from "./math";

/** Says which field is wrong and what it should be, but never repeats the value, which may be private. */
export class InvalidValue extends Error {
  constructor(
    readonly problem: string,
    readonly field = "",
  ) {
    super(`${field || "The value"} ${problem}.`);
  }

  /** The same problem, seen from the object or list that holds the field. */
  within(name: string): InvalidValue {
    const separator = this.field && !this.field.startsWith("[") ? "." : "";
    return new InvalidValue(this.problem, `${name}${separator}${this.field}`);
  }
}

/** Returns the value with nothing unknown in it, or throws InvalidValue if the app could not use it. */
export type Read<T> = (value: unknown) => T;
/** One reader per field, so adding a field to T without a check does not compile. */
export type Fields<T> = { [K in keyof T]-?: Read<T[K]> };

function readWithin<T>(name: string, read: Read<T>, value: unknown): T {
  try {
    return read(value);
  } catch (err) {
    throw err instanceof InvalidValue ? err.within(name) : err;
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const when =
  <T>(accepts: (value: unknown) => boolean, problem: string): Read<T> =>
  (value) => {
    if (!accepts(value)) throw new InvalidValue(problem);
    return value as T;
  };
export const optional =
  <T>(read: Read<T>): Read<T | undefined> =>
  (value) =>
    value === undefined ? undefined : read(value);
export const nullable =
  <T>(read: Read<T>): Read<T | null> =>
  (value) =>
    value === null ? null : read(value);
export const withDefault =
  <T>(read: Read<T>, fallback: T): Read<T> =>
  (value) =>
    value === undefined || value === null ? fallback : read(value);
export const listOf =
  <T>(read: Read<T>, min = 0, max = 10_000): Read<T[]> =>
  (value) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) {
      throw new InvalidValue(`must be a list of ${min} to ${max.toLocaleString("en-US")} items`);
    }
    return value.map((item, index) => readWithin(`[${index}]`, read, item));
  };
export const object =
  <T extends object>(fields: Fields<T>): Read<T> =>
  (value) => {
    if (!isObject(value)) throw new InvalidValue("must be an object");
    const clean: Record<string, unknown> = {};
    for (const [name, read] of Object.entries<Read<unknown>>(fields)) {
      const field = readWithin(name, read, value[name]);
      if (field !== undefined) clean[name] = field;
    }
    return clean as T;
  };

/** A typed answer can be any size, for example when a key is held down. */
export const anyNumber = when<number>((v) => Number.isFinite(v), "must be a number");
/** Limited so that sums and averages stay numbers. */
export const number = when<number>(
  (v) => typeof v === "number" && Math.abs(v) <= 1e15,
  "must be a number, at most 1e15",
);
export function numberBetween(min: number, max: number): Read<number> {
  return when(
    (v) => typeof v === "number" && v >= min && v <= max,
    `must be a number between ${min} and ${max}`,
  );
}
export function wholeNumberBetween(min: number, max: number): Read<number> {
  return when(
    (v) => Number.isInteger(v) && Number(v) >= min && Number(v) <= max,
    `must be a whole number between ${min} and ${max}`,
  );
}
export const flag = when<boolean>((v) => typeof v === "boolean", "must be true or false");
export const oneOf = <const T extends string | number>(...values: readonly T[]): Read<T> =>
  when((v) => values.some((allowed) => allowed === v), `must be one of: ${values.join(", ")}`);

export const text =
  (max: number): Read<string> =>
  (value) => {
    if (typeof value !== "string") throw new InvalidValue("must be text");
    if (value.length > max) {
      throw new InvalidValue(`must be at most ${max.toLocaleString("en-US")} characters long`);
    }
    return value;
  };
/** Text with something in it, without the spaces around it. */
export const filledText =
  (max: number): Read<string> =>
  (value) => {
    const trimmed = text(max)(typeof value === "string" ? value.trim() : value);
    if (!trimmed) throw new InvalidValue("must not be empty");
    return trimmed;
  };

// Record IDs become Firestore document IDs, which may not hold a slash or look like __this__.
export const id = when<string>(
  (v) => typeof v === "string" && /^(?!__)[\w-]{1,200}$/.test(v),
  "is not a valid ID",
);
// Dates are compared as text, so they must all have this form.
export const date = when<string>(
  (v) =>
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) &&
    Number.isFinite(Date.parse(v)),
  "must be a date such as 2026-01-31T09:00:00.000Z",
);
export const operation: Read<Operation> = oneOf("add", "sub", "mul", "div");
export const trainingMode: Read<TrainingMode> = oneOf("visual", "voice_keys", "voice_handsfree");
export const answerKind: Read<AnswerKind> = oneOf(
  "integer",
  "decimal",
  "fraction",
  "probability",
  "comparison",
  "estimate",
);
export const minuteSplit = object<MinuteSplit>({
  minute: number,
  attempted: number,
  correct: number,
  wrong: number,
  accuracyPct: number,
  meanMs: number,
});
// Firestore refuses names that look like __this__.
export const numbersByName: Read<Record<string, number>> = (value) => {
  if (!isObject(value)) throw new InvalidValue("must be an object");
  const entries = Object.entries(value);
  if (entries.length > 50 || entries.some(([name]) => !/^[A-Za-z]\w{0,63}$/.test(name))) {
    throw new InvalidValue("must hold at most 50 figures with short, simple names");
  }
  return Object.fromEntries(entries.map(([name, v]) => [name, readWithin(name, number, v)]));
};
