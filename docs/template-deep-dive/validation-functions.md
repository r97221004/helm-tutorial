# Validation Functions

> `required "message" value` stops the render when a value is missing, and `fail "message"` stops it unconditionally, usually inside an `if` that tests a rule. Both turn a bad value into a clear error at `helm install` time, instead of a broken or unsafe object in the cluster.

---

Until now, `values.yaml` has supplied a default for everything the templates read. Users override those defaults, though, and nothing stops them from leaving out a value the templates need. This page adds checks to the sandbox chart: first that values are present, then that they make sense. A chart that validates its values fails early, with a message that says what to fix.

### The problem: a silent gap

The [previous page](with-blocks.md) added a Pod security context, switched on with `podSecurityContext.enabled`. Say a user switches it on but leaves out `runAsUser`. Simulate that by deleting the key with `null`:

```bash
cd ~/charts/templating-deep-dive
helm template my-release . --set podSecurityContext.runAsUser=null --show-only templates/deployment.yaml
```

```text
    spec:
      securityContext:
        runAsUser: 
        fsGroup: 2000
```

No error. A missing value renders as nothing, and `runAsUser:` with nothing after it is valid YAML: it means null. Kubernetes drops a null field, so the Pod runs as whatever user the image defaults to. For the official `nginx` image, that's root. The user asked for a security context and silently got a weaker one.

### `required`: the value must be there

`required` takes an error message and a value. It returns the value unchanged when it's set, and stops the render with the message when it isn't. You met it briefly on [Adding Values to values.yaml](../creating-charts/values-yaml.md). Put it where the value is used, in `deployment.yaml`:

```yaml
      {{- with .Values.podSecurityContext }}
      {{- if .enabled }}
      securityContext:
        runAsUser: {{ required "podSecurityContext.runAsUser is required when podSecurityContext.enabled is true" .runAsUser }}
        fsGroup: {{ required "podSecurityContext.fsGroup is required when podSecurityContext.enabled is true" .fsGroup }}
      {{- end }}
      {{- end }}
```

Render with the same `--set`:

```text
Error: execution error at (templating-deep-dive/templates/deployment.yaml:…): podSecurityContext.runAsUser is required when podSecurityContext.enabled is true
```

The render stops, and the message names the value and the condition. Name the value by its path in `values.yaml`, so the user knows exactly what to set. Without the `--set`, the output is the same as before, because `required` passes a set value straight through.

That also makes it safe to add the `int64` that [large IDs need](with-blocks.md#how-real-charts-use-with): in `{{ required "…" .runAsUser | int64 }}`, a missing value stops the render before `int64` can turn it into `0`. This chart's IDs are small, so it leaves `int64` out.

The checks only run where the template reaches them. With `enabled: false`, or no `podSecurityContext` at all, the `with` and `if` skip the block. Nothing is required then, which is what you want.

> **What counts as missing.** Helm's `required` fails on exactly two things: a value that isn't set (nil), and an empty string. `0`, `false` and an empty list or map all pass. That differs from `if` and `default`, which treat all of those as [empty](../creating-charts/go-templates-3.md#more-conditions). So `required` can't stop `runAsUser: 0`. That takes `fail`, below.

### Checks in one place

Writing `required` inline keeps each check next to its value. The other style collects every check at the top of a file, or in a file of its own, so they're easy to find. Move the two checks out of the fields, and put them at the top of `deployment.yaml`, inside the same conditions:

```yaml
{{- with .Values.podSecurityContext }}
{{- if .enabled }}
{{ required "podSecurityContext.runAsUser is required when podSecurityContext.enabled is true" .runAsUser }}
{{ required "podSecurityContext.fsGroup is required when podSecurityContext.enabled is true" .fsGroup }}
{{- end }}
{{- end }}
apiVersion: apps/v1
```

Render with valid values this time, and it fails anyway:

```text
Error: YAML parse error on templating-deep-dive/templates/deployment.yaml: … mapping values are not allowed in this context
```

`--debug` shows why:

```text
1000
2000
apiVersion: apps/v1
```

`required` returns the value, and `{{ }}` prints whatever it's given. Inline, that was the point. Here it puts stray lines above `apiVersion`, and YAML can't read `1000 2000 apiVersion` as one value followed by a key. Had the check sat somewhere that still parsed, the numbers would have slipped into the manifest without any error. Assign the result to a variable you never use, and the assignment prints nothing. By convention it's called `$_`:

```yaml
{{- with .Values.podSecurityContext }}
{{- if .enabled }}
{{- $_ := required "podSecurityContext.runAsUser is required when podSecurityContext.enabled is true" .runAsUser }}
{{- $_ := required "podSecurityContext.fsGroup is required when podSecurityContext.enabled is true" .fsGroup }}
{{- end }}
{{- end }}
```

Go templates allow `:=` to create `$_` again on the next line, so each check can stand on its own. Every line now starts with `{{-` and prints nothing, so the manifest is clean again.

### Not in `_helpers.tpl`

A file of checks sounds like a job for `_helpers.tpl`. Move the block there, outside any `define`, and render with `runAsUser` missing:

```bash
helm template my-release . --set podSecurityContext.runAsUser=null --show-only templates/deployment.yaml
```

No error. The empty `runAsUser:` is back. Helm parses files whose names start with `_`, but it never **executes** them. Only templates inside them run, and only when something includes them. Code outside a `define` in `_helpers.tpl` never runs.

Put the block in an ordinary template instead, `templates/validation.yaml`. That file runs like any other. Since every line starts with `{{-` and prints nothing, it renders empty, and Helm leaves empty files out of the output. Now the missing value is caught again, and with valid values, there's no `validation.yaml` in the output at all.

The [next page](custom-validation.md) shows the other way to keep checks in `_helpers.tpl`: put them in a `define`, and `include` it from a template.

### `fail`: rules beyond "is it set?"

`required` only checks that a value exists. Real rules go further. Running containers as root is a security risk, so this chart should refuse `runAsUser: 0`, a value `required` lets through.

`fail` takes one argument, a message, and stops the render with it every time it runs. Try it on its own, as the last line of `validation.yaml`:

```yaml
{{- fail "I will always fail" }}
```

```text
Error: execution error at (templating-deep-dive/templates/validation.yaml:…): I will always fail
```

On its own, `fail` is useless. Its job is to be the body of an `if` whose condition is the rule being broken. Remove that line, and add the root check inside the security context block, after the `required` checks:

```yaml
{{- if le .runAsUser 0 }}
{{- fail "Containers must not run as root. Set podSecurityContext.runAsUser to a UID greater than 0." }}
{{- end }}
```

```text
Error: template: templating-deep-dive/templates/validation.yaml:…: executing "templating-deep-dive/templates/validation.yaml" at <le .runAsUser 0>: error calling le: incompatible types for comparison: float64 and int
```

This error looks different from the ones `required` and `fail` give. Helm 4 shows errors in three layouts:

| Error | Layout | Example |
|-------|--------|---------|
| from `required` or `fail` | one line, `execution error at (…): message` | the checks on this page |
| reading a field of something missing | a multi-line trace, outermost step first | the nil pointer on [Named Templates](named-templates.md#what-the-dot-passes) |
| returned by a function, like `le` or `len` | Go's own message on one line, starting with `template:` | this one |

In every layout, the file and line say where, and the end of the message says why.

The [type trap](template-functions-pipelines.md#operators-are-functions-too) from the start of this part: `values.yaml` numbers are decimals (`float64`), and `0` in the template is a whole number (`int`). `--set` hides the problem, because it passes whole numbers: with `--set podSecurityContext.runAsUser=0`, this version seems to work. So test a check with values from a file too, not only with `--set`.

The fix is to convert first with `int`. Written as a pipe, that's `.runAsUser | int | le 0`, but read the order carefully. The pipe passes its value **last**, so `le 0` gives `le 0 value`, which means "0 ≤ value". That's the opposite test. Use parentheses for comparisons instead:

```yaml
{{- if le (int .runAsUser) 0 }}
{{- fail "Containers must not run as root. Set podSecurityContext.runAsUser to a UID greater than 0." }}
{{- end }}
```

Now try it with `--set podSecurityContext.runAsUser=0`:

```text
Error: execution error at (templating-deep-dive/templates/validation.yaml:…): Containers must not run as root. Set podSecurityContext.runAsUser to a UID greater than 0.
```

With the default of 1000, it renders cleanly. The order of the checks matters. `int` turns a missing value into 0, so if the root check ran first, a missing `runAsUser` would get the root message. With `required` first, each problem gets its own message.

`int` also turns text that isn't a number into 0, so `runAsUser: abc` is stopped, but with the root message. Checking types is a job for a schema, covered [below](#the-whole-file).

### Writing the message

The message is the only thing a user sees, so make it say three things: **which value**, **what's wrong**, and **what to do**. The messages above do that in one line. `fail` takes any string, so you can shape it to fit who reads it.

For people, a Go string in double quotes understands `\n`, so a longer message can break across lines:

```yaml
{{- fail "invalid value for podSecurityContext.runAsUser:\n\nContainers must not run as root. Set a UID greater than 0.\n" }}
```

For tools, build the message as JSON with [`dict`](template-functions-pipelines.md#building-a-dictionary) and `toJson`. The parentheses matter: `fail` must receive the finished string, not the `dict`:

```yaml
{{- fail (dict "value" "podSecurityContext.runAsUser" "error" "Containers must not run as root." | toJson) }}
```

```text
Error: execution error at (templating-deep-dive/templates/validation.yaml:…): {"error":"Containers must not run as root.","value":"podSecurityContext.runAsUser"}
```

Helm still adds its own prefix, so a script has to strip everything before the `{`. Most charts stick to a clear one-line message. That's what this chart keeps.

### The whole file

The finished `templates/validation.yaml`:

```yaml
{{- with .Values.podSecurityContext }}
{{- if .enabled }}
{{- $_ := required "podSecurityContext.runAsUser is required when podSecurityContext.enabled is true" .runAsUser }}
{{- $_ := required "podSecurityContext.fsGroup is required when podSecurityContext.enabled is true" .fsGroup }}
{{- if le (int .runAsUser) 0 }}
{{- fail "Containers must not run as root. Set podSecurityContext.runAsUser to a UID greater than 0." }}
{{- end }}
{{- end }}
{{- end }}
```

`deployment.yaml` keeps the plain `{{ .runAsUser }}` and `{{ .fsGroup }}` from the previous page. All the checks live in one file. The finished files are in [`examples/template-deep-dive/validation-functions/templating-deep-dive/`](../../examples/template-deep-dive/validation-functions/templating-deep-dive/).

> **Schema or template?** [`values.schema.json`](../creating-charts/chart-structure.md) can check much of this without template code. A JSON Schema can mark keys as required, require `runAsUser` to be an integer, and set `"minimum": 1`. Helm checks the schema before rendering, on `lint` as well as `template`, `install` and `upgrade`. A good split: let the schema guard types, required keys and ranges, and use `required` and `fail` for rules the schema can't express easily, like "these two keys are required only when `enabled` is true".

> **`helm lint` doesn't stop on these.** `helm template`, `install` and `upgrade` all fail on a broken check, before anything reaches the cluster. `helm lint` renders in a special mode where `required` and `fail` don't fail, because it can't know the values a real install will use. Check your validation with `helm template` and the values you want to test.

What to take from this page:

- **`required "msg" value`** fails when the value is unset or `""`, and otherwise returns it. Use it inline, or with `$_ :=` when it shouldn't print.
- **`fail "msg"`** always fails. Put it inside an `if` that describes the broken rule.
- **Checks go in an ordinary template**, like `validation.yaml`, not loose in `_helpers.tpl`.
- **Messages name the value, the problem and the fix.**

---

[← Using with Blocks](with-blocks.md) · [↑ Contents](../../README.md) · [Implementing Custom Validation Logic →](custom-validation.md)
