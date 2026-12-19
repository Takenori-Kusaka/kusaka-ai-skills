// check.mjs が使う共通の部品: 方針(型)の読み込み、報告、引数、作業環境のパスの検出。
//
// 方針は、利用する側の lint/policies/<名前>.json を先に見て、無ければ同梱の policies/<名前>.json を使います。
// 利用する側が自分の表現の規則を持っていれば、それがそのまま効きます。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, SCRIPTS_DIR } from './lib.mjs';

export function abs(p) {
  return path.isAbsolute(p) ? p : path.join(ROOT, p);
}

export function readJson(p) {
  return JSON.parse(fs.readFileSync(abs(p), 'utf8'));
}

/** A policy file: ROOT/lint/policies/<name> if the repository has one, otherwise the bundled default. */
export function readPolicy(name) {
  const local = abs(`lint/policies/${name}`);
  return JSON.parse(fs.readFileSync(fs.existsSync(local) ? local : path.join(SCRIPTS_DIR, 'policies', name), 'utf8'));
}

export class Report {
  constructor(name) {
    this.name = name;
    this.items = [];
    this.files = new Set();
    this.notes = [];
    this.accepted = []; // findings a topic accepted with a reason (deck.json "accept"): printed and counted, not failed
    this.sources = null; // { code: 'where the rule comes from' }, appended to each message
  }

  file(f) {
    this.files.add(f);
  }

  withSource(code, message) {
    const src = this.sources?.[code];
    return src && !message.includes('出どころ:') ? `${message}(出どころ: ${src})` : message;
  }

  add(severity, file, code, message, line) {
    this.items.push({ severity, file, code, message: this.withSource(code, message), line: line ?? null });
  }

  accept(file, code, message) {
    this.accepted.push({ file, code, message });
  }

  error(file, code, message, line) {
    this.add('error', file, code, message, line);
  }

  warn(file, code, message, line) {
    this.add('warning', file, code, message, line);
  }

  note(message) {
    this.notes.push(message);
  }

  get errors() {
    return this.items.filter((i) => i.severity === 'error');
  }

  get warnings() {
    return this.items.filter((i) => i.severity === 'warning');
  }

  summary() {
    return `${this.name}: files ${this.files.size}, errors ${this.errors.length}, warnings ${this.warnings.length}${this.accepted.length ? `, accepted ${this.accepted.length}` : ''}`;
  }

  print({ quiet = false } = {}) {
    for (const n of this.notes) console.log(`  注意: ${n}`);
    const items = quiet ? this.errors : this.items;
    const sorted = [...items].sort((a, b) => (a.file === b.file ? (a.line ?? 0) - (b.line ?? 0) : a.file < b.file ? -1 : 1));
    for (const i of sorted) {
      const mark = i.severity === 'error' ? '✖' : '⚠';
      const loc = i.line ? `${i.file}:${i.line}` : i.file;
      console.log(`  ${mark} ${loc} [${i.code}] ${i.message}`);
    }
    for (const a of this.accepted) console.log(`  ✓ 承知 ${a.file} [${a.code}] ${a.message}`);
    console.log(this.summary());
  }

  toJSON() {
    return { name: this.name, files: [...this.files], errors: this.errors, warnings: this.warnings, accepted: this.accepted, notes: this.notes };
  }

  write(file) {
    const p = abs(file);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(this.toJSON(), null, 2), 'utf8');
  }

  exitCode({ strict = false } = {}) {
    if (this.errors.length) return 1;
    if (strict && this.warnings.length) return 1;
    return 0;
  }
}

const VALUE_KEYS = /^(report|channel|scope|id|out|output|book|only|report-dir|before|after|post-id|hash|density-legacy)$/;

export function parseArgs(argv = process.argv.slice(2)) {
  const flags = new Set();
  const values = new Map();
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const eq = key.indexOf('=');
      if (eq >= 0) values.set(key.slice(0, eq), key.slice(eq + 1));
      else if (VALUE_KEYS.test(key) && i + 1 < argv.length && !argv[i + 1].startsWith('--')) values.set(key, argv[++i]);
      else flags.add(key);
    } else {
      positional.push(a);
    }
  }
  return { flags, values, positional };
}

export function isMain(importMetaUrl) {
  return Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(importMetaUrl));
}

export function finish(report, args) {
  report.print({ quiet: args.flags.has('quiet') });
  const out = args.values.get('report');
  if (out) report.write(out);
  process.exit(report.exitCode({ strict: args.flags.has('strict') }));
}

let localPaths = null;

/** The first local path on each line. line is 1-based. */
export function findLocalPaths(text) {
  if (!localPaths) localPaths = (readPolicy('expressions.json').local_paths?.patterns || []).map((p) => new RegExp(p));
  const out = [];
  String(text || '').split('\n').forEach((l, i) => {
    for (const re of localPaths) {
      const m = re.exec(l);
      if (m) {
        out.push({ line: i + 1, found: m[0] });
        break;
      }
    }
  });
  return out;
}
