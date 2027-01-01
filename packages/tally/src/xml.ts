/**
 * Just enough XML for Tally. Tally writes control characters such as `&#4;` which are not legal
 * XML, so a strict parser cannot be used.
 */
import { TallyError } from "./errors.ts";

export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

// Characters XML 1.0 forbids, including unpaired surrogates. Tab, LF and CR are allowed.
// oxlint-disable-next-line no-control-regex
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu;

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
  // Tally drops raw line breaks, but keeps them when written as references.
  "\n": "&#13;&#10;",
  "\t": "&#9;",
};

/** Makes any string safe as XML text or as a quoted attribute value. */
export function escapeXml(value: string): string {
  return value
    .replace(FORBIDDEN, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[&<>"'\n\t]/g, (c) => ENTITIES[c] ?? c);
}

/**
 * A TDL string expression for `value`. TDL has no escape character inside quotes, so quotes and
 * line breaks are joined in by character code. The result still has to go through `escapeXml`.
 * Never build a formula any other way: a malformed one opens an error box in Tally, which then
 * answers nothing until someone presses OK.
 */
export function tdlString(value: string): string {
  const clean = value.replace(FORBIDDEN, "").replace(/\r\n?/g, "\n");
  const parts = clean.split(/(["\n\t])/).filter((part) => part !== "");
  if (parts.length === 0) return '""';
  const expression = parts.map((part) =>
    part === '"' || part === "\n" || part === "\t"
      ? `$$StrByCharCode:${part.charCodeAt(0)}`
      : `"${part}"`,
  );
  return expression.length === 1 ? (expression[0] ?? '""') : `(${expression.join(" + ")})`;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeXml(value: string): string {
  if (!value.includes("&")) return value;
  return value
    .replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, entity: string) => {
      if (entity[0] !== "#") return NAMED[entity] ?? whole;
      const code = entity[1] === "x" ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      // Tally's own markers, for example "&#4; Not Applicable".
      if (code < 32 && code !== 9 && code !== 10 && code !== 13) return "";
      return code > 0x10ffff ? "" : String.fromCodePoint(code);
    })
    .replace(/\r\n?/g, "\n");
}

const TOKEN = /<(\/?)([^\s/<>!?]+)((?:\s+[^\s=/<>]+="[^"]*")*)\s*(\/?)>|<[!?][^>]*>/g;
const ATTRIBUTE = /([^\s=/<>]+)="([^"]*)"/g;

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: "", attrs: {}, children: [], text: "" };
  const stack: XmlNode[] = [root];
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let match = TOKEN.exec(source); match; match = TOKEN.exec(source)) {
    const [, closing, name, attributes, selfClosing] = match;
    const parent = stack[stack.length - 1] ?? root;
    if (name !== undefined) {
      if (closing) {
        if (parent.name !== name || stack.length === 1) throw broken();
        if (parent.children.length === 0) {
          parent.text = leafText(source.slice(last, match.index));
        }
        stack.pop();
      } else {
        const node: XmlNode = { name, attrs: {}, children: [], text: "" };
        for (const [, key, value] of (attributes ?? "").matchAll(ATTRIBUTE)) {
          node.attrs[key ?? ""] = decodeXml(value ?? "");
        }
        parent.children.push(node);
        if (!selfClosing) stack.push(node);
      }
    }
    last = TOKEN.lastIndex;
  }
  if (stack.length !== 1 || root.children.length === 0) throw broken();
  return root;
}

/**
 * Spaces are kept: two Tally ledgers can differ only by a trailing one. A blank element is empty,
 * and the space after a control marker such as `&#4;` belongs to the marker.
 */
function leafText(raw: string): string {
  return raw.trim() === "" ? "" : decodeXml(raw.replace(/^&#4; /, ""));
}

function broken(): TallyError {
  return new TallyError("tally_exception", "Tally sent a reply that could not be read.");
}

export function child(node: XmlNode | undefined, name: string): XmlNode | undefined {
  return node?.children.find((c) => c.name === name);
}

export function childText(node: XmlNode | undefined, name: string): string {
  return child(node, name)?.text ?? "";
}

export function children(node: XmlNode | undefined, name: string): XmlNode[] {
  return node?.children.filter((c) => c.name === name) ?? [];
}

/** All elements called `name`, at any depth. Does not look inside a match. */
export function descendants(node: XmlNode, name: string, out: XmlNode[] = []): XmlNode[] {
  for (const c of node.children) {
    if (c.name === name) out.push(c);
    else descendants(c, name, out);
  }
  return out;
}

const TAG = /<(\/?)([^\s/<>!?]+)[^<>]*?(\/?)>/g;

/**
 * The elements directly inside `element`, which is one whole element, as written. Needed to send
 * parts back to Tally unchanged: parsing loses control references such as `&#4;`, which are part
 * of some values.
 */
export function rawChildren(element: string): { name: string; xml: string }[] {
  const out: { name: string; xml: string }[] = [];
  let depth = 0;
  let start = 0;
  for (const match of element.matchAll(TAG)) {
    const [whole, closing, name = "", selfClosing] = match;
    if (closing) {
      depth--;
      if (depth === 1) out.push({ name, xml: element.slice(start, match.index + whole.length) });
    } else if (selfClosing) {
      if (depth === 1) out.push({ name, xml: whole });
    } else {
      if (depth === 1) start = match.index;
      depth++;
    }
  }
  return out;
}

/** Every element called `name`, as written. Only for names that are not nested in themselves. */
export function rawElements(xml: string, name: string): string[] {
  const tag = name.replaceAll(".", "\\.");
  return xml.match(new RegExp(`<${tag}(?:\\s[^<>]*[^<>/])?>[\\s\\S]*?</${tag}>`, "g")) ?? [];
}
