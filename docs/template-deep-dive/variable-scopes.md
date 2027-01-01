# Variable Scopes

> A variable exists only inside the block where it's created, from its `:=` to that block's `end`, including any blocks nested inside. To set a variable in an `if` and use it after the `end`, create it before the `if` and change it inside with `=`.

---

The [previous page](variables.md) created `$defaultName` in the `fullname` template and used it on the next line. It also warned that `:=` inside an `if` doesn't change the variable outside it. This page explains why: every variable has a **scope**, the part of the template where it can be used. The examples use `~/charts/templating-deep-dive` as the previous page left it, and put it back that way at the end.

### A variable belongs to its block

Here's `_helpers.tpl`'s `fullname` template from the previous page:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- $defaultName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- .Values.customName | default $defaultName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

`$defaultName` is created inside the `define` block. Try to read it from somewhere else. In `deployment.yaml`, add a placeholder label under the Deployment's `labels`:

```yaml
metadata:
  name: {{ include "templating-deep-dive.fullname" . }}
  labels:
    {{- include "templating-deep-dive.labels" . | nindent 4 }}
    placeholder: {{ $defaultName }}
```

```bash
cd ~/charts/templating-deep-dive
helm template my-release .
```

```text
Error: parse error at (templating-deep-dive/templates/deployment.yaml:7): undefined variable "$defaultName"
```

`deployment.yaml` never created `$defaultName`, so it doesn't exist there. Including `fullname` runs that template, but its variables stay inside it. It works like a local variable in a function: it can't be seen from outside the function that declares it.

The error starts with **parse error**. Helm checks variables when it reads the templates, before it renders anything. Reading a misspelled or out-of-scope variable fails the render even on a line that would never run, such as one inside an `if` whose condition is false. That's stricter than `.Values`, where a misspelled key just prints nothing. Remove the placeholder label.

### `if` and `else` are blocks too

The same rule applies to every block, not just `define`. Rewrite `fullname` the way you might in another language: set the variable in one branch or the other, then use it.

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- if .Values.customName }}
{{- $fullName := .Values.customName }}
{{- else }}
{{- $fullName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- end }}
{{- $fullName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

```text
Error: parse error at (templating-deep-dive/templates/_helpers.tpl:7): undefined variable "$fullName"
```

Line 7 is the last `$fullName`, the one after `end`. Each branch created its own `$fullName`, and each one ended at the branch's end. The first at `else`, the second at `end`. By line 7 neither exists.

### The fix: create it outside, change it inside

The [previous page's](variables.md#changing-a-variable) version works because it creates the variable **before** the `if`, in the block where it's used, and only changes it inside:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- $fullName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- if .Values.customName }}
{{- $fullName = .Values.customName }}
{{- end }}
{{- $fullName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

`$fullName` now belongs to the `define` block, so it lasts until the `define`'s `end`. A nested block can use the variables of the blocks around it, so the `if` can see `$fullName`. With `=`, it changes that variable rather than making a new one. Render with and without `--set customName=my-custom-release`, and both names come out right.

> **Assigning is checked later.** A typo on the left of `=`, like `{{- $fulName = .Values.customName }}`, only fails when that line runs. Inside `if .Values.customName`, the chart renders and passes `helm lint` until someone sets `customName`, and only then stops with "undefined variable: $fulName". So render every branch, not just the default one.

### The silent mistake: `:=` inside

Now change one character. Make the assignment inside the `if` use `:=` again:

```yaml
{{- $fullName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- if .Values.customName }}
{{- $fullName := .Values.customName }}
{{- end }}
{{- $fullName | trunc 63 | trimSuffix "-" }}
```

```bash
helm template my-release . --set customName=my-custom-release --show-only templates/deployment.yaml | grep -m1 'name:'
```

```text
  name: my-release-templating-deep-dive
```

There's no error this time, and the custom name is ignored. `:=` inside the `if` created a **second** `$fullName`, belonging to the `if` block. It hides the outer one until `end`, then disappears. The outer `$fullName` never changed, and the last line prints it.

This is the worst of the three cases. The undefined variable failed loudly. This one renders without error and ships the wrong name. When a value set inside an `if` doesn't seem to stick, look for a `:=` that should be `=`.

### The rules

| Where the variable is created | Where it can be used |
|-------------------------------|----------------------|
| in a template file, outside any block | the rest of that file, including inside its `if`, `range` and `with` blocks. Not inside a `define`, which is a separate template |
| inside a `define` | the rest of that `define` only. Not in the templates that include it |
| inside an `if` or `else` branch | the rest of that branch only. Gone after the next `else` or `end` |
| in the condition of an `if`, like `{{ if $x := .Values.y }}` | every branch of that `if`, including `else`. Gone after its `end` |
| inside `range` or `with` | the rest of that block only |

Three things follow from the table:

- **A variable starts at its `:=`.** Using it on an earlier line fails, even in the same block.
- **Inner blocks see outer variables.** They can read them, and change them with `=`.
- **Templates don't share variables.** To pass a value between templates, put it in `values.yaml`, compute it in a named template and `include` it, or pass it as the context.

> **`$` is always there.** One variable needs no `:=`: `$` on its own is set at the start of every template to the data it was given. In a template file, that's the top-level object, so `$.Values` and `$.Release.Name` work anywhere in the file. Inside a `define`, it's whatever `include` passed. That seems redundant while `.` means the same thing. It stops being redundant inside `range` and `with`, which change what `.` means. [Understanding the Dot](dot-variable.md) shows when you need it.

`range` and `with` come later in this part: [Using range to Iterate over Lists](range-lists.md) and [Using with Blocks](with-blocks.md). The same rules apply to them.

### Put it back

Restore `fullname` to the previous page's `default` version, the one at the top of this page:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- $defaultName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- .Values.customName | default $defaultName | trunc 63 | trimSuffix "-" }}
{{- end }}
```

It sidesteps the scope question entirely: no `if`, so nothing to create in the wrong block. The chart is now exactly as the previous page left it, in [`examples/template-deep-dive/variables/templating-deep-dive/`](../../examples/template-deep-dive/variables/templating-deep-dive/).

The [next page](range-lists.md) introduces `range`, which loops over a list and is where you'll use variables most.

---

[← Variables](variables.md) · [↑ Contents](../../README.md) · [Using range to Iterate over Lists →](range-lists.md)
