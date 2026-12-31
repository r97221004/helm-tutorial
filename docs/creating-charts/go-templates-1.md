# Introduction to Go Templates: Part 1

> Helm templates are YAML with Go template actions inside `{{ }}`. This page covers the three things you'll use in every chart: printing a value, writing comments that disappear, and trimming the blank lines actions leave behind.

---

The NGINX chart from the [previous page](first-chart.md) is plain YAML, and plain YAML can't change between installs. To make it configurable, its templates need Go template syntax, the language Helm uses to fill them in. You'll hardly ever write a chart without it.

Before changing the NGINX chart, try the syntax somewhere you can see its effect right away: a small sandbox chart that you only render with `helm template` and never install.

### A sandbox chart

Create it next to the NGINX chart on the VM:

```bash
mkdir -p ~/charts/intro-go-templating/templates
cd ~/charts/intro-go-templating
```

Give it a minimal `Chart.yaml`:

```yaml
apiVersion: v2
name: intro-go-templating
description: A sandbox chart for trying out Go template syntax. Render it with helm template; never install it.
version: 0.1.0
appVersion: "0.1.0"
```

Create an empty `values.yaml` too, and render the chart. The `.` is the chart folder, since you're inside it:

```bash
touch values.yaml
helm template my-release .
```

Nothing is printed, and there's no error: `templates/` is empty, so there's nothing to render. `my-release` is the release name Helm uses while rendering; you'll see it come back below.

Now add a file to `templates/`. The name doesn't matter; call it `sandbox.yaml`:

```yaml
test: true
```

```bash
helm template my-release .
```

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
test: true
```

`test: true` isn't a Kubernetes object, and `helm install` would fail on it. `helm template` doesn't care: it only renders the files and prints the result. That's what makes this chart a sandbox. The finished files are in [`examples/creating-charts/go-templates-1/intro-go-templating/`](../../examples/creating-charts/go-templates-1/intro-go-templating/).

### `{{ }}`: print a value

Everything between `{{` and `}}` is an **action**: an instruction for the template engine instead of text to copy. When Helm renders the file, it replaces the action with its result and copies everything else as it is.

Put a value in `values.yaml`:

```yaml
test: I am a string
```

And read it in `sandbox.yaml`:

```yaml
test: {{ .Values.test }}
```

```bash
helm template my-release .
```

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
test: I am a string
```

`.Values.test` means "the key `test` in the values". The leading `.` stands for all the data Helm passes to the template, and `Values` is one part of it: the merged values, from `values.yaml` and from whatever the user passes. `Release` and `Chart`, which you'll meet below, are two other parts. So the precedence rules from [Setting Values via Files](../helm-fundamentals/values-files.md#which-value-wins) apply here too:

```bash
helm template my-release . --set test=hello
```

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
test: hello
```

That's the whole idea behind a chart: the template decides *where* a value goes, and the values decide *what* it is.

### Comments: YAML or template

A template can hold two kinds of comments. Replace `sandbox.yaml` with:

```yaml
# I am a YAML comment and I will remain in the output
{{/* I am a template comment and I will be removed */}}
test: {{ .Values.test }}
```

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
# I am a YAML comment and I will remain in the output

test: I am a string
```

- **`# …`** is ordinary text to the template engine, so it's copied into the output. Use it for comments that help someone reading the rendered YAML.
- **`{{/* … */}}`** is a template comment. The engine drops it, so it never reaches the cluster. Use it to explain the template itself. Leave no space between the braces and the comment marks: `{{ /* … */ }}` is a parse error.

> **`#` doesn't switch off an action.** The engine knows nothing about YAML comments, so it still runs the `{{ }}` in `# test: {{ .Values.test }}`, and if that action fails, so does the render. To disable a template line, wrap all of it in a template comment: `{{/* test: {{ .Values.test }} */}}`.

But look at the output: the template comment is gone, and the line it was on is still there, now empty.

### The blank-line problem

The engine removes the action, but not the newline after it, nor the spaces in front of it. One empty line is harmless. But comments, conditions and loops all sit on lines of their own, and every one of them leaves a gap. Add a block with a comment above each label:

```yaml
# I am a YAML comment and I will remain in the output
{{/* I am a template comment and I will be removed */}}
test: {{ .Values.test }}
labels:
  {{/* The app label comes from the release */}}
  app: {{ .Release.Name }}
  {{/* The chart label comes from the chart */}}
  chart: {{ .Chart.Name }}
```

`.Release.Name` is the release name, `my-release` here, and `.Chart.Name` is the `name` in `Chart.yaml`. Both get their own page, [Using Release and Chart Information](built-in-objects.md). Render it:

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
# I am a YAML comment and I will remain in the output

test: I am a string
labels:

  app: my-release

  chart: intro-go-templating
```

Three comments, three gaps. It's still valid YAML, but in a real chart with dozens of conditions it becomes hard to read, and the gaps come with leftover spaces that are easy to miss.

### `{{-` and `-}}`: trim whitespace

A dash inside the braces trims whitespace (spaces, tabs and newlines) next to the action:

| Syntax | Trims |
|--------|-------|
| `{{- …` | all whitespace **before** the action, back to the previous text |
| `… -}}` | all whitespace **after** the action, up to the next text |

Add a leading dash to each template comment:

```yaml
# I am a YAML comment and I will remain in the output
{{- /* I am a template comment and I will be removed */}}
test: {{ .Values.test }}
labels:
  {{- /* The app label comes from the release */}}
  app: {{ .Release.Name }}
  {{- /* The chart label comes from the chart */}}
  chart: {{ .Chart.Name }}
```

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
# I am a YAML comment and I will remain in the output
test: I am a string
labels:
  app: my-release
  chart: intro-go-templating
```

Here's what happened at `labels:`. `{{-` removed the newline after `labels:` and the two spaces before the comment, so the comment now sits at the end of the `labels:` line. Then the comment itself vanished. The newline and indentation **after** it are untouched, so `app:` starts on the next line, correctly indented. That's why the leading dash is the one you'll see most: it pulls a line that should produce nothing up onto the previous line, where it disappears.

> **The space after the dash is required.** Write `{{- .Values.test }}`, not `{{-.Values.test }}`. Without the space, the dash is read as part of what follows, a minus sign, and rendering fails with a parse error. The same goes for `-}}`: put a space before the dash. That includes comments: `{{/*` has no space, but `{{- /*` needs one.

### Trimming too much

A dash on both sides is tempting, and often wrong. In `sandbox.yaml`, change only the first label comment to `{{- /* … */ -}}`:

```yaml
labels:
  {{- /* The app label comes from the release */ -}}
  app: {{ .Release.Name }}
  {{- /* The chart label comes from the chart */}}
  chart: {{ .Chart.Name }}
```

```bash
helm template my-release .
```

```text
Error: YAML parse error on intro-go-templating/templates/sandbox.yaml: … mapping values are not allowed in this context

Use --debug flag to render out invalid YAML
```

Helm parses every rendered file as YAML, and this one doesn't parse. Take the hint and add `--debug`: Helm then prints the rendered file along with the error. The part that matters:

```bash
helm template my-release . --debug
```

```text
labels:app: my-release
  chart: intro-go-templating
```

The trailing `-}}` also ate the newline and indentation before `app:`, gluing it onto `labels:`. The `chart:` line below it is now indented under a plain value, which YAML can't make sense of.

An error is the lucky case. On its own, `labels:app: my-release` is valid YAML: a key named `labels:app`. When a glued line happens to parse, `helm template` shows no error at all. On install, the API server rejects a field it doesn't know, but not where any key is allowed, like `annotations` or a ConfigMap's `data`. There, the mistake goes in unnoticed.

YAML cares about every space, so whitespace control is something you'll do in nearly every template. Two habits help:

- **Start with `{{-` alone.** Add `-}}` only when you can say which whitespace it should remove.
- **Render after every change.** `helm template` shows exactly what the dashes did, before the cluster sees it.

The [next page](go-templates-2.md) continues with what goes *inside* the braces.

---

[← Creating Our First Helm Chart](first-chart.md) · [↑ Contents](../../README.md) · [Introduction to Go Templates: Part 2 →](go-templates-2.md)
