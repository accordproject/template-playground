import type { Statement } from "typescript";

/** Name given to a default export that has no name of its own. */
const UNNAMED_DEFAULT = "__defaultExport";

export interface LogicClass {
  /** The compiled code, with an unnamed default export given a name. */
  code: string;
  /** Name of the class to run. */
  name: string;
}

/**
 * Finds the class to run in compiled logic: the default export, which is what
 * the template engine runs, or without one the first top-level class that
 * extends TemplateLogic. Reads the syntax tree, so comments and strings that
 * look like a class are ignored. Null when there is neither.
 */
export const findLogicClass = async (code: string): Promise<LogicClass | null> => {
  const ts = (await import("typescript")).default;
  const sourceFile = ts.createSourceFile("logic.js", code, ts.ScriptTarget.ES2022, false, ts.ScriptKind.JS);

  /** Turns `export default <value>` into a constant that can be returned by name. */
  const nameDefault = (statement: Statement, valueStart: number, valueEnd: number): LogicClass => {
    const before = code.slice(0, statement.getStart(sourceFile));
    const value = code.slice(valueStart, valueEnd).trim();
    return {
      code: `${before}const ${UNNAMED_DEFAULT} = ${value};${code.slice(statement.end)}`,
      name: UNNAMED_DEFAULT,
    };
  };

  let fallback: string | undefined;
  for (const statement of sourceFile.statements) {
    if (ts.isExportAssignment(statement)) {
      // export default Foo;
      const { expression } = statement;
      if (ts.isIdentifier(expression)) return { code, name: expression.text };
      // export default <any other expression>;
      return nameDefault(statement, expression.getStart(sourceFile), expression.end);
    }

    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      // export { Foo as default };
      const exported = statement.exportClause.elements.find((element) => element.name.text === "default");
      if (exported) return { code, name: (exported.propertyName ?? exported.name).text };
    }

    if (!ts.isClassDeclaration(statement)) continue;

    const defaultKeyword = ts.getModifiers(statement)?.find((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (defaultKeyword) {
      // export default class Foo {}
      if (statement.name) return { code, name: statement.name.text };
      // export default class {}
      return nameDefault(statement, defaultKeyword.end, statement.end);
    }

    const extendsTemplateLogic = statement.heritageClauses?.some(
      (clause) =>
        clause.token === ts.SyntaxKind.ExtendsKeyword &&
        clause.types.some((type) => ts.isIdentifier(type.expression) && type.expression.text === "TemplateLogic"),
    );
    if (extendsTemplateLogic) fallback ??= statement.name?.text;
  }
  return fallback ? { code, name: fallback } : null;
};
