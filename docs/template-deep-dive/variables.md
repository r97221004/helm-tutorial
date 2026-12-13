# Variables

> `$name := value` creates a variable, and `$name = value` changes it. Variables let a template compute a value in steps, like a default name the user can override, instead of cramming everything into one pipeline.

---

The [previous page](if-else.md) put a whole `if`/`else` on one line and promised a cleaner way. This page delivers it with variables. You'll use them to add a feature to the sandbox chart's `fullname` template: a name the user can set.

### A custom name

Right now every object is named `<release>-<chart>`, built by the `fullname` template in `_helpers.tpl`:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" }}
{{- end }}
```

Say users should be able to choose the name themselves. Add a value for it at the top of `values.yaml`, empty by default, with a description:

```yaml
## @param customName Custom name for the chart's Kubernetes objects; defaults to {{ .Release.Name }}-{{ .Chart.Name }}
customName: ""
```

The braces in the comment are only text: Helm doesn't render `values.yaml`. The template should use `customName` when it's set, and `<release>-<chart>` when it's empty. The finished files are in [`examples/template-deep-dive/variables/templating-deep-dive/`](../../examples/template-deep-dive/variables/templating-deep-dive/).

### Creating a variable

A variable's name starts with `$`. You create one with `:=`, followed by any expression or pipeline:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- $fullName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- $fullName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

The first line computes the name and stores it in `$fullName`. An assignment prints nothing. The second line reads the variable and starts a pipeline with it, just as it would with a value like `.Values.test`. Render:

```bash
cd ~/charts/templating-deep-dive
helm template my-release . --show-only templates/deployment.yaml
```

```text
metadata:
  name: my-release-templating-deep-dive
```

Nothing changed in the output, which is the point. The value now has a name, so the template can change it before printing it.

### Changing a variable

Use `customName` if it's set. A string counts as true in an `if` unless it's empty, so `if .Values.customName` is all the test needs. To give an existing variable a new value, use `=`, not `:=`:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- $fullName := printf "%s-%s" .Release.Name .Chart.Name }}
{{ if .Values.customName }}
{{ $fullName = .Values.customName }}
{{ end }}
{{- $fullName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

Render, and it fails:

```text
Error: YAML parse error on templating-deep-dive/templates/deployment.yaml: … could not find expected ':'

Use --debug flag to render out invalid YAML
```

The message doesn't point at the template. Add `--debug`:

```text
metadata:
  name: 
my-release-templating-deep-dive
  labels:
```

The name is on a line of its own. The three new lines have no `{{-`, so the line break before `{{ if` stayed in the template's output. Every name now starts with a newline. `name:` is left empty, and the name below it, at column 0, is neither a key nor a list item.

This is the [blank-line problem](../creating-charts/go-templates-1.md#the-blank-line-problem) from Part 4, but worse. In a manifest a stray newline only leaves a gap. In a named template it becomes part of the value that every `include` inserts. Lines in a template body that should print nothing should all start with `{{-`:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- $fullName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- if .Values.customName }}
{{- $fullName = .Values.customName }}
{{- end }}
{{- $fullName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

Render again, and the default name is back. Now set a custom one:

```bash
helm template my-release . --set customName=my-custom-release | grep -E '^  name:'
```

```text
  name: my-custom-release-svc
  name: my-custom-release
```

The Service and the Deployment both changed, because both include `fullname`. The Service still adds its `-svc`. The custom name also goes through `trunc 63 | trimSuffix "-"`, so a name that's too long is cut just like the default.

> **`:=` creates, `=` changes.** Inside the `if`, `{{ $fullName := .Values.customName }}` would create a **new** `$fullName` that only lives until `end`. The outer one would be left untouched, and the custom name would never show up, with no error. The [next page](variable-scopes.md) covers why.

### The shorter way: `default`

"Use this value, or a fallback when it's empty" is so common that Sprig has a function for it. `default` takes the fallback first, then the value to check:

```text
default FALLBACK VALUE
```

It returns `VALUE` unless that's empty, and `FALLBACK` if it is. The value goes last, so it fits at the end of a pipe. You've already used it for the image tag: `.Values.image.tag | default .Chart.AppVersion`. Rewrite the template with it:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- $defaultName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- .Values.customName | default $defaultName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

The pipe passes `.Values.customName` as `default`'s last argument, so `default $defaultName` reads "or else `$defaultName`". Two lines instead of five, with no reassignment. Render both ways once more, with and without `--set customName=my-custom-release`, to check you get the same two names as before.

> **`default` treats `false` and `0` as empty.** It falls back on anything [empty](../creating-charts/go-templates-3.md#more-conditions), not just unset values. That's fine for strings, but wrong for switches and numbers. With `{{ .Values.service.enabled | default true }}`, a user who sets `enabled: false` still gets `true`, and `replicaCount: 0` with `default 1` gives 1. For those, put the default in `values.yaml` and read the value directly, as `service.enabled` already does. Or test whether the key exists with `hasKey`.

> **YAML comments don't switch off template code.** To keep the old version around while trying the new one, you might put `#` in front of its lines. That doesn't work: Helm runs every `{{ }}` before YAML comments mean anything, so the "commented-out" lines still run, including the `if` and the assignments. Use a template comment, `{{/* … */}}`, as on [Go Templates: Part 1](../creating-charts/go-templates-1.md#comments-yaml-or-template), or just delete the old lines.

### Variables in ordinary templates

Variables aren't limited to named templates. Any template file can use them. Here's the `replicas` choice from the [previous page](if-else.md#if-and-else-on-one-line) again, five replicas in production and two elsewhere, rewritten with a variable. It assumes an `environment` value like the one from that page's experiment:

```yaml
{{- $replicas := 2 }}
{{- if eq .Values.environment "production" }}
{{- $replicas = 5 }}
{{- end }}
apiVersion: apps/v1
kind: Deployment
...
spec:
  replicas: {{ $replicas }}
```

The decision sits at the top of the file, one step per line. The `replicas:` field just prints the result, with no spaces to trim inside the line. Each line that prints nothing starts with `{{-`, which removes the line break before it. Only the line break after `{{- end }}` remains, so the output starts with one empty line, which YAML ignores. This is the same `:=`, `if`, `=` pattern as the `fullname` template, just outside a `define`. Adding a third environment is one more `else if` in the block, not a longer one-liner.

### Why use a variable at all?

`$defaultName` is used once. You could write the whole thing as one pipeline:

```yaml
{{- .Values.customName | default (printf "%s-%s" .Release.Name .Chart.Name) | trunc 63 | trimSuffix "-" }}
```

It works, but it's long, and it needs parentheses so `printf` runs before `default` sees its result. A variable gives that inner step a name. Each line then does one thing: compute the fallback, then pick, cut and trim. Use a variable whenever an expression gets hard to read, or when the same value is needed more than once in a template.

> **This is how `helm create` does it.** The scaffold's `fullname` helper, from [Creating New Charts](../creating-charts/helm-create.md), follows the same pattern with a value called `fullnameOverride`, and also uses variables for its in-between results. Real charts use the names `fullnameOverride` and `nameOverride` for this, so prefer those over a name like `customName` in your own charts.

### Reading variables in other charts

When you see `$something` in a template, it's a variable. To know its value, look upward in the same block for its `:=`, and then for any `=` that changes it after that. A variable only exists in the block where it's created, from the `:=` onward. `$fullName` in one `define` can't be read from another template.

Variables appear most often with `range`, which loops over lists and maps and can store each item in a variable. That's coming up on [Using range to Iterate over Lists](range-lists.md). The [next page](variable-scopes.md) looks at where a variable can be used, and why `:=` inside an `if` doesn't change the variable outside it.

---

[← If and If-Else Statements](if-else.md) · [↑ Contents](../../README.md) · [Variable Scopes →](variable-scopes.md)
