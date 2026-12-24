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
 * One list item marker with its spaces. A fence can also start on a list item
 * line (`- ```` or `1. ````); the closing fence may then be indented by the
 * width of those markers plus 3 spaces.
 */
const LIST_MARKER = /^ {0,3}(?:[-+*]|\d{1,9}[.)]) {1,4}/;

/** A code fence on a line: where its marker starts, the marker, and the rest of the line. */
interface FenceLine {
  marker: string;
  rest: string;
}

/**
 * Reads a code fence that starts at `from` after at most `maxSpaces` spaces:
 * 3+ backticks or tildes. Scanned by hand so long runs never backtrack.
 */
function readFence(line: string, from: number, maxSpaces: number): FenceLine | null {
  let start = from;
  while (line[start] === " ") start++;
  if (start - from > maxSpaces) return null;
  const char = line[start];
  if (char !== "`" && char !== "~") return null;
  let end = start;
  while (line[end] === char) end++;
  if (end - start < 3) return null;
  return { marker: line.slice(start, end), rest: line.slice(end) };
}

/** Width of the list item markers a line starts with (0 if none). */
function listPrefixWidth(line: string): number {
  let width = 0;
  for (let m = LIST_MARKER.exec(line); m; m = LIST_MARKER.exec(line.slice(width))) {
    width += m[0].length;
  }
  return width;
}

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
      const closing = readFence(raw, 0, fenceIndent + 3);
      const marker = closing?.marker ?? "";
      const longEnough = marker.length >= fence.length && (closing?.rest ?? "").trim() === "";
      if (marker[0] === fence[0] && longEnough) {
        fence = null;
      }
      out.push("");
      paragraphOpen = false;
      continue;
    }
    if (!inComment) {
      const prefix = listPrefixWidth(raw);
      const opening = readFence(raw, prefix, 3);
      // A backtick fence's info string cannot contain a backtick.
      if (opening && !(opening.marker[0] === "`" && opening.rest.includes("`"))) {
        fence = opening.marker;
        fenceIndent = prefix;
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
