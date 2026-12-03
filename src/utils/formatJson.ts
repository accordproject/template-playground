/**
 * Pretty-prints valid JSON with 2-space indentation without routing numbers
 * through IEEE-754 `number` coercion, preserving integers outside
 * `Number.MAX_SAFE_INTEGER` (such as large IDs) verbatim.
 */
export function formatJson(input: string): string {
  // Validate syntax up front so malformed JSON throws the same SyntaxError as JSON.parse.
  JSON.parse(input);

  const tokens = tokenizeJson(input);
  const out: string[] = [];
  let depth = 0;

  const indent = (level: number) => "  ".repeat(level);

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const next = tokens[i + 1];

    if (token === "{" || token === "[") {
      const closing = token === "{" ? "}" : "]";
      if (next === closing) {
        out.push(token + closing);
        i++;
      } else {
        depth++;
        out.push(token, "\n", indent(depth));
      }
    } else if (token === "}" || token === "]") {
      depth--;
      out.push("\n", indent(depth), token);
    } else if (token === ":") {
      out.push(": ");
    } else if (token === ",") {
      out.push(",\n", indent(depth));
    } else {
      out.push(token);
    }
  }

  return out.join("");
}

function tokenizeJson(input: string): string[] {
  const tokens: string[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i++;
      continue;
    }

    if (ch === "{" || ch === "}" || ch === "[" || ch === "]" || ch === ":" || ch === ",") {
      tokens.push(ch);
      i++;
      continue;
    }

    if (ch === '"') {
      const start = i;
      i++;
      while (i < input.length) {
        if (input[i] === "\\") {
          i += 2;
        } else if (input[i] === '"') {
          i++;
          break;
        } else {
          i++;
        }
      }
      tokens.push(input.slice(start, i));
      continue;
    }

    const start = i;
    while (
      i < input.length &&
      input[i] !== " " &&
      input[i] !== "\t" &&
      input[i] !== "\n" &&
      input[i] !== "\r" &&
      input[i] !== "," &&
      input[i] !== "}" &&
      input[i] !== "]" &&
      input[i] !== ":"
    ) {
      i++;
    }
    tokens.push(input.slice(start, i));
  }

  return tokens;
}

