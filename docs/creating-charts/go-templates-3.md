# Introduction to Go Templates: Part 3

> `{{ if }}`, `{{ else if }}`, `{{ else }}` and `{{ end }}` decide which lines of a template are rendered at all. Conditions are functions too, like `eq .Values.environment "production"`, and every control line needs `{{-` to leave no gap.

---

So far, every line of the sandbox's templates ended up in the output; functions only changed what a line said. **Flow control** decides *whether* lines are rendered. Go templates have conditions (`if`), loops (`range`) and a few more. This page covers conditions, the one you'll use in nearly every chart.

You'll keep working in `~/charts/intro-go-templating`. The finished files are in [`examples/creating-charts/go-templates-3/intro-go-templating/`](../../examples/creating-charts/go-templates-3/intro-go-templating/).

### A new template file

First, add a value to `values.yaml` for the templates to decide on:

```yaml
test: I am a string
environment: production
```

Then leave `sandbox.yaml` from the [previous page](go-templates-2.md) as it is, and write the new example in a second file, `templates/conditionals.yaml`. A chart can have as many templates as you like, and Helm renders each one as its own document.

### if, else, end

The goal: one set of labels for production, another for everything else. Write `conditionals.yaml` without any dashes first:

```yaml
labels:
  {{ if eq .Values.environment "production" }}
  environment: production
  build: stable
  publicIngress: "true"
  {{ else }}
  environment: dev
  build: alpha
  publicIngress: "false"
  {{ end }}
```

- **`{{ if CONDITION }}`** renders the lines below it only if the condition is true.
- **`{{ else }}`** starts the lines to render when it's false. It's optional.
- **`{{ end }}`** closes the block. Every `if` needs one; forget it and rendering fails with an "unexpected EOF" error.

The condition is `eq .Values.environment "production"`. That's the function syntax from the previous page: `eq` is a function that returns true if its arguments are equal. The comparison comes first, then the two things to compare, not `.Values.environment == "production"` as in most languages.

Render it. `--show-only` limits the output to one template, so `sandbox.yaml` doesn't get in the way:

```bash
helm template my-release . --show-only templates/conditionals.yaml
```

```text
---
# Source: intro-go-templating/templates/conditionals.yaml
labels:

  environment: production
  build: stable
  publicIngress: "true"
```

The production labels are in, the dev labels are out. And there's the gap from [Part 1](go-templates-1.md#the-blank-line-problem) again: the `{{ if }}` line rendered nothing but left its line behind. The `{{ else }}` and `{{ end }}` lines leave gaps too, but they happen to fall at the end of the file, where Helm trims them away.

The quotes around `"true"` and `"false"` matter: a Kubernetes label's value has to be a string, and the API server rejects a bare `true`.

Now override the value:

```bash
helm template my-release . --show-only templates/conditionals.yaml --set environment=staging
```

```text
---
# Source: intro-go-templating/templates/conditionals.yaml
labels:

  environment: dev
  build: alpha
  publicIngress: "false"
```

Anything that isn't `production` gets the `else` branch, so `staging` is treated as dev.

### Trim the control lines

Every `if`, `else` and `end` sits on a line of its own and should produce nothing, exactly the case `{{-` is for. Add a leading dash to all three:

```yaml
labels:
  {{- if eq .Values.environment "production" }}
  environment: production
  build: stable
  publicIngress: "true"
  {{- else }}
  environment: dev
  build: alpha
  publicIngress: "false"
  {{- end }}
```

```text
---
# Source: intro-go-templating/templates/conditionals.yaml
labels:
  environment: production
  build: stable
  publicIngress: "true"
```

No gap. This is how you'll see conditions written in almost every chart: `{{- if }}`, `{{- else }}`, `{{- end }}`, each indented to match the lines it controls. Some editors insert a matching dash on the other side when you type one; remove it, for the reason on [Trimming too much](go-templates-1.md#trimming-too-much).

### else if

To give `staging` labels of its own, add an `else if` branch between `if` and `else`:

```yaml
labels:
  {{- if eq .Values.environment "production" }}
  environment: production
  build: stable
  publicIngress: "true"
  {{- else if eq .Values.environment "staging" }}
  environment: staging
  build: beta
  publicIngress: "false"
  {{- else }}
  environment: dev
  build: alpha
  publicIngress: "false"
  {{- end }}
```

```bash
helm template my-release . --show-only templates/conditionals.yaml --set environment=staging
```

```text
---
# Source: intro-go-templating/templates/conditionals.yaml
labels:
  environment: staging
  build: beta
  publicIngress: "false"
```

The branches are checked top to bottom, and only the first true one is rendered. You can add as many `else if` branches as you need; there's still only one `end`.

### More conditions

`eq` is one of several comparison and logic functions. All of them use the same syntax, function first:

| Function | True when | Example |
|----------|-----------|---------|
| `eq` | the first argument equals any of the others | `eq .Values.environment "production" "prod"` |
| `ne` | the two arguments differ | `ne .Values.environment "dev"` |
| `lt`, `le`, `gt`, `ge` | less than, less or equal, greater than, greater or equal | `gt (len .Values.hosts) 1` |
| `and`, `or` | all / any of the arguments are true | `and .Values.ingress.enabled .Values.tls` |
| `not` | the argument is false | `not .Values.debug` |

Combine them with parentheses: `{{- if and (eq .Values.environment "production") .Values.ingress.enabled }}`.

> **Comparing numbers from values.** Helm reads every number in the values as a decimal (a `float64`), and `eq`, `gt`, `lt` and the others refuse to compare a decimal with a whole number: `gt .Values.replicaCount 1` fails with "incompatible types for comparison". Convert first with the `int` function: `gt (int .Values.replicaCount) 1`. That works whether the number came from `values.yaml` or from `--set`, which passes whole numbers as integers.

A condition doesn't have to be a comparison. `{{- if .Values.something }}` is true unless the value is **empty**: `false`, `0`, an empty string, an empty list or map, or a key that isn't set at all. That's how charts switch whole features on and off with a value like `ingress.enabled: true`, which [Conditionally Deploying Kubernetes Resources](conditionals.md) builds on.

Two catches:

- **The string `"false"` is true**, because it isn't empty. You get one from quotes in `values.yaml`, or from `--set-string`. Write `false` without quotes.
- **A missing parent is an error.** `.Values.ingress.enabled` only counts as unset if `ingress` itself exists. If `ingress` is missing too, rendering fails with a nil pointer error instead.

### What the three pages covered

| Syntax | What it does | Page |
|--------|--------------|------|
| `{{ .Values.x }}` | print a value | [Part 1](go-templates-1.md) |
| `{{/* … */}}` | a comment that isn't rendered | [Part 1](go-templates-1.md) |
| `{{- …` / `… -}}` | trim whitespace before / after an action | [Part 1](go-templates-1.md) |
| `.` | the current context: `.Values`, `.Release`, `.Chart` | [Part 2](go-templates-2.md) |
| `func arg1 arg2` | call a function | [Part 2](go-templates-2.md) |
| `a \| func` | pass `a` as the last argument of `func` | [Part 2](go-templates-2.md) |
| `{{- if }}` … `{{- else if }}` … `{{- else }}` … `{{- end }}` | render lines only when a condition holds | this page |

That's enough to start turning the NGINX chart from [Creating Our First Helm Chart](first-chart.md) into a real template. Go templates can do more, like loops with `range`, `with` (which changes what `.` means), variables and named templates. Part 5 covers those, starting with [Template Functions and Pipelines](../template-deep-dive/template-functions-pipelines.md). The [next page](values-yaml.md) moves its hard-coded settings into `values.yaml`.

---

[← Introduction to Go Templates: Part 2](go-templates-2.md) · [↑ Contents](../../README.md) · [Adding Values to values.yaml →](values-yaml.md)
