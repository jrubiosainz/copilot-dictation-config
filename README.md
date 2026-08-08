# Copilot Dictation Config

![hero](assets/hero.png)

CLI tool to scaffold, validate, and optimize dictation instruction files for VS Code 1.132's multilingual dictation feature.

## What it does

VS Code 1.132 introduced on-device dictation with Nemotron 3.5 and customizable instructions via `~/.copilot/dictation.md` and `.github/dictation.md`. This CLI helps you:

1. **Scaffold** dictation configs for your project with domain-specific terminology
2. **Validate** existing configs against the documented schema
3. **Merge** global and workspace-level instructions showing effective rules
4. **Analyze** your codebase to suggest terminology additions (function names, types, acronyms)

## Installation

```bash
npm install -g copilot-dictation-config
```

Or run directly:

```bash
npx copilot-dictation-config init
```

## Usage

### Initialize a project dictation config

```bash
copilot-dictation-config init
```

Scans your codebase for common terms (class names, exports, acronyms) and generates `.github/dictation.md` with suggested rules.

### Validate existing config

```bash
copilot-dictation-config validate
```

Checks both `~/.copilot/dictation.md` and `.github/dictation.md` for:
- Conflicting rules between global and workspace
- Unsupported directives
- Terms that shadow shell builtins

### Show effective rules

```bash
copilot-dictation-config effective
```

Merges global + workspace configs and shows the combined instruction set the model will receive.

### Analyze codebase for suggestions

```bash
copilot-dictation-config suggest --lang typescript
```

Parses source files and suggests dictation rules for:
- Exported symbols and type names
- Abbreviations and acronyms in identifiers
- CLI flags and subcommands

## Example output

```markdown
# Dictation Instructions

## Terminology
- "react query" → ReactQuery
- "use effect" → useEffect
- "env var" → environment variable
- "k eight s" → Kubernetes
- "postgres" → PostgreSQL

## Formatting
- Prefer camelCase for JavaScript identifiers
- Use backticks around inline code references
- Numbers in variable names stay as digits
```

## How it works

The tool uses lightweight AST parsing (via tree-sitter grammars when available, regex fallback) to extract identifiers from your source. It then generates phonetic mappings for CamelCase splits and common developer abbreviations.

## Supported languages

TypeScript, JavaScript, Python, Go, Rust, C#, Java

## License

MIT
