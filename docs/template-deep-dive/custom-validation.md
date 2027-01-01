# Implementing Custom Validation Logic

> A named template that checks its context and calls `fail` is a reusable validator. It can return the value for inline use, or print nothing and check a whole object, and validators can include each other.

---

The [previous page](validation-functions.md) wrote checks with `required` and `fail` in `validation.yaml`. Those checks are tied to one value each. This page combines them with [named templates](named-templates.md) to build validators you write once and call wherever a value needs checking: first for a port number, then for a whole Service entry.

### A port validator

Every port in the chart, the Services' ports and the container port, must be between 1 and 65535. Write that rule once, as a named template in `_helpers.tpl`. It expects the port itself as its context:

```yaml
{{- define "templating-deep-dive.validators.portRange" -}}
{{- $port := int . }}
{{- if or (lt $port 1) (gt $port 65535) }}
{{- fail (printf "Ports must be between 1 and 65535, got %v" .) }}
{{- end }}
{{- end }}
```

Here `.` is whatever the caller passed. The message includes it with `%v`, which prints numbers and strings alike, so the user sees the bad value. (Only a number of a million or more from a values file looks odd, like `1.234567e+06`.) A port might arrive as a number from `values.yaml`, as an integer from `--set`, or as a string. `int` turns all three into a whole number, so the comparisons work. It also drops decimals, so `80.5` in a values file passes as 80 but is still printed as `80.5`. To rule that out, require an `integer` in [`values.schema.json`](validation-functions.md#the-whole-file). That's the [type trap](validation-functions.md#fail-rules-beyond-is-it-set) again. `or` takes the two out-of-range tests, and `fail` stops the render if either is true.

Call it inline, where the Service's port is printed in `service.yaml`, passing the port as the context:

```yaml
      port: {{ include "templating-deep-dive.validators.portRange" $svc.port }}
```

Render:

```bash
cd ~/charts/templating-deep-dive
helm template my-release . --show-only templates/service.yaml | grep 'port:'
```

```text
      port: 
      port: 
```

No error, and no ports. `include` inserts whatever the template **prints**, and the validator prints nothing when the port is valid. Check that the rule itself works, with a port that's too high:

```bash
helm template my-release . --set services.internal.port=99999
```

```text
Error: execution error at (templating-deep-dive/templates/service.yaml:…): Ports must be between 1 and 65535, got 99999
```

The location is `service.yaml`, where the `include` was called, not `_helpers.tpl`. That's the line to look at.

To work inline, the validator must also hand the value back. Add one line at the end of its body, after the check, that prints the dot:

```yaml
{{- define "templating-deep-dive.validators.portRange" -}}
{{- $port := int . }}
{{- if or (lt $port 1) (gt $port 65535) }}
{{- fail (printf "Ports must be between 1 and 65535, got %v" .) }}
{{- end }}
{{- . }}
{{- end }}
```

The leading `{{-` removes the line break before it, so the port is the only thing the template prints. Render again:

```text
      port: 80
      port: 80
```

Now the validator works like a function: it checks the value and returns it unchanged, or it stops the render.

> **Document the context.** A validator only works if it's called with the right `.`. Note what it expects in a template comment above the `define`, as `helm create`'s helpers do: `{{/* Fails unless the port, passed as the context (integer or string), is between 1 and 65535. Returns the port. */}}`. Comments outside a `define` in `_helpers.tpl` never print, since the file isn't rendered.

### Validating a whole object

Checking inline is neat for one value. When a rule involves several fields of one object, a validator that takes the **whole object** is clearer. Put `service.yaml`'s port back to plain `{{ $svc.port }}`, and write a validator for one entry of `services`:

```yaml
{{- define "templating-deep-dive.validators.service" -}}
{{- $port := int .port }}
{{- if or (lt $port 1) (gt $port 65535) }}
{{- fail (printf "Ports must be between 1 and 65535, got %v" .port) }}
{{- end }}
{{- end }}
```

This one returns nothing. It only checks. Include it once at the top of the loop, passing the entry. Inside the `range`, that's `$svc`, or `.`, which the [loop has moved](dot-variable.md#printing-the-dot-inside-range) to the same entry:

```yaml
{{- range $key, $svc := .Values.services }}
{{- include "templating-deep-dive.validators.service" $svc }}
---
apiVersion: v1
```

The `include` line starts with `{{-` and prints nothing, so it leaves no trace in the output. With valid values, the Services render as before. With `--set services.internal.port=99999`, the same error stops the render.

### Allowed Service types

A whole-object validator can check every field. Add a second rule: this chart supports `ClusterIP`, `NodePort` and `LoadBalancer` Services, the types its template can render. The fourth type, `ExternalName`, needs an `externalName` field that `service.yaml` never writes. Keep the allowed values in a [list](template-functions-pipelines.md#printing-a-list), and test membership with `has`:

```yaml
{{- define "templating-deep-dive.validators.service" -}}
{{- /* Port validation */}}
{{- $port := int .port }}
{{- if or (lt $port 1) (gt $port 65535) }}
{{- fail (printf "Ports must be between 1 and 65535, got %v" .port) }}
{{- end }}
{{- /* Service type validation */}}
{{- $allowedSvcTypes := list "ClusterIP" "NodePort" "LoadBalancer" }}
{{- if not (has .type $allowedSvcTypes) }}
{{- fail (printf "Invalid service type %q. Supported values: %s" (.type | default "") (join ", " $allowedSvcTypes)) }}
{{- end }}
{{- end }}
```

Three functions build the second check:

- **`has ITEM LIST`** is true if the list contains the item. The item comes first, the list second. When you're unsure of an argument order, check the [function list](https://helm.sh/docs/chart_template_guide/function_list/).
- **`printf`** builds the message from the actual value. `%q` prints it in quotes, so an empty type shows up as `""` rather than as nothing. The `default ""` covers a type that isn't set at all, which `%q` would otherwise print as `%!q(<nil>)`.
- **`join ", " LIST`** turns the list into one string, `ClusterIP, NodePort, LoadBalancer`. Without it, `%s` would print Go's list form, `[ClusterIP NodePort LoadBalancer]`.

The whole `printf` is in parentheses, so `fail` receives the finished message. Try a type the chart doesn't support:

```bash
helm template my-release . --set services.internal.type=ExternalName
```

```text
Error: execution error at (templating-deep-dive/templates/service.yaml:…): Invalid service type "ExternalName". Supported values: ClusterIP, NodePort, LoadBalancer
```

The message says what's wrong, shows the bad value, and lists the good ones. The user doesn't need to open the template to fix it.

The validator also catches the [misspelled key](range-dictionaries.md#maps-are-easier-to-override) from the dictionaries page. `--set services.externl.nodePort=30008` used to add a broken Service without a word. Now the new entry has no port, and the render stops with `Ports must be between 1 and 65535, got <nil>`.

### Validators that include validators

The port rule now exists twice: in `portRange`, and copied into `validators.service`. The container port in `deployment.yaml` needs it too. Make `portRange` the single source, and have the Service validator include it instead of repeating it:

```yaml
{{- define "templating-deep-dive.validators.service" -}}
{{- /* Port validation */}}
{{- $_ := include "templating-deep-dive.validators.portRange" .port }}
{{- /* Service type validation */}}
{{- $allowedSvcTypes := list "ClusterIP" "NodePort" "LoadBalancer" }}
{{- if not (has .type $allowedSvcTypes) }}
{{- fail (printf "Invalid service type %q. Supported values: %s" (.type | default "") (join ", " $allowedSvcTypes)) }}
{{- end }}
{{- end }}
```

`portRange` returns the port, and the Service validator must print nothing. So the result goes into `$_`, the [throwaway variable](validation-functions.md#checks-in-one-place) from the previous page. The check still runs, and a bad port still stops the render, but nothing is printed. Named templates can include each other freely, as `labels` already includes `selectorLabels`.

Since `portRange` returns its value, the Deployment can use it inline:

```yaml
            - containerPort: {{ include "templating-deep-dive.validators.portRange" .Values.containerPorts.http }}
```

Check both callers. `--set services.internal.port=99999` and `--set containerPorts.http=0` each fail with the port message, from `service.yaml` and `deployment.yaml` respectively. Valid values render as before.

> **Say which object.** The Service validator gets only the entry, not its key, so its messages can't tell which Service is wrong. When there are several, pass both, with the [`dict` pattern](dot-variable.md#why-include-needed-) from Understanding the Dot: `include "…validators.service" (dict "name" $key "svc" $svc)`. The validator then reads `.svc.type`, and builds its messages with `printf`, as in `printf "services.%s: invalid service type %q" .name .svc.type`. Template tags inside a string literal aren't run, so `printf` is how a value gets into a message.

### The whole file

The validators in `_helpers.tpl`, below the name and label helpers:

```yaml
{{/*
Fails unless the port, passed as the context (integer or string), is between 1 and 65535.
Returns the port, so it can be used inline.
*/}}
{{- define "templating-deep-dive.validators.portRange" -}}
{{- $port := int . }}
{{- if or (lt $port 1) (gt $port 65535) }}
{{- fail (printf "Ports must be between 1 and 65535, got %v" .) }}
{{- end }}
{{- . }}
{{- end }}

{{/*
Fails unless the Service entry, passed as the context, has a valid port and a supported type.
Prints nothing.
*/}}
{{- define "templating-deep-dive.validators.service" -}}
{{- /* Port validation */}}
{{- $_ := include "templating-deep-dive.validators.portRange" .port }}
{{- /* Service type validation */}}
{{- $allowedSvcTypes := list "ClusterIP" "NodePort" "LoadBalancer" }}
{{- if not (has .type $allowedSvcTypes) }}
{{- fail (printf "Invalid service type %q. Supported values: %s" (.type | default "") (join ", " $allowedSvcTypes)) }}
{{- end }}
{{- end }}
```

Called from `service.yaml`, once per entry, and from `deployment.yaml`, inline:

```yaml
{{- range $key, $svc := .Values.services }}
{{- include "templating-deep-dive.validators.service" $svc }}
---
```

```yaml
            - containerPort: {{ include "templating-deep-dive.validators.portRange" .Values.containerPorts.http }}
```

The finished files are in [`examples/template-deep-dive/custom-validation/templating-deep-dive/`](../../examples/template-deep-dive/custom-validation/templating-deep-dive/).

Two kinds of validator, and when to use each:

| Kind | Returns | Called as | Good for |
|------|---------|-----------|----------|
| value validator | the value | inline: `port: {{ include "…" .port }}` | one value with a rule, used in several places |
| object validator | nothing | its own line, or `$_ := include …` | rules across several fields of one object |

Don't go overboard. Every rule is something users can't work around, so validate what's always wrong, like a port outside 1–65535, or a type the templates can't render. Leave real choices to the user. For checks on types and ranges alone, [`values.schema.json`](validation-functions.md#the-whole-file) may be simpler still.

### The end of Part 5

The sandbox chart started empty. Now it has named templates for its names and labels, a Service for every entry in a map, a security context that can be switched off, and validators that stop bad values with a clear message. These are the same building blocks you'll find in most public charts, so open one and read its `templates/` folder: you should recognize nearly all of it.

For what to learn next, the [Recap](../creating-charts/recap.md#what-comes-next) of Part 4 lists the topics this tutorial only touches on, such as dependencies, chart tests and hooks, with links to the Helm docs.

---

[← Validation Functions](validation-functions.md) · [↑ Contents](../../README.md) · [Project Setup →](../key-value-store/project-setup.md)
