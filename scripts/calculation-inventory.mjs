import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const operators = new Set(["+", "-", "*", "/", "%", "**", "+=", "-=", "*=", "/=", "%=", "**="]);
const math = new Set(["round", "ceil", "floor", "trunc", "min", "max", "abs"]);
const domain =
  /gross|netpay|salary|payroll|premium|cent[s]?\b|tariff|payment|hourly|pension|tax|allowance|entgelt|overtime|balance|deduction|holiday|minutes|worktime|workingtime|compliance|surcharge|absencepay|wage/i;
const date = /\b(?:19|20)\d{2}(?:-\d{2}(?:-\d{2})?)?\b/;
const enginePath = /^(?:src\/(?:engine|rules|domain)\/|@\/(?:engine|rules|domain)\/)/;

export function productionSource(path) {
  return (
    /^(app|src)\/.+\.tsx?$/.test(path) &&
    !/(?:\.test\.|\.spec\.|\.generated\.|\.d\.ts$|\/__tests__\/|\/testing\/|test-fixtures|test-data-generator)/.test(
      path,
    )
  );
}

// These are review candidates, never a claim about runtime reachability.
export function scanSource(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  if (tree.parseDiagnostics.length) throw Error("Cannot parse " + file);
  const hits = [];
  const imports = new Map();
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    const origin = statement.moduleSpecifier.text;
    const target = origin.startsWith(".")
      ? join(dirname(file), origin).split(sep).join("/")
      : origin;
    if (!enginePath.test(target)) continue;
    const bindings = clause.namedBindings;
    if (clause.name) imports.set(clause.name.text, target + "#default");
    if (bindings && ts.isNamespaceImport(bindings)) imports.set(bindings.name.text, target);
    if (bindings && ts.isNamedImports(bindings))
      for (const item of bindings.elements)
        if (!item.isTypeOnly)
          imports.set(item.name.text, target + "#" + (item.propertyName ?? item.name).text);
  }
  function visit(node, owner) {
    if (ts.isFunctionLike(node)) {
      owner =
        node.name?.getText(tree) ??
        (ts.isVariableDeclaration(node.parent) ? node.parent.name.getText(tree) : owner);
    }
    const hit = (kind, token) =>
      hits.push({
        file,
        line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
        owner,
        kind,
        token,
      });
    if (ts.isCallExpression(node)) {
      const expression = node.expression;
      const name = expression.getText(tree);
      if (ts.isIdentifier(expression) && imports.has(name)) hit("domain-call", imports.get(name));
      if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression)) {
        const base = expression.expression.text;
        if (imports.has(base)) hit("domain-call", imports.get(base) + "." + expression.name.text);
        if (
          base === "Math" &&
          math.has(expression.name.text) &&
          domain.test(owner + " " + node.getText(tree))
        )
          hit("arithmetic", name);
      }
    }
    if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.getText(tree);
      if (operators.has(operator) && domain.test(owner + " " + node.getText(tree)))
        hit("arithmetic", operator);
    }
    if (ts.isNumericLiteral(node) || ts.isStringLiteralLike(node)) {
      const fixed = node.text.match(date);
      if (fixed) hit("year", fixed[0]);
    }
    ts.forEachChild(node, (child) => visit(child, owner));
  }
  visit(tree, "(module)");
  return hits;
}

export function scanRust(file, source) {
  const hits = [];
  source.split(/\r?\n/).forEach((line, index) => {
    const code = line.split("//")[0];
    for (const result of code.matchAll(
      /include_(?:str|bytes)!\(\s*"([^"]+\.json)"|\b(?:19|20)\d{2}(?:-\d{2}(?:-\d{2})?)?\b/g,
    )) {
      hits.push({
        file,
        line: index + 1,
        kind: result[1] ? "embedded" : "year",
        token: result[1] ?? result[0],
      });
    }
  });
  return hits;
}

function* inventory() {
  for (const dir of ["app", "src", "modules/luna-engine/rust/src"]) {
    for (const entry of readdirSync(join(root, dir), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const absolute = join(entry.parentPath, entry.name);
      const file = relative(root, absolute).split(sep).join("/");
      if (productionSource(file)) yield* scanSource(file, readFileSync(absolute, "utf8"));
      if (file.startsWith("modules/") && file.endsWith(".rs"))
        yield* scanRust(file, readFileSync(absolute, "utf8"));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== "--json"))
    throw Error("Usage: node scripts/calculation-inventory.mjs [--json]");
  const hits = Array.from(inventory()).sort((a, b) =>
    a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line,
  );
  const counts = {};
  for (const key of ["domain-call", "arithmetic", "year", "embedded"]) {
    const rows = hits.filter((hit) => hit.kind === key);
    counts[key] = { candidates: rows.length, files: new Set(rows.map((hit) => hit.file)).size };
  }
  console.log(JSON.stringify(args.length ? hits : counts, null, 2));
}
