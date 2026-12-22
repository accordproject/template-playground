/*
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

const script = fileURLToPath(new URL("../precompress.mjs", import.meta.url));

test("precompress writes Brotli and gzip siblings at every asset depth", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "playground-assets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "chunks", "styles"), { recursive: true });
  const assets = ["main.js", "chunks/main.js", "chunks/styles/theme.css"];
  for (const file of assets) {
    writeFileSync(join(dir, file), `/* ${file} */`);
  }

  execFileSync(process.execPath, [script, dir]);

  for (const file of assets) {
    const path = join(dir, file);
    const source = readFileSync(path);
    assert.deepEqual(brotliDecompressSync(readFileSync(`${path}.br`)), source);
    assert.deepEqual(gunzipSync(readFileSync(`${path}.gz`)), source);
  }
});
