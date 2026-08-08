#!/usr/bin/env node

import { readFileSync, existsSync, writeFileSync, readdirSync, statSync } from 'fs';
import { join, resolve, extname, basename } from 'path';
import { homedir } from 'os';

const GLOBAL_CONFIG = join(homedir(), '.copilot', 'dictation.md');
const WORKSPACE_CONFIG = '.github/dictation.md';

const LANG_EXTENSIONS = {
  typescript: ['.ts', '.tsx'],
  javascript: ['.js', '.jsx', '.mjs'],
  python: ['.py'],
  go: ['.go'],
  rust: ['.rs'],
  csharp: ['.cs'],
  java: ['.java']
};

// Split camelCase/PascalCase into words
function splitIdentifier(name) {
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase()
    .split(/\s+/)
    .filter(w => w.length > 1);
}

// Extract exported identifiers from source files
function extractIdentifiers(content, ext) {
  const identifiers = new Set();
  const patterns = [
    /export\s+(?:default\s+)?(?:class|function|const|let|var|type|interface|enum)\s+([A-Za-z_]\w*)/g,
    /(?:class|function)\s+([A-Z][A-Za-z0-9_]*)/g,
    /def\s+([a-z_]\w*)/g,
    /func\s+([A-Z][A-Za-z0-9_]*)/g,
    /(?:struct|impl|enum|trait)\s+([A-Z][A-Za-z0-9_]*)/g,
  ];
  for (const pat of patterns) {
    let m;
    while ((m = pat.exec(content)) !== null) {
      if (m[1].length > 3) identifiers.add(m[1]);
    }
  }
  return identifiers;
}

// Walk directory (shallow, skip node_modules/.git)
function walkDir(dir, extensions, depth = 3) {
  const results = [];
  if (depth <= 0) return results;
  try {
    for (const entry of readdirSync(dir)) {
      if (entry.startsWith('.') || entry === 'node_modules' || entry === 'vendor' || entry === 'dist' || entry === 'build') continue;
      const full = join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) {
        results.push(...walkDir(full, extensions, depth - 1));
      } else if (extensions.includes(extname(entry))) {
        results.push(full);
      }
    }
  } catch {}
  return results;
}

// Parse a dictation.md into sections
function parseDictationConfig(content) {
  const sections = {};
  let current = '_root';
  sections[current] = [];
  for (const line of content.split('\n')) {
    const heading = line.match(/^##\s+(.+)/);
    if (heading) {
      current = heading[1].trim().toLowerCase();
      sections[current] = [];
    } else if (line.trim()) {
      sections[current].push(line);
    }
  }
  return sections;
}

// Generate dictation rules from identifiers
function generateRules(identifiers) {
  const rules = [];
  for (const id of [...identifiers].sort()) {
    const words = splitIdentifier(id);
    if (words.length >= 2) {
      rules.push(`- "${words.join(' ')}" → ${id}`);
    }
  }
  return rules;
}

// COMMANDS
async function cmdInit(lang) {
  const cwd = process.cwd();
  const extensions = LANG_EXTENSIONS[lang] || LANG_EXTENSIONS.typescript;
  const files = walkDir(cwd, extensions);
  const allIds = new Set();
  
  for (const f of files.slice(0, 100)) {
    try {
      const content = readFileSync(f, 'utf8');
      for (const id of extractIdentifiers(content, extname(f))) {
        allIds.add(id);
      }
    } catch {}
  }

  const rules = generateRules(allIds);
  const output = `# Dictation Instructions

## Terminology
${rules.length > 0 ? rules.slice(0, 30).join('\n') : '- Add project-specific terms here'}

## Formatting
- Prefer camelCase for JavaScript/TypeScript identifiers
- Use backticks around inline code references
- Numbers in variable names stay as digits
- Spell out abbreviations on first use

## Shell commands
- "dash" → -
- "double dash" → --
- "pipe" → |
- "redirect" → >
`;

  const outDir = join(cwd, '.github');
  if (!existsSync(outDir)) {
    const { mkdirSync } = await import('fs');
    mkdirSync(outDir, { recursive: true });
  }
  writeFileSync(join(cwd, WORKSPACE_CONFIG), output);
  console.log(`✓ Created ${WORKSPACE_CONFIG} with ${rules.length} terminology rules from ${files.length} source files`);
}

function cmdValidate() {
  const issues = [];
  const configs = [];

  if (existsSync(GLOBAL_CONFIG)) {
    configs.push({ path: GLOBAL_CONFIG, label: 'global', content: readFileSync(GLOBAL_CONFIG, 'utf8') });
  }
  if (existsSync(WORKSPACE_CONFIG)) {
    configs.push({ path: WORKSPACE_CONFIG, label: 'workspace', content: readFileSync(WORKSPACE_CONFIG, 'utf8') });
  }

  if (configs.length === 0) {
    console.log('✗ No dictation config found. Run `copilot-dictation-config init` first.');
    process.exit(1);
  }

  for (const cfg of configs) {
    const sections = parseDictationConfig(cfg.content);
    // Check for arrow rules
    const termSection = sections['terminology'] || [];
    for (const line of termSection) {
      const match = line.match(/^-\s*"([^"]+)"\s*→\s*(.+)/);
      if (match) {
        const spoken = match[1];
        const target = match[2].trim();
        // Check shell builtin shadows
        const builtins = ['cd', 'ls', 'rm', 'mv', 'cp', 'cat', 'echo', 'grep', 'find', 'test'];
        if (builtins.includes(spoken.toLowerCase())) {
          issues.push(`[${cfg.label}] Term "${spoken}" shadows shell builtin "${spoken}"`);
        }
      }
    }
  }

  // Check conflicts between global and workspace
  if (configs.length === 2) {
    const g = parseDictationConfig(configs[0].content);
    const w = parseDictationConfig(configs[1].content);
    const gTerms = new Map();
    for (const line of (g['terminology'] || [])) {
      const m = line.match(/^-\s*"([^"]+)"\s*→/);
      if (m) gTerms.set(m[1].toLowerCase(), line);
    }
    for (const line of (w['terminology'] || [])) {
      const m = line.match(/^-\s*"([^"]+)"\s*→\s*(.+)/);
      if (m && gTerms.has(m[1].toLowerCase())) {
        issues.push(`[conflict] "${m[1]}" defined in both global and workspace with different targets`);
      }
    }
  }

  if (issues.length === 0) {
    console.log(`✓ ${configs.map(c => c.label).join(' + ')} config valid. No issues found.`);
  } else {
    console.log(`Found ${issues.length} issue(s):`);
    issues.forEach(i => console.log(`  ⚠ ${i}`));
    process.exit(1);
  }
}

function cmdEffective() {
  const parts = [];
  if (existsSync(GLOBAL_CONFIG)) {
    parts.push(`# Global (~/.copilot/dictation.md)\n\n${readFileSync(GLOBAL_CONFIG, 'utf8')}`);
  }
  if (existsSync(WORKSPACE_CONFIG)) {
    parts.push(`# Workspace (.github/dictation.md)\n\n${readFileSync(WORKSPACE_CONFIG, 'utf8')}`);
  }
  if (parts.length === 0) {
    console.log('No dictation configs found.');
    process.exit(1);
  }
  console.log('=== Effective Dictation Instructions ===\n');
  console.log(parts.join('\n---\n\n'));
}

function cmdSuggest(lang) {
  const cwd = process.cwd();
  const extensions = LANG_EXTENSIONS[lang] || LANG_EXTENSIONS.typescript;
  const files = walkDir(cwd, extensions);
  const allIds = new Set();
  
  for (const f of files.slice(0, 100)) {
    try {
      const content = readFileSync(f, 'utf8');
      for (const id of extractIdentifiers(content, extname(f))) {
        allIds.add(id);
      }
    } catch {}
  }

  const rules = generateRules(allIds);
  if (rules.length === 0) {
    console.log('No multi-word identifiers found to suggest.');
    return;
  }
  console.log(`Suggested dictation rules from ${files.length} files:\n`);
  console.log(rules.slice(0, 40).join('\n'));
  if (rules.length > 40) console.log(`\n... and ${rules.length - 40} more`);
}

// CLI router
const [,, cmd, ...args] = process.argv;
const langFlag = args.indexOf('--lang');
const lang = langFlag >= 0 ? args[langFlag + 1] : 'typescript';

switch (cmd) {
  case 'init': cmdInit(lang); break;
  case 'validate': cmdValidate(); break;
  case 'effective': cmdEffective(); break;
  case 'suggest': cmdSuggest(lang); break;
  default:
    console.log(`copilot-dictation-config — Manage VS Code 1.132 dictation instructions

Commands:
  init              Scaffold .github/dictation.md from codebase analysis
  validate          Check configs for conflicts and issues
  effective         Show merged global + workspace instructions
  suggest --lang X  Suggest terminology rules from source code

Options:
  --lang <lang>     Language: typescript|javascript|python|go|rust|csharp|java
`);
}
