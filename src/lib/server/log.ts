const MAX_TEXT_LENGTH = 1000;

// What a Google error can echo back: API keys (AIza..., and AQ. since 2026), access tokens,
// sign-in tokens, the credentials in a request URL, and email addresses.
const SENSITIVE =
  /Bearer\s+[^\s"',;)]+|AIza[\w-]+|AQ\.[\w.-]{10,}|ya29\.[\w.-]+|eyJ[\w-]+\.[\w.-]+|(?<=[?&](?:key|access_token)=)[^&\s"']+|[\w.%+-]{1,64}@[\w-]+(?:\.[\w-]+)+/gi;

function redact(text: string, privateText: string[]): string {
  const exact = [process.env.GEMINI_API_KEY ?? "", ...privateText]
    .map((value) => value.trim())
    .filter(Boolean)
    // Google's errors are JSON that can hold more JSON, and each level escapes quotes and line breaks.
    .flatMap((value) => {
      const once = escapeJson(value);
      return [value, once, escapeJson(once), escapeJson(escapeJson(once))];
    })
    // Longest first, so a key inside the question can't stop the question from matching.
    .sort((x, y) => y.length - x.length);
  let clean = text;
  for (const value of exact) clean = clean.replaceAll(value, "[redacted]");
  // Redact before cutting, so a cut can't leave half a key that no longer matches.
  return clean.replace(SENSITIVE, "[redacted]").slice(0, MAX_TEXT_LENGTH);
}

function escapeJson(text: string): string {
  return JSON.stringify(text).slice(1, -1);
}

/**
 * Writes one JSON line that Cloud Logging reads as an ERROR entry:
 * https://docs.cloud.google.com/logging/docs/structured-logging
 *
 * `message` and `context` must not hold secrets or personal data. List in `privateText` any key,
 * question or prompt that the failed call sent, because its error may quote it.
 */
export function logError(
  message: string,
  error: unknown,
  context: Record<string, string> = {},
  privateText: string[] = [],
): void {
  const clean = (text: string) => redact(text, privateText);
  let details = {};
  try {
    details = {
      context: Object.fromEntries(
        Object.entries(context).map(([name, value]) => [name, clean(value)]),
      ),
      error:
        error instanceof Error
          ? {
              name: error.name,
              message: clean(error.message),
              // fetch() only says "fetch failed"; the reason is in the cause.
              cause: error.cause instanceof Error ? clean(error.cause.message) : undefined,
            }
          : { name: typeof error, message: clean(String(error)) },
    };
  } catch {
    // Callers are already handling a failure; logging must not add another.
  }
  console.error(JSON.stringify({ severity: "ERROR", message, ...details }));
}
