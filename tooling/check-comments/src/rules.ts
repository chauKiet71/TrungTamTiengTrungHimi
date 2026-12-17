/**
 * [VI] Luật chú thích song ngữ (kế hoạch mục 2, ADR 0004): mỗi file có khối [VI] + [EN] ở đầu,
 *      mỗi hàm, lớp, hằng số hàm được export có JSDoc [VI] + [EN] ngay phía trên.
 *      Đọc cây cú pháp TypeScript chứ không dò bằng regex, để không bị lừa bởi chuỗi hay chú thích lồng.
 * [EN] Bilingual comment rules (plan section 2, ADR 0004): every file starts with a [VI] + [EN]
 *      block, and every exported function, class and function-valued const has a [VI] + [EN]
 *      JSDoc right above it. Uses the TypeScript syntax tree, not regexes, so strings and nested
 *      comments cannot fool it.
 * @req 11
 */
import ts from "typescript";

export interface Issue {
  line: number;
  message: string;
}

const VI = "[VI]";
const EN = "[EN]";
// [VI] Mỗi phần phải có ít nhất 10 ký tự không phải khoảng trắng (ADR 0004). / [EN] Each part needs at least 10 non-space characters (ADR 0004).
const MIN_TEXT = 10;
// [VI] Dạng mục yêu cầu hợp lệ: 3A..3M, 4N..4P, Q..U, I.1..I.5, số có chấm (6.3.4). / [EN] Valid requirement ids.
const REQ_ID = /^(3[A-M]|4[NOP]|[Q-U]|I\.[1-5]|\d+(\.\d+)*)$/;

/**
 * [VI] Kiểm một khối chú thích có đủ [VI] rồi tới [EN], và mỗi phần có chữ thật sự.
 *      Trả về lý do thiếu, hoặc undefined nếu đạt.
 * [EN] Check that a comment holds [VI] followed by [EN], each with actual text.
 *      Returns the reason it fails, or undefined when it passes.
 * @req 11
 */
export function bilingualProblem(comment: string): string | undefined {
  const vi = comment.indexOf(VI);
  const en = comment.indexOf(EN);
  if (vi === -1 && en === -1) return "thiếu [VI] và [EN] / missing [VI] and [EN]";
  if (vi === -1) return "thiếu [VI] / missing [VI]";
  if (en === -1) return "thiếu [EN] / missing [EN]";
  if (en < vi) return "[VI] phải đứng trước [EN] / [VI] must come before [EN]";
  const viText = stripCommentNoise(comment.slice(vi + VI.length, en));
  // [VI] Phần [EN] dừng ở thẻ JSDoc đầu dòng (@req, @see), không dừng ở `@` giữa câu.
  // [EN] The [EN] part ends at a line-leading JSDoc tag (@req, @see), not at a mid-sentence `@`.
  const enText = stripCommentNoise(comment.slice(en + EN.length).split(/\n\s*\*?\s*@\w/)[0] ?? "");
  if (viText.length < MIN_TEXT)
    return `phần [VI] quá ngắn (< ${String(MIN_TEXT)} ký tự) / [VI] part too short`;
  if (enText.length < MIN_TEXT)
    return `phần [EN] quá ngắn (< ${String(MIN_TEXT)} ký tự) / [EN] part too short`;
  return undefined;
}

/**
 * [VI] Kiểm thẻ `@req`: bắt buộc thì phải có; có thì mọi mục phải đúng dạng, cách nhau bằng dấu phẩy,
 *      không ghi khoảng kiểu `I.1–I.4`. Trả về lý do sai, hoặc undefined nếu đạt.
 * [EN] Check the `@req` tag: must exist when required; when present every id must be well formed,
 *      comma separated, no ranges like `I.1–I.4`. Returns the reason it fails, or undefined.
 * @req 13
 */
export function reqProblem(comment: string, required: boolean): string | undefined {
  const match = /@req[ \t]+([^\n*]*)/.exec(comment);
  if (!match) return required ? "thiếu @req / missing @req" : undefined;
  const ids = (match[1] ?? "").split(",").map((id) => id.trim());
  const bad = ids.filter((id) => !REQ_ID.test(id));
  if (bad.length > 0)
    return `@req sai dạng: ${bad.map((id) => `"${id}"`).join(", ")} / malformed @req`;
  return undefined;
}

// [VI] Gộp lỗi song ngữ và lỗi @req của một khối. / [EN] Combine bilingual and @req problems of one block.
function blockProblem(comment: string, reqRequired: boolean): string | undefined {
  return bilingualProblem(comment) ?? reqProblem(comment, reqRequired);
}

// [VI] Bỏ dấu `*`, `/`, khoảng trắng để biết phần chữ có rỗng không. / [EN] Drop `*`, `/`, whitespace to see if text is empty.
function stripCommentNoise(text: string): string {
  return text.replace(/[*/\s]/g, "");
}

// [VI] Các chú thích khối nằm ngay trước vị trí `pos`. / [EN] Block comment ranges right before `pos`.
function leadingBlockComments(text: string, pos: number): ts.CommentRange[] {
  return (ts.getLeadingCommentRanges(text, pos) ?? []).filter(
    (range) => range.kind === ts.SyntaxKind.MultiLineCommentTrivia,
  );
}

function hasExportModifier(node: ts.Node): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  );
}

// [VI] Giá trị có phải hàm không, kể cả bọc trong memo()/forwardRef(). / [EN] Is the value a function, incl. memo()/forwardRef() wrappers.
function isFunctionLike(expr: ts.Expression | undefined): boolean {
  if (!expr) return false;
  if (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr) || ts.isClassExpression(expr)) {
    return true;
  }
  if (ts.isCallExpression(expr)) return expr.arguments.some((arg) => isFunctionLike(arg));
  if (
    ts.isParenthesizedExpression(expr) ||
    ts.isAsExpression(expr) ||
    ts.isSatisfiesExpression(expr)
  ) {
    return isFunctionLike(expr.expression);
  }
  return false;
}

interface Exported {
  node: ts.Node;
  name: string;
}

// [VI] Liệt kê các khai báo cấp cao nhất cần JSDoc song ngữ. / [EN] List top-level declarations that need a bilingual JSDoc.
function exportedCallables(file: ts.SourceFile): Exported[] {
  const found: Exported[] = [];
  const seenFunctions = new Set<string>();
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && hasExportModifier(statement)) {
      // [VI] Hàm overload: chỉ kiểm khai báo đầu tiên. / [EN] Overloads: only the first declaration is checked.
      const name = statement.name?.text ?? "default";
      if (seenFunctions.has(name)) continue;
      seenFunctions.add(name);
      found.push({ node: statement, name });
    } else if (ts.isClassDeclaration(statement) && hasExportModifier(statement)) {
      found.push({ node: statement, name: statement.name?.text ?? "default" });
    } else if (ts.isVariableStatement(statement) && hasExportModifier(statement)) {
      const callable = statement.declarationList.declarations.filter((d) =>
        isFunctionLike(d.initializer),
      );
      if (callable.length > 0) {
        found.push({ node: statement, name: callable.map((d) => d.name.getText(file)).join(", ") });
      }
    } else if (ts.isExportAssignment(statement) && isFunctionLike(statement.expression)) {
      found.push({ node: statement, name: "default" });
    }
  }
  return found;
}

/**
 * [VI] Kiểm một file nguồn và trả danh sách lỗi (rỗng = đạt).
 * [EN] Check one source file and return its issues (empty = passes).
 * @req 11
 */
export function checkSource(fileName: string, text: string): Issue[] {
  // [VI] File sinh tự động tự đánh dấu @generated ở dòng đầu thì bỏ qua. / [EN] Skip files marked @generated on their first line.
  if (/^[^\n]*@generated/.test(text.replace(/^#![^\n]*\n/, ""))) return [];
  const file = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const issues: Issue[] = [];

  // [VI] Khối đầu file = chú thích khối đầu tiên trước câu lệnh đầu tiên. / [EN] File header = first block comment before any statement.
  const header = leadingBlockComments(text, 0)[0];
  const headerProblem = header
    ? blockProblem(text.slice(header.pos, header.end), true)
    : "thiếu khối chú thích đầu file / missing file header block";
  if (headerProblem) issues.push({ line: 1, message: `đầu file / file header: ${headerProblem}` });

  for (const { node, name } of exportedCallables(file)) {
    // [VI] JSDoc phải là chú thích /** */ sát nhất phía trên, và không được là khối đầu file:
    //      mỗi hàm export cần mô tả riêng, kể cả khi nó là câu lệnh đầu tiên.
    // [EN] The JSDoc must be the closest /** */ comment above, and never the file header:
    //      every export needs its own description, even when it is the first statement.
    const doc = leadingBlockComments(text, node.getFullStart())
      .filter((range) => range.pos !== header?.pos)
      .map((range) => text.slice(range.pos, range.end))
      .filter((comment) => comment.startsWith("/**"))
      .at(-1);
    const problem = doc ? blockProblem(doc, false) : "thiếu JSDoc /** */ / missing JSDoc /** */";
    if (problem) {
      const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
      issues.push({ line: line + 1, message: `export ${name}: ${problem}` });
    }
  }
  return issues;
}
