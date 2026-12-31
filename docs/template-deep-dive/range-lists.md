# Using range to Iterate over Lists

> `{{ range $i, $item := .Values.list }} … {{ end }}` repeats a block once per item in a list, with its index in `$i`. Inside the loop `.` moves to the item, so the rest of the chart is reached through `$`, and each generated object starts with `---`.

---

So far each template has rendered at most one object. The sandbox chart's Service is on or off, and there's only ever one. This page lets users define **any number** of Services as a list in `values.yaml`, and loops over that list with `range`.

### From one Service to a list

Replace the `service` block in `values.yaml` with a list called `services`. Each item describes one Service. Start with a single item matching what the chart had before:

```yaml
## NGINX Services, one per list item; an empty list creates none
## @param services[*].type Type of the Service in front of the NGINX Pods
## @param services[*].port Port the Service receives requests on
## @param services[*].nodePort Fixed node port when type is NodePort or LoadBalancer; leave it out to let Kubernetes pick one
services:
  - type: ClusterIP
    port: 80
```

`[*]` in the descriptions means "every item of the list". The `enabled` switch is gone: an empty list, `services: []`, now means no Service.

> **This is a breaking change.** Anyone who installed the chart with `--set service.type=NodePort`, or a values file with a `service:` block, would find their settings silently ignored after upgrading. Renaming or restructuring a value breaks the chart's contract with its users, so a real chart would bump its **major** version, `1.x.x` to `2.0.0` in [SemVer](https://semver.org/). The sandbox stays at 0.1.0, since it's never installed.

Two templates read the old value: the Deployment's `if` around the container ports, and the Service. Update them in that order. The finished files are in [`examples/template-deep-dive/range-lists/templating-deep-dive/`](../../examples/template-deep-dive/range-lists/templating-deep-dive/).

### Is there any Service?

The Deployment listed the container port only when `service.enabled` was true. The new question is "does the list have any items?", and `if` can answer it directly:

```yaml
          {{- if .Values.services }}
          ports:
            - containerPort: {{ .Values.containerPorts.http }}
          {{- end }}
```

An empty list counts as false, and so does a key that isn't set at all, as on [Part 3](../creating-charts/go-templates-3.md#more-conditions). This one test covers `services: []` and a `values.yaml` with no `services` key.

### Looping with `range`

Now the Service. `range` runs the block up to its `end` once for each item in a list. Written with two variables, it hands you each item's **index**, counting from 0, and the **item** itself:

```yaml
{{- range $idx, $svc := .Values.services }}
...
{{- end }}
```

It's the [variable syntax](variables.md) with two names instead of one. Inside the loop, `$svc` is the current item, so `$svc.type` and `$svc.port` read its fields. `$idx` is 0 for the first item, 1 for the second, and so on. Like the `if` it replaces, the `range` needs its `end`, and both tags start with `{{-`.

`range` can be written three ways, and you'll meet all of them in public charts:

| Form | Inside the loop | Typical use |
|------|-----------------|-------------|
| `range .Values.services` | `.` is the item: `.type`, `.port` | short loops that only need the item |
| `range $svc := .Values.services` | `$svc` is the item. `.` is the item too | naming the item for readability |
| `range $idx, $svc := .Values.services` | `$idx` is the index, `$svc` the item | when you need the position |

With one variable you get the item, not the index. The index needs the two-variable form. All three move `.`, which matters in a moment. When you see `{{- range .Values.ingress.hosts }}` followed by `{{ .host }}` in a chart, that's the first form: `.host` is a field of the current item, not of the top-level object.

`range` also handles a missing list by itself. If `.Values.services` isn't set, the loop runs zero times, with no error. To output something in that case, add an `{{- else }}` before the `end`: its block runs when the list is empty or missing.

Replace the `if .Values.service.enabled` around `service.yaml` with a `range`, and read the type, port and node port from `$svc`:

```yaml
{{- range $idx, $svc := .Values.services }}
apiVersion: v1
kind: Service
metadata:
  name: {{ include "templating-deep-dive.fullname" . }}-svc
  labels:
    {{- include "templating-deep-dive.labels" . | nindent 4 }}
spec:
  type: {{ $svc.type }}
  selector:
    {{- include "templating-deep-dive.selectorLabels" . | nindent 4 }}
  ports:
    - protocol: TCP
      port: {{ $svc.port }}
      targetPort: {{ .Values.containerPorts.http }}
      {{- if and (eq $svc.type "NodePort" "LoadBalancer") $svc.nodePort }}
      nodePort: {{ $svc.nodePort }}
      {{- end }}
{{- end }}
```

```bash
cd ~/charts/templating-deep-dive
helm template my-release .
```

```text
Error: templating-deep-dive/templates/service.yaml:…
  executing "templating-deep-dive/templates/service.yaml" at <include "templating-deep-dive.fullname" .>:
    error calling include:
templating-deep-dive/templates/_helpers.tpl:…
  executing "templating-deep-dive.fullname" at <.Release.Name>:
    nil pointer evaluating interface {}.Name
```

### Inside `range`, the dot moves

`range` does more than set `$idx` and `$svc`. For each pass through the loop, it also sets `.` to the current item. Inside this loop, `.` is `{type: ClusterIP, port: 80}`, not the top-level object. So `include "…fullname" .` passed that item to the template, and the item has no `.Release`.

You saw this coming on the [previous page](variable-scopes.md): `$` always holds the top-level object, wherever `.` has moved. Change the `.` in all three `include` lines to `$`:

```yaml
  name: {{ include "templating-deep-dive.fullname" $ }}-svc
  labels:
    {{- include "templating-deep-dive.labels" $ | nindent 4 }}
...
  selector:
    {{- include "templating-deep-dive.selectorLabels" $ | nindent 4 }}
```

Render again:

```text
Error: templating-deep-dive/templates/service.yaml:…
  executing "templating-deep-dive/templates/service.yaml" at <.Values.containerPorts.http>:
    nil pointer evaluating interface {}.containerPorts
```

One more. `.Values` also starts with the dot, and the item has no `Values` either. Make it `$.Values.containerPorts.http`. Now it renders. Inside a `range`, anything from the top-level object needs `$`: `$.Values`, `$.Release`, `$.Chart`, and the context you pass to `include`. [Understanding the Dot](dot-variable.md) goes deeper.

### Two Services, one file

Add a second item to the list, a NodePort Service with a fixed node port:

```yaml
services:
  - type: ClusterIP
    port: 80
  - type: NodePort
    port: 80
    nodePort: 30007
```

`nodePort` must be in the cluster's node port range, 30000–32767 by default. `port` is still the port inside the cluster, and the first item simply leaves `nodePort` out. Render the Services:

```bash
helm template my-release . --show-only templates/service.yaml
```

```text
---
# Source: templating-deep-dive/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: my-release-templating-deep-dive-svc
  ...
      targetPort: 80
apiVersion: v1
kind: Service
metadata:
  name: my-release-templating-deep-dive-svc
  ...
      nodePort: 30007
```

Two problems. The first: the second Service starts right after the first, with nothing between them. To YAML, that's **one** document with every key twice. `helm template` prints the text as it is. At install time, the best case is that the later keys win and only the NodePort Service is created. A stricter parser may reject the duplicate fields, and the install fails instead. Neither is what you meant.

A file can hold several YAML documents if each one starts with `---`. Put it as the first line inside the loop:

```yaml
{{- range $idx, $svc := .Values.services }}
---
apiVersion: v1
kind: Service
```

The `---` is plain YAML, not template syntax, so it needs no braces. Each pass through the loop now starts a new document. Helm treats each one as a separate manifest and gives each its own `# Source:` line. That's how one template file can produce many objects.

### Unique names from the index

The second problem: both Services are called `my-release-templating-deep-dive-svc`. Kubernetes won't create two Services with the same name in one namespace. Make the names differ with the index. Add `$idx` to the end:

```yaml
  name: {{ include "templating-deep-dive.fullname" $ }}-svc-{{ $idx }}
```

```bash
helm template my-release . --show-only templates/service.yaml | grep -E '^  name:|type:'
```

```text
  name: my-release-templating-deep-dive-svc-0
  type: ClusterIP
  name: my-release-templating-deep-dive-svc-1
  type: NodePort
```

Two documents, two names, two types, one template.

> **Index-based names follow the list's order.** Swap the two items, and `-svc-0` becomes the NodePort Service. Delete the first, and the NodePort Service moves from `-svc-1` to `-svc-0`. On `helm upgrade`, Kubernetes sees changed objects under the old names, or a deleted one and a new one. A Service can even be deleted and recreated, which gives it a new cluster IP. A stable name would be better: give each item a `name` field and use `$svc.name`. Or make `services` a map keyed by name, which is what the [next page](range-dictionaries.md) loops over. As with the suffix on [If and If-Else](if-else.md#bringing-the-service-over), the index is also added after `fullname`'s 63-character cut.

### Overriding a list replaces it

Overriding one field of one item doesn't work the way you might expect. Helm replaces a list whole instead of merging it with the default. With `--set 'services[0].port=8080'` (quoted, because some shells treat `[0]` as a filename pattern), the new list has a single item with only a `port`: the NodePort Service is gone, and the first Service's `type` is empty. To change one field, a user has to repeat the whole list. The next page shows how [maps avoid this](range-dictionaries.md#maps-are-easier-to-override).

### Counting the items

`if .Values.services` tells you whether there are any items. Sometimes you need the number itself: say, to do something only when there's **more than one** Service. `len` returns the length of a list. To try it, temporarily replace the Deployment's `{{- if .Values.services }}` with:

```yaml
          {{- if gt (len .Values.services) 1 }}
```

With two Services in the list, the chart renders as before. Now render it without the `services` key. Setting it to `null` removes it for this one command:

```bash
helm template my-release . --set services=null
```

```text
Error: template: templating-deep-dive/templates/deployment.yaml:…: executing "templating-deep-dive/templates/deployment.yaml" at <len .Values.services>: error calling len: len of nil pointer
```

This error is a single line, unlike the two above. When a function like `len` itself returns the error, Helm 4 can't split it into steps and prints Go's message as it is, starting with `template:`.

A missing key is `nil`, and `len` can't measure nothing. The fix is to fall back on an empty list before measuring:

```yaml
          {{- if gt (.Values.services | default list | len) 1 }}
```

Read the pipeline left to right: take `.Values.services`; if it's empty or missing, use `list` instead, called with no arguments, which gives an empty list; then take the length. Run the same command again: a missing key now counts as 0, and only the Deployment is rendered, without `ports`.

This chart only needs to know whether there's any Service, so put the plain `{{- if .Values.services }}` back.

### The whole file

```yaml
{{- range $idx, $svc := .Values.services }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ include "templating-deep-dive.fullname" $ }}-svc-{{ $idx }}
  labels:
    {{- include "templating-deep-dive.labels" $ | nindent 4 }}
spec:
  type: {{ $svc.type }}
  selector:
    {{- include "templating-deep-dive.selectorLabels" $ | nindent 4 }}
  ports:
    - protocol: TCP
      port: {{ $svc.port }}
      targetPort: {{ $.Values.containerPorts.http }}
      {{- if and (eq $svc.type "NodePort" "LoadBalancer") $svc.nodePort }}
      nodePort: {{ $svc.nodePort }}
      {{- end }}
{{- end }}
```

```text
---
# Source: templating-deep-dive/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: my-release-templating-deep-dive-svc-0
  labels:
    app: templating-deep-dive
    release: "my-release"
    chart: templating-deep-dive-0.1.0
spec:
  type: ClusterIP
  selector:
    app: templating-deep-dive
    release: "my-release"
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
---
# Source: templating-deep-dive/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: my-release-templating-deep-dive-svc-1
  labels:
    app: templating-deep-dive
    release: "my-release"
    chart: templating-deep-dive-0.1.0
spec:
  type: NodePort
  selector:
    app: templating-deep-dive
    release: "my-release"
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
      nodePort: 30007
```

What to take from this page:

- **`range $i, $item := list`** repeats a block per item. `$i` counts from 0, `$item` is the item. A missing list loops zero times.
- **The dot moves inside `range`.** Use `$` for anything from the top level, including the context you pass to `include`.
- **`---` separates objects.** A loop that outputs objects starts each one with it.
- **`if` tests for an empty list. `len` needs `default list`** when the key might be missing.
- **Overriding a list replaces it whole.** Changing one field means repeating every item.
- **Names need to be unique and stable.** An index makes them unique, but not stable.

The [next page](range-dictionaries.md) loops over a map instead of a list, where each item comes with a key you can use as a stable name.

---

[← Variable Scopes](variable-scopes.md) · [↑ Contents](../../README.md) · [Using range to Iterate over Dictionaries →](range-dictionaries.md)
