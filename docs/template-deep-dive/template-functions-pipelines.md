# Template Functions and Pipelines

> Helm has hundreds of template functions, and even comparisons like `eq` and `and` are functions, written name first. Lists and maps built with `list` and `dict` only become valid YAML when piped through `toYaml | nindent`.

---

Part 4 ended with a [working, published chart](../creating-charts/recap.md). Part 5 looks more closely at the template language itself, the part of a chart you'll spend the most time on. This first page covers functions:

- where to find the one you need
- how they're written
- how to print their results as valid YAML

### A new sandbox chart

As in the [Go template introduction](../creating-charts/go-templates-1.md), you'll experiment in a chart that's only ever rendered, never installed. Start from a copy of the old sandbox:

```bash
cd ~/charts
cp -r intro-go-templating templating-deep-dive
cd templating-deep-dive
rm templates/conditionals.yaml
```

Then replace `templates/sandbox.yaml` with an empty file. That leaves the `values.yaml` from before:

```yaml
test: I am a string
environment: production
```

Rename the chart in `Chart.yaml`:

```yaml
apiVersion: v2
name: templating-deep-dive
description: A sandbox chart for exploring Go template features. Render it with helm template; never install it.
version: 0.1.0
appVersion: "0.1.0"
```

Every example on this page goes into `sandbox.yaml`. Check each one with `helm template my-release .`, run from the chart folder. The finished files are in [`examples/template-deep-dive/template-functions-pipelines/templating-deep-dive/`](../../examples/template-deep-dive/template-functions-pipelines/templating-deep-dive/).

### Finding the right function

Helm's [template function list](https://helm.sh/docs/chart_template_guide/function_list/) is long enough that its scrollbar barely moves. Most of the functions come from the [Sprig](https://masterminds.github.io/sprig/) library, and the list groups them by category:

| Category | A few of its functions | What for |
|----------|------------------------|----------|
| String | `contains`, `hasPrefix`, `hasSuffix`, `trim`, `trimPrefix`, `replace`, `randAlphaNum` | test, trim and change text |
| Lists | `list`, `first`, `last`, `append`, `has`, `uniq`, `without` | build and work with lists |
| Dictionaries | `dict`, `hasKey`, `get`, `set`, `merge`, `deepCopy` | build and work with maps |
| Logic and Flow Control | `and`, `or`, `not`, `eq`, `default`, `required`, `fail` | test values, supply defaults, stop the render |
| Type Conversion | `toString`, `int`, `toYaml`, `toJson` | change a value's type or format |
| Encoding | `b64enc`, `b64dec` | for example, the `data` of a Secret |

There are many more categories, from math and dates to cryptography and semantic versions. Don't try to memorize them. When a template needs to do something, check that category of the list first. A suitable function usually exists, so you rarely need to build the logic yourself. This page doesn't use every function in the table. Later pages introduce each one where it's needed.

`merge` is a good example. Say a chart has a set of default labels and lets users add their own. `merge` combines the two dictionaries into one, so the chart doesn't have to copy keys over one by one. Read its entry before you use it, though. It has two surprises:

- **The first dictionary wins, unless its value is empty.** `false`, `0` and `""` count as empty, so a user's `enabled: false` merged with a default of `true` comes out as `true`. When the values can be empty, use `mergeOverwrite` instead, with the defaults first. There, the **second** dictionary wins, and the user's `false` stays.
- **It changes the first dictionary in place**, and so does `mergeOverwrite`. `merge .Values.labels (dict "app" "nginx")` would add `app` to `.Values.labels` itself, for every template that reads it afterwards.

### Operators are functions too

Most programming languages compare and combine values with operators placed between them:

```javascript
// JavaScript
result = value1 && value2;
```

Go templates have no `&&`, `==` or `>`. Each of these tests is a function, so it follows the [function syntax](../creating-charts/go-templates-2.md#functions): name first, then the arguments.

```text
{{ and .Values.value1 .Values.value2 }}
```

| JavaScript | Go template | Arguments |
|------------|-------------|-----------|
| `a && b` | `and a b` | one or more, usually two |
| `a \|\| b` | `or a b` | one or more, usually two |
| `!a` | `not a` | exactly one |
| `a === b` | `eq a b` | two or more: `eq a b c` is true if `a` equals `b` or `c` |
| `a !== b` | `ne a b` | exactly two |
| `a < b`, `a <= b` | `lt a b`, `le a b` | exactly two |
| `a > b`, `a >= b` | `gt a b`, `ge a b` | exactly two |

The last column matters. Some functions take a fixed number of arguments: `not` takes one, `lt` takes two. Others take any number, like `and`, `or`, and `list`, which you'll use next. `and` and `or` don't return `true` or `false`, but one of their arguments, as `&&` and `||` do in JavaScript: `or "" "z"` gives `z`.

You've already seen `eq` inside an `if` on [Go Templates: Part 3](../creating-charts/go-templates-3.md); it's an ordinary function there too.

> **Comparisons check types.** `eq`, `lt`, `gt` and friends refuse to compare a decimal with a whole number. Numbers in `values.yaml` are read as decimals, so `eq .Values.replicaCount 3` fails with "incompatible types for comparison". Convert first, with `eq (int .Values.replicaCount) 3`. [Go Templates: Part 3](../creating-charts/go-templates-3.md#more-conditions) has the details.

### Printing a list

`list` returns a list made of its arguments. Like every function, it takes them separated by spaces, with no commas. Put this line in `sandbox.yaml`:

```yaml
numbers: {{ list 1 2 3 }}
```

```bash
helm template my-release .
```

```text
---
# Source: templating-deep-dive/templates/sandbox.yaml
numbers: [1 2 3]
```

That looks like a list, but it isn't one. The template printed the list the way Go prints it, as text. YAML lists in brackets separate their items with commas. YAML reads `[1 2 3]` as a list with a **single** item, the string `"1 2 3"`. No error, just the wrong data.

To get real YAML, pipe the list through `toYaml`:

```yaml
numbers: {{ list 1 2 3 | toYaml }}
```

```text
Error: YAML parse error on templating-deep-dive/templates/sandbox.yaml: … block sequence entries are not allowed in this context

Use --debug flag to render out invalid YAML
```

Add `--debug` to see what Helm tried to parse:

```text
numbers: - 1
- 2
- 3
```

`toYaml` did its job: it produced a YAML list, one `- ` item per line. But the template engine only replaces the `{{ }}` with that text. It doesn't know YAML. The first item ended up on the same line as `numbers:`, where a list can't start.

One fix is to start the expression on its own line:

```yaml
numbers:
{{ list 1 2 3 | toYaml }}
```

```text
numbers:
- 1
- 2
- 3
```

That's valid YAML, and three numbers, not one string. It only works because the list sits at the top level, though. Anything nested needs indentation, which the next section adds.

### `indent` and `nindent`

`indent N` adds N spaces to the start of every line of its input. `nindent N` does the same but first adds a newline, so the result always starts on a fresh line. Compare the two:

```yaml
numbers: {{ list 1 2 3 | toYaml | indent 2 }}
```

```text
numbers:   - 1
  - 2
  - 3
```

That's the same error as before: `indent` moved the items right, but the first one still sits on the `numbers:` line. Now use `nindent`:

```yaml
numbers: {{ list 1 2 3 | toYaml | nindent 2 }}
```

```text
numbers:
  - 1
  - 2
  - 3
```

Valid, and the expression stays on the same line as its key, so the template reads like the YAML it produces. That's why real charts use `nindent` far more than `indent`.

This pipeline has three steps, read left to right: build a list, turn it into YAML text, indent that text. The first step doesn't have to be a function. Usually it's a value from `values.yaml`, as in `{{ toYaml .Values.resources | nindent 12 }}`. That's a single call with the value as `toYaml`'s argument, then one pipe. It's the same pattern either way.

### Choosing the indent

`nindent` only knows the number you give it. It doesn't look at where the expression sits in the file. Put the list two levels deep:

```yaml
config:
  values:
    numbers: {{ list 1 2 3 | toYaml | nindent 2 }}
```

`helm template` fails again. With `--debug`:

```text
config:
  values:
    numbers:
  - 1
  - 2
  - 3
```

The items start at column 2, the same column as `values`. YAML expects another key of `config` there, not a list item, so the file doesn't parse. The number has to match the depth of the key:

| `nindent` | Items start | Valid? |
|-----------|-------------|--------|
| 2 | under `values`, a level too shallow | ✗ |
| 4 | under `numbers`, same column | ✓ for a list |
| 6 | two spaces deeper than `numbers` | ✓ for a list or a map |

A list may start in the same column as its key, so 4 works. A map can't: its keys must sit deeper than the parent key, and getting that wrong [isn't an error](#building-a-dictionary). Using the key's column plus 2 works for both, and it shows the nesting more clearly. Make it 6, and use six numbers to show that `list` takes any number of arguments:

```yaml
config:
  values:
    numbers: {{ list 1 2 3 4 5 6 | toYaml | nindent 6 }}
```

```text
config:
  values:
    numbers:
      - 1
      - 2
      - 3
      - 4
      - 5
      - 6
```

The column of the key, plus 2. In Helm's scaffold, this is where numbers like the 8 and 12 come from: they match how deep the field sits in a Deployment.

### The same thing on its own line

Open a chart made by [`helm create`](../creating-charts/helm-create.md) and you'll see `nindent` written differently. The expression gets a line of its own under the key, and it starts with `{{-`:

```yaml
config:
  values:
    numbers:
      {{- list 1 2 3 4 5 6 | toYaml | nindent 6 }}
```

The output is exactly the same as above. Step by step:

1. `{{-` trims everything before it back to `numbers:`: the newline and the six spaces of the template line.
2. `nindent 6` puts back one newline and six spaces of indentation before each item.

The two are a pair. `{{-` removes the line break you typed, and `nindent` adds back a break with the right indentation. Leave out the dash, and the typed newline and spaces stay, giving a blank line before the items.

This also means the spaces you type before `{{-` don't count. They're trimmed away, and only the number after `nindent` decides the indentation. Writing the expression at the column where its output will land just makes the template easier to read.

Both styles are common. Same-line is shorter. The own-line style keeps a long pipeline under its key, and it's what the scaffold and most public charts use, as in `{{- include "app-chart.labels" . | nindent 4 }}`. Pick one per chart.

### Building a dictionary

`dict` builds a map from its arguments, read in pairs: key, value, key, value, and so on. A value can be another `dict`, in parentheses so it's evaluated first:

```yaml
myDict: {{ dict "primitive" "myString" "complex" (dict "key1" "value1") }}
```

```text
myDict: map[complex:map[key1:value1] primitive:myString]
```

Same problem as the list, and again no error. Go's text form of a map happens to be a valid YAML string, so `myDict` is one long string, not a map. Piping through `toYaml` alone fails, for the same reason as before:

```yaml
myDict: {{ dict "primitive" "myString" "complex" (dict "key1" "value1") | toYaml }}
```

```text
Error: YAML parse error on templating-deep-dive/templates/sandbox.yaml: … mapping values are not allowed in this context
```

With `--debug`, the first key is glued to `myDict:`:

```text
myDict: complex:
  key1: value1
primitive: myString
```

Add `nindent 2`:

```yaml
myDict: {{ dict "primitive" "myString" "complex" (dict "key1" "value1") | toYaml | nindent 2 }}
```

```text
myDict:
  complex:
    key1: value1
  primitive: myString
```

`complex` comes out first because `toYaml` sorts keys alphabetically. The line works, but it's hard to read: you have to count arguments to see which value belongs to which key. Use `dict` for small maps built from other values. When the data is fixed, write it as plain YAML in the template or in `values.yaml`.

Take more care with a map's indent than with a list's. Here `nindent` uses the key's own column, 4, instead of 6:

```yaml
config:
  values:
    settings: {{ dict "color" "blue" | toYaml | nindent 4 }}
```

```text
config:
  values:
    settings:
    color: blue
```

There's no error, and `helm lint` passes too, because this is valid YAML. But `settings` is now empty, and `color` is a key next to it instead of inside it. Only reading the output shows the mistake.

### The whole file

Remove the failed attempts. Keep the top-level list, the nested list and the dictionary:

```yaml
numbers: {{ list 1 2 3 | toYaml | nindent 2 }}

config:
  values:
    numbers: {{ list 1 2 3 4 5 6 | toYaml | nindent 6 }}

myDict: {{ dict "primitive" "myString" "complex" (dict "key1" "value1") | toYaml | nindent 2 }}
```

```text
---
# Source: templating-deep-dive/templates/sandbox.yaml
numbers:
  - 1
  - 2
  - 3

config:
  values:
    numbers:
      - 1
      - 2
      - 3
      - 4
      - 5
      - 6

myDict:
  complex:
    key1: value1
  primitive: myString
```

What to take from this page:

- **Look functions up.** Search the [function list](https://helm.sh/docs/chart_template_guide/function_list/) by category before writing logic yourself.
- **Name first, then arguments.** That includes comparisons and logic: `eq a b`, `and a b`, `gt a b`.
- **Lists and maps aren't YAML until `toYaml`.** Without it you get Go's text form, which can parse without an error and still hold the wrong data.
- **`toYaml | nindent N`.** N is the key's column plus 2. On its own line, start the expression with `{{-`. A map that's too shallow gives no error, so read the output.

The [next page](named-templates.md) uses these pipelines inside named templates, reusable blocks like the scaffold's `labels` helper.

---

[← Recap: Building, Packaging, and Publishing Helm Charts](../creating-charts/recap.md) · [↑ Contents](../../README.md) · [Named Templates →](named-templates.md)
