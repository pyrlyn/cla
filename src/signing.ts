/**
 * Phrase matching ported from iainmcgin/cla-github-action v3.2.0
 * `src/pullrequest/signatureComment.ts` (`commentContainsSignature`), Apache-2.0.
 * See NOTICE.
 *
 * A quoted line is someone else's words, and a short extra remark is not a
 * different statement. Anything longer than the phrase is a conversation,
 * not a signature — which also keeps the bot comment that repeats the phrase
 * from signing.
 */

export const SIGN_PHRASE = "I have read the CLA Document and I hereby sign the CLA";

/** Floor so a very short custom phrase still tolerates a remark such as `recheck`. */
const MIN_EXTRA_TEXT_ALLOWANCE = 32;

/** Keeps a phrase block from matching across a Markdown quote line. */
const QUOTE_LINE = "\0";

/**
 * Opening code fence: up to 3 spaces, then 3+ backticks or tildes. A fence can
 * also start on a list item line (`- ```` or `1. ````); group 1 is that list
 * prefix, whose width the closing fence may be indented by (plus 3 spaces).
 */
const FENCE = /^((?: {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4})*) {0,3}(`{3,}|~{3,})(.*)$/;

/** Closing code fence candidate: indentation, 3+ backticks or tildes, rest of line. */
const FENCE_CLOSE = /^( *)(`{3,}|~{3,})(.*)$/;

/** Indented code block line: 4+ columns of spaces, or a tab within the first 4 columns. */
const INDENTED_CODE = /^(?: {4}| {0,3}\t)/;

/**
 * Lines that can carry the signer's own words. A phrase shown as code (the bot
 * comment prints it in a fence) or hidden in an HTML comment is not a statement,
 * so those lines become blank, like a quoted line.
 */
function visibleLines(commentBody: string): string[] {
  const out: string[] = [];
  let fence: string | null = null;
  let fenceIndent = 0;
  let inComment = false;
  let paragraphOpen = false;
  for (const raw of commentBody.split(/\r?\n/)) {
    if (fence !== null) {
      const close = FENCE_CLOSE.exec(raw);
      const marker = close?.[2] ?? "";
      const longEnough = marker.length >= fence.length && (close?.[3] ?? "").trim() === "";
      const indentOk = (close?.[1] ?? "").length <= fenceIndent + 3;
      if (marker[0] === fence[0] && longEnough && indentOk) {
        fence = null;
      }
      out.push("");
      paragraphOpen = false;
      continue;
    }
    if (!inComment) {
      const open = FENCE.exec(raw);
      const marker = open?.[2] ?? "";
      // A backtick fence's info string cannot contain a backtick.
      if (open && !(marker[0] === "`" && (open[3] ?? "").includes("`"))) {
        fence = marker;
        fenceIndent = (open[1] ?? "").length;
        out.push("");
        paragraphOpen = false;
        continue;
      }
      // Indented code cannot interrupt a paragraph, so it only starts after a blank line.
      if (!paragraphOpen && INDENTED_CODE.test(raw) && raw.trim() !== "") {
        out.push("");
        continue;
      }
    }
    let visible = "";
    let rest = raw;
    while (rest !== "") {
      if (inComment) {
        const end = rest.indexOf("-->");
        if (end < 0) break;
        inComment = false;
        rest = rest.slice(end + 3);
      } else {
        const start = rest.indexOf("<!--");
        if (start < 0) {
          visible += rest;
          break;
        }
        visible += rest.slice(0, start);
        inComment = true;
        rest = rest.slice(start + 4);
      }
    }
    out.push(visible);
    paragraphOpen = visible.trim() !== "" && !visible.trimStart().startsWith(">");
  }
  return out;
}

export function commentContainsSignature(commentBody: string, signPhrase: string): boolean {
  const collapse = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();
  const normLine = (s: string): string => collapse(s.replace(/[.!]+\s*$/, ""));

  const phraseLines = signPhrase
    .split(/\r?\n/)
    .map(normLine)
    .filter((line) => line !== "");
  if (phraseLines.length === 0) return false;

  const bodyLines = visibleLines(commentBody)
    .map((line) => (line.trimStart().startsWith(">") ? QUOTE_LINE : normLine(line)))
    .filter((line) => line !== "");

  const hasOwnBlock = bodyLines.some(
    (_, index) =>
      index + phraseLines.length <= bodyLines.length &&
      phraseLines.every((phraseLine, offset) => bodyLines[index + offset] === phraseLine),
  );
  if (!hasOwnBlock) return false;

  const phraseLength = collapse(signPhrase).length;
  const bodyLength = collapse(commentBody).length;
  const allowance = Math.max(phraseLength, MIN_EXTRA_TEXT_ALLOWANCE);
  return bodyLength <= phraseLength + allowance;
}

/** `github-actions[bot]` repeats the phrase in the sticky comment, so it never signs. */
export function isSignatureComment(body: string, authorLogin: string, phrase: string): boolean {
  if (authorLogin === "github-actions[bot]") return false;
  return commentContainsSignature(body, phrase);
}
