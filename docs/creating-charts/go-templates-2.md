# Introduction to Go Templates: Part 2

> The `.` in `.Values.test` is the data the template is working with. Functions transform that data, written as `name arg1 arg2` with no parentheses, and pipes chain them: `.Values.test | lower | replace " " "-"`.

---

The [previous page](go-templates-1.md) printed values with `{{ .Values.test }}`. This one looks at the `.` at the start of that expression, then at functions, which change a value before it's printed. You'll keep working in the sandbox chart, `~/charts/intro-go-templating`, with the same `values.yaml`:

```yaml
test: I am a string
```

Replace `templates/sandbox.yaml` with an empty file. Each section below adds a few lines to it, so by the end one `helm template` shows every result side by side. The finished file is in [`examples/creating-charts/go-templates-2/intro-go-templating/`](../../examples/creating-charts/go-templates-2/intro-go-templating/).

### The dot is the current context

`.` stands for the **current context**: the data the template is working with at that point. At the top of a template file, outside any block, it's the top-level object Helm passes in. The three parts of it you'll use most:

| Object | What's in it | Example |
|--------|--------------|---------|
| `.Values` | the merged values: `values.yaml`, then `-f` files, then `--set` | `.Values.test` |
| `.Release` | the release being installed or rendered | `.Release.Name`, `.Release.Namespace` |
| `.Chart` | the fields of `Chart.yaml` | `.Chart.Name`, `.Chart.Version` |

There are a few more, like `.Capabilities` (what the cluster supports) and `.Files` (other files in the chart), which you'll meet when you need them.

Add four lines to `sandbox.yaml`:

```yaml
release: {{ .Release.Name }}
namespace: {{ .Release.Namespace }}
chart: {{ .Chart.Name }}
chartVersion: {{ .Chart.Version }}
```

```bash
helm template my-release .
```

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
release: my-release
namespace: default
chart: intro-go-templating
chartVersion: 0.1.0
```

The two kinds of values come from different places. `.Chart` comes from the chart itself: `Chart.yaml` says `intro-go-templating`, version `0.1.0`. `.Release` describes an install that `helm template` only pretends to do: `my-release` is the name you passed, and `default` is the namespace of your current kubectl context, or whatever you pass with `-n`. With `helm install`, the same fields describe the real release. [Using Release and Chart Information](built-in-objects.md) covers both objects in full.

Why call it the *current* context? Because some blocks change what `.` means inside them. Inside a loop over a list, for example, `.` is the current item, not the top-level object. You'll see that on the following pages; for now, `.` at the top of a file always means the top-level object.

### Functions

A function takes arguments and returns a result. In a template, you write the function's name followed by its arguments, separated by spaces, with no parentheses and no commas:

```text
functionName arg1 arg2 arg3
```

`lower` takes one argument and returns it in lowercase. `replace` takes three: the text to find, what to put in its place, and the string to search in, **in that order**. Add a comment line and two keys:

```yaml
{{- /* Functions: name arg1 arg2 ... */}}
lower: {{ lower .Values.test }}
replace: {{ replace " " "-" .Values.test }}
```

The comment uses `{{-`, as on the previous page, so it doesn't leave a gap in the output. Render again; the output now ends with:

```text
lower: i am a string
replace: I-am-a-string
```

`.Values.test` itself hasn't changed. Functions like these return a new value and leave their arguments alone.

Most functions you'll use don't come from Go itself. Helm adds the [Sprig](https://masterminds.github.io/sprig/) library, more than 100 functions for strings, numbers, lists and dates, plus a few of its own, like `toYaml` and `required`. They're all listed in Helm's [template function list](https://helm.sh/docs/chart_template_guide/function_list/).

### Combining functions: parentheses

What if you want both: spaces replaced **and** lowercase? Passing one function's result to another doesn't work as you might write it first. Add this line and render, to see it fail:

```yaml
grouped: {{ lower replace " " "-" .Values.test }}   # wrong
```

```text
Error: intro-go-templating/templates/sandbox.yaml:8:12
  executing "intro-go-templating/templates/sandbox.yaml" at <lower>:
    wrong number of args for lower: want 1 got 4
```

The first line says where: the file, the line and the column (your line number may differ). The last says what: the engine read this as `lower` with four arguments, `replace`, `" "`, `"-"` and `.Values.test`, but `lower` takes exactly one. Delete that line, and wrap the inner call in parentheses instead, so that its result becomes the single argument. Add it under a new comment:

```yaml
{{- /* Combining functions */}}
grouped: {{ lower (replace " " "-" .Values.test) }}
```

The output now ends with:

```text
grouped: i-am-a-string
```

Parentheses work, but with three or four functions they nest quickly and you have to read them inside out.

### Combining functions: pipes

A **pipe**, `|`, does the same thing from left to right. It takes the result on its left and passes it as the **last** argument of the function on its right. Add two more lines below `grouped`:

```yaml
piped: {{ replace " " "-" .Values.test | lower }}
pipedOtherOrder: {{ .Values.test | lower | replace " " "-" }}
```

The output now ends with:

```text
grouped: i-am-a-string
piped: i-am-a-string
pipedOtherOrder: i-am-a-string
```

Read `pipedOtherOrder` left to right: take `.Values.test`, make it lowercase, then replace spaces with dashes. `replace` is written with only two arguments, because the pipe supplies the third, the string to search in. That's why functions like `replace` take their main input last: it makes them fit at the end of a pipe.

A whole pipe is called a **pipeline**, and it's what you'll see most in real charts. You've already seen one in [Benefits and Limitations](../helm-intro/benefits.md#-learning-curve): `{{- include "app-chart.labels" . | nindent 4 }}`.

### When the order matters

`piped` and `pipedOtherOrder` gave the same result because lowercasing and replacing spaces don't affect each other. That isn't always true. Replace the capital `I` with `E`, once before lowercasing and once after:

```yaml
{{- /* When the order matters */}}
replaceThenLower: {{ replace "I" "E" .Values.test | lower }}
lowerThenReplace: {{ .Values.test | lower | replace "I" "E" }}
```

The output now ends with:

```text
replaceThenLower: e am a string
lowerThenReplace: i am a string
```

In `lowerThenReplace`, `lower` turned `I` into `i` first, so `replace` found no `I` to replace. A pipeline runs strictly left to right, and each step only sees what the previous one produced.

### When a value is missing or has the wrong type

Names are case-sensitive, and a misspelled value isn't always an error. Try these lines one at a time, and delete each one before the next:

| Line | Result |
|------|--------|
| `typo: {{ .Values.Test }}` | no error, just an empty `typo:` |
| `typo: {{ .Values.Test \| lower }}` | `invalid value; expected string` |
| `number: {{ 3 \| lower }}` | an error too: `lower` takes only a string |
| `number: {{ 3 \| toString \| lower }}` | `number: 3` |

The first is the one to watch for: a value that doesn't exist prints as nothing, so the typo only shows if you read the output. In the second, `lower` does complain, but about what it received, not about the name. So when an error says `invalid value`, check the spelling of the value first.

The last two are about types. A value like `3` in `values.yaml` is a number, not a string, and string functions reject it. `toString` converts it first.

### The whole file

Render the finished `sandbox.yaml` once more:

```text
---
# Source: intro-go-templating/templates/sandbox.yaml
release: my-release
namespace: default
chart: intro-go-templating
chartVersion: 0.1.0
lower: i am a string
replace: I-am-a-string
grouped: i-am-a-string
piped: i-am-a-string
pipedOtherOrder: i-am-a-string
replaceThenLower: e am a string
lowerThenReplace: i am a string
```

No gaps between the sections: the `{{-` comments from the previous page at work. The [next page](go-templates-3.md) continues with the sandbox.

---

[← Introduction to Go Templates: Part 1](go-templates-1.md) · [↑ Contents](../../README.md) · [Introduction to Go Templates: Part 3 →](go-templates-3.md)
