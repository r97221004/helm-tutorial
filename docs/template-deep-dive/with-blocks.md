# Using with Blocks

> `{{ with .Values.something }} … {{ end }}` sets `.` to that value for the block, so long paths shrink to `.field`. Like `if`, it skips the block when the value is empty or missing, so it doubles as a guard against nil errors.

---

The [previous page](dot-variable.md) listed the blocks that move the dot. `range` moves it to each item in turn. `with` moves it once, to a value you choose. That's useful whenever a template reads several fields from the same nested object. This page uses it to add a security context to the sandbox chart's Pods.

### A security context, the long way

Add a block of values next to `image` in `values.yaml`, with a switch and two settings:

```yaml
## NGINX Pod security context
## @param podSecurityContext.enabled Whether to set a security context on the Pods
## @param podSecurityContext.runAsUser User ID the Pod's containers run as
## @param podSecurityContext.fsGroup Group ID that owns the Pod's mounted volumes
podSecurityContext:
  enabled: true
  runAsUser: 1000
  fsGroup: 2000
```

`fsGroup` only exists in the **Pod's** security context, not a container's, so the settings go in `spec.template.spec`, next to `containers`. In `deployment.yaml`, add an `if` on the switch there:

```yaml
    spec:
      {{- if .Values.podSecurityContext.enabled }}
      securityContext:
        runAsUser: {{ .Values.podSecurityContext.runAsUser }}
        fsGroup: {{ .Values.podSecurityContext.fsGroup }}
      {{- end }}
      containers:
```

```bash
cd ~/charts/templating-deep-dive
helm template my-release . --show-only templates/deployment.yaml
```

```text
    spec:
      securityContext:
        runAsUser: 1000
        fsGroup: 2000
      containers:
```

With `--set podSecurityContext.enabled=false`, the whole `securityContext` disappears. It works, but `.Values.podSecurityContext` appears three times in five lines, and the path only gets longer as values nest deeper. The finished files are in [`examples/template-deep-dive/with-blocks/templating-deep-dive/`](../../examples/template-deep-dive/with-blocks/templating-deep-dive/).

> **The sandbox only renders.** The official `nginx` image expects to start as root, so it wouldn't run as user 1000. A real chart would use an image built for it, like `nginxinc/nginx-unprivileged`. Here the values only demonstrate `with`.

### `with` moves the dot

`with` takes a value and makes it the dot until its `end`. Like `if`, it needs its own `end`. Replace the whole `if` block with a `with` that only prints the dot, to see what it holds:

```yaml
    spec:
      {{- with .Values.podSecurityContext }}
      # dot: {{ . }}
      {{- end }}
      containers:
```

```text
    spec:
      # dot: map[enabled:true fsGroup:2000 runAsUser:1000]
      containers:
```

Inside the block, `.` **is** the `podSecurityContext` map. Its fields are now one step away. Replace the comment with the real content, reading each field from the dot:

```yaml
    spec:
      {{- with .Values.podSecurityContext }}
      {{- if .enabled }}
      securityContext:
        runAsUser: {{ .runAsUser }}
        fsGroup: {{ .fsGroup }}
      {{- end }}
      containers:
```

```text
Error: parse error at (templating-deep-dive/templates/deployment.yaml:…): unexpected EOF
```

"Unexpected EOF" means the file ended while a block was still open. There are two blocks here, `with` and `if`, but only one `end`, which closes the `if`. The `with` is never closed. Add the second `end`:

```yaml
    spec:
      {{- with .Values.podSecurityContext }}
      {{- if .enabled }}
      securityContext:
        runAsUser: {{ .runAsUser }}
        fsGroup: {{ .fsGroup }}
      {{- end }}
      {{- end }}
      containers:
```

The output is the same as the long version. Each `end` closes the most recent block that's still open, so the first one here closes the `if` and the second closes the `with`. Whenever you see "unexpected EOF", count the openings and the `end`s.

### `with` skips empty values

`with` does more than move the dot. Like `if`, it runs its block only when the value isn't empty. That matters when the value might not be there at all. Remove `podSecurityContext` entirely:

```bash
helm template my-release . --set podSecurityContext=null --show-only templates/deployment.yaml
```

The `with` version renders fine, with no `securityContext`. A missing value is empty, so the block never runs. The long version from the start of the page would fail instead:

```text
Error: templating-deep-dive/templates/deployment.yaml:…
  executing "templating-deep-dive/templates/deployment.yaml" at <.Values.podSecurityContext.enabled>:
    nil pointer evaluating interface {}.enabled
```

That's the [nil pointer catch](../creating-charts/go-templates-3.md#more-conditions) from Part 3: you can't read `.enabled` from something that doesn't exist. `with` sidesteps it. Inside the block, the value is guaranteed to exist and not be empty. And because it's a map, a missing key like `.enabled` just reads as empty, with no error. One `with` covers all the cases:

| Merged values | Result |
|---------------|--------|
| `enabled: true` with both IDs | `securityContext` rendered |
| `enabled: false` | skipped by the `if` |
| no `enabled` key | skipped: a missing key is empty |
| `podSecurityContext: {}` or not set at all | skipped by the `with` |

The table describes the **merged** values, not what one file says. A user's values file with `podSecurityContext: {}` doesn't empty the map. As on [Using range to Iterate over Dictionaries](range-dictionaries.md#maps-are-easier-to-override), maps merge key by key, so the chart's `enabled: true` survives. To switch it off from outside, set `podSecurityContext.enabled=false`, or delete the whole key with `podSecurityContext: null`.

So you don't need `default dict` or `hasKey` here. `hasKey . "enabled"` earns its place when "not set" and `false` must mean different things. Say the security context should be **on** unless the user explicitly sets `enabled: false`:

```yaml
      {{- if or (not (hasKey . "enabled")) .enabled }}
```

`hasKey` takes the map first, then the key. That's the [`default` trap](variables.md#the-shorter-way-default) from the variables page again: `.enabled | default true` can't tell `false` from missing, but `hasKey` can.

`with` also takes an `else`, which runs when the value is empty. Inside the `else`, `.` is not moved:

```yaml
{{- with .Values.podSecurityContext }}
...
{{- else }}
# no security context
{{- end }}
```

### `$` still reaches the top

Inside `with`, as inside `range`, `.` no longer has `.Values` or `.Release`. Anything from the top level goes through [`$`](dot-variable.md#-never-moves). To check, add a comment inside the `with`:

```yaml
      {{- with .Values.podSecurityContext }}
      # release: {{ $.Release.Name }}
```

```text
      # release: my-release
```

Keep `with` blocks short. The further a line is from its `with`, the harder it is to tell what `.` means there, the same advice as for [conditionals](if-else.md#dont-overdo-it). Remove the comment.

### `with` is a scope

Like `if` and `range`, `with` is a block, so the [variable scope rules](variable-scopes.md#the-rules) apply. A variable created inside it ends at its `end`:

```yaml
      {{- with .Values.podSecurityContext }}
      {{- $myVar := $.Release.Name }}
      {{- end }}
      # myVar: {{ $myVar }}
```

```text
Error: parse error at (templating-deep-dive/templates/deployment.yaml:…): undefined variable "$myVar"
```

Create it one line above the `with`, and it's visible both inside the block and after it. Variables flow from an outer block into an inner one, never back out. Remove the experiment.

### How real charts use `with`

`helm create`'s scaffold uses `with` in its most compact form. It has no `enabled` switch. It passes the whole map through with [`toYaml`](template-functions-pipelines.md#printing-a-list):

```yaml
      {{- with .Values.podSecurityContext }}
      securityContext:
        {{- toYaml . | nindent 8 }}
      {{- end }}
```

If the map is empty, the default `podSecurityContext: {}`, nothing renders. Otherwise every field the user sets goes straight into the manifest. The template doesn't need to know `runAsUser` or `fsGroup` at all, so any field Kubernetes supports works. This chart has an `enabled` key, which isn't a Kubernetes field. Passed through as is, it would end up in the manifest. Bitnami's charts handle that by removing it first with `omit`. In this chart, that would be:

```yaml
      {{- with .Values.podSecurityContext }}
      {{- if .enabled }}
      securityContext:
        {{- toYaml (omit . "enabled") | nindent 8 }}
      {{- end }}
      {{- end }}
```

The `if` has to stay. `omit` only drops the key from the output and doesn't check it, so without the `if`, `enabled: false` would still render a `securityContext`.

> **Large IDs need `int64`.** Helm reads numbers in values files as floating point, so a large ID like `runAsUser: 1000660000`, common on OpenShift, renders as `1.00066e+09` when you print the field on its own. `toYaml` writes it in full, and so does `{{ .runAsUser | int64 }}`. But `int64` also turns a missing value into `0`, which is root, so use it only where the value is sure to be set. [Validation Functions](validation-functions.md) shows how to insist on that.

### The whole block

The finished Pod spec in `deployment.yaml`:

```yaml
    spec:
      {{- with .Values.podSecurityContext }}
      {{- if .enabled }}
      securityContext:
        runAsUser: {{ .runAsUser }}
        fsGroup: {{ .fsGroup }}
      {{- end }}
      {{- end }}
      containers:
        - name: {{ .Chart.Name }}
          image: "{{ .Values.image.name }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          {{- if .Values.services }}
          ports:
            - containerPort: {{ .Values.containerPorts.http }}
          {{- end }}
```

After the second `end`, the dot is back to the top-level object, so `.Chart.Name` and `.Values.image` work as before.

What `with` gives you:

- **Shorter paths.** Inside the block, `.` is the value, so `.Values.podSecurityContext.fsGroup` becomes `.fsGroup`.
- **A built-in guard.** The block is skipped when the value is empty or missing, so no nil pointer errors.
- **A scope.** Like every block, it needs an `end`, its variables stay inside it, and `$` still reaches the top.

The [next page](validation-functions.md) turns from shaping output to checking input: functions that stop a render when the values are wrong.

---

[← Understanding the Dot](dot-variable.md) · [↑ Contents](../../README.md) · [Validation Functions →](validation-functions.md)
