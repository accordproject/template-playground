/**
 * Pretty-prints a JSON string without converting numeric literals through
 * JavaScript's IEEE-754 Number type, so integers outside Number.MAX_SAFE_INTEGER
 * keep their exact digits.
 *
 * Throws the same SyntaxError as JSON.parse when the input is not valid JSON.
 */
export const formatJson = (input: string, indent = 2): string => {
  // Validate syntax using the standard JSON parser first.
  JSON.parse(input);

  const tokens: string[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Skip JSON whitespace
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i++;
      continue;
    }

    // Structural characters
    if (ch === "{" || ch === "}" || ch === "[" || ch === "]" || ch === ":" || ch === ",") {
      tokens.push(ch);
      i++;
      continue;
    }

    // String literal
    if (ch === '"') {
      const start = i;
      i++;
      while (i < len) {
        if (input[i] === "\\") {
          i += 2;
          continue;
        }
        if (input[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      tokens.push(input.slice(start, i));
      continue;
    }

    // Number, boolean, or null literal
    const start = i;
    while (
      i < len &&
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

  let out = "";
  let depth = 0;
  const pad = (level: number) => " ".repeat(level * indent);

  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t];
    const next = tokens[t + 1];

    if (token === "{" || token === "[") {
      const closing = token === "{" ? "}" : "]";
      if (next === closing) {
        out += token + closing;
        t++;
      } else {
        depth++;
        out += token + "\n" + pad(depth);
      }
    } else if (token === "}" || token === "]") {
      depth--;
      out += "\n" + pad(depth) + token;
    } else if (token === ":") {
      out += ": ";
    } else if (token === ",") {
      out += ",\n" + pad(depth);
    } else {
      out += token;
    }
  }

  return out;
};
