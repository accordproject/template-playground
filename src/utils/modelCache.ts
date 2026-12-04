// Bundled Accord Project Concerto model files. Vite's `?raw` import inlines
// the .cto source at build time so we don't need a separate fetch.
import contractCto from "../models/bundled/accordproject.contract.cto?raw";
import runtimeCto from "../models/bundled/accordproject.runtime.cto?raw";
import timeCto from "../models/bundled/accordproject.time.cto?raw";
import moneyCto from "../models/bundled/accordproject.money.cto?raw";
import obligationCto from "../models/bundled/accordproject.obligation.cto?raw";
import binaryCto from "../models/bundled/accordproject.binary.cto?raw";
import signatureCto from "../models/bundled/accordproject.signature.cto?raw";
import docusignConnectCto from "../models/bundled/docusign.connect.cto?raw";

import type { ModelManager } from "@accordproject/concerto-core";

export interface BundledModel {
  namespace: string;
  fileName: string;
  source: string;
}

export const BUNDLED_MODELS: BundledModel[] = [
  {
    namespace: "org.accordproject.contract@0.2.0",
    fileName: "@models.accordproject.org.accordproject.contract@0.2.0.cto",
    source: contractCto,
  },
  {
    namespace: "org.accordproject.runtime@0.2.0",
    fileName: "@models.accordproject.org.accordproject.runtime@0.2.0.cto",
    source: runtimeCto,
  },
  {
    namespace: "org.accordproject.time@0.3.0",
    fileName: "@models.accordproject.org.time@0.3.0.cto",
    source: timeCto,
  },
  {
    namespace: "org.accordproject.money@0.3.0",
    fileName: "@models.accordproject.org.money@0.3.0.cto",
    source: moneyCto,
  },
  {
    namespace: "org.accordproject.obligation@0.2.0",
    fileName: "@models.accordproject.org.accordproject.obligation@0.2.0.cto",
    source: obligationCto,
  },
  {
    namespace: "org.accordproject.binary@0.2.0",
    fileName: "@models.accordproject.org.binary@0.2.0.cto",
    source: binaryCto,
  },
  {
    namespace: "org.accordproject.signature@0.3.0",
    fileName: "@models.accordproject.org.signature.signature@0.3.0.cto",
    source: signatureCto,
  },
  {
    namespace: "com.docusign.connect@0.4.0",
    fileName: "@models.accordproject.org.docusign.connect@0.4.0.cto",
    source: docusignConnectCto,
  },
];

const stripCtoComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/**
 * Extracts the namespace declared by a CTO file, if present.
 */
const extractDeclaredNamespace = (ctoSource: string): string | undefined => {
  const match = /^\s*namespace\s+([A-Za-z0-9_.-]+(?:@[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?)?)/m.exec(
    stripCtoComments(ctoSource),
  );
  return match?.[1];
};

/**
 * Extracts imported namespace identifiers from CTO source text.
 * Supports versioned (`ns@1.0.0.Type`, `ns@1.0.0.{A,B}`, `ns@1.0.0.*`) and
 * unversioned (`ns.Type`, `ns.{A,B}`, `ns.*`) import forms without requiring
 * the full file to parse cleanly.
 */
export function extractImportedNamespaces(ctoSource: string): string[] {
  const cleaned = stripCtoComments(ctoSource);
  const imported = new Set<string>();
  const importPattern = /(?:^|[;\n])\s*import\s+([^\s;]+)/g;
  let match: RegExpExecArray | null;
  while ((match = importPattern.exec(cleaned)) !== null) {
    const target = match[1];
    const versioned = /^([A-Za-z0-9_.-]+@[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?)\./.exec(target);
    if (versioned) {
      imported.add(versioned[1]);
      continue;
    }
    const unversioned = /^([A-Za-z0-9_.-]+)\.(?:\*|\{|[A-Za-z_][A-Za-z0-9_]*)/.exec(target);
    if (unversioned) {
      imported.add(unversioned[1]);
    }
  }
  return [...imported];
}

const unversionedName = (namespace: string): string => {
  const at = namespace.indexOf("@");
  return at === -1 ? namespace : namespace.slice(0, at);
};

const matchBundledModel = (importedNamespace: string): BundledModel | undefined => {
  if (importedNamespace.includes("@")) {
    return BUNDLED_MODELS.find((m) => m.namespace === importedNamespace);
  }
  return BUNDLED_MODELS.find((m) => unversionedName(m.namespace) === importedNamespace);
};

/**
 * Returns the subset of BUNDLED_MODELS transitively imported by `modelCto`.
 * Loading only the models a template actually imports prevents unrelated
 * bundled declarations (such as `org.accordproject.signature.ContractSigned`)
 * from colliding with user-defined types during TypeScript compilation.
 */
export function bundledModelsFor(modelCto: string): BundledModel[] {
  const ownNamespace = extractDeclaredNamespace(modelCto);
  const needed = new Set<string>();
  const queue = extractImportedNamespaces(modelCto);

  while (queue.length > 0) {
    const ns = queue.shift();
    if (!ns) continue;
    const bundled = matchBundledModel(ns);
    if (!bundled || bundled.namespace === ownNamespace || needed.has(bundled.namespace)) {
      continue;
    }
    needed.add(bundled.namespace);
    for (const transitive of extractImportedNamespaces(bundled.source)) {
      queue.push(transitive);
    }
  }

  return BUNDLED_MODELS.filter((m) => needed.has(m.namespace));
}

/**
 * Pre-populate a ModelManager with bundled Accord Project standard models.
 * When `modelCto` is provided, only the bundled models transitively imported
 * by `modelCto` are added so unrelated bundled types cannot collide with
 * user-defined declarations during logic compilation.
 */
export function loadBundledModels(modelManager: ModelManager, modelCto?: string): void {
  const models = modelCto === undefined ? BUNDLED_MODELS : bundledModelsFor(modelCto);
  for (const { fileName, source } of models) {
    modelManager.addCTOModel(source, fileName, true);
  }
}
