# Named Templates

> A named template is a snippet defined once with `define`, usually in `_helpers.tpl`, and inserted anywhere with `include`. Use one for anything templates repeat, like a name or a set of labels, so it can't drift out of sync.

---

The [previous page](template-functions-pipelines.md) printed lists and maps with `toYaml | nindent`. This one applies the same pipeline to a bigger problem, one the NGINX chart from Part 4 already has: repetition.

### The problem: the same lines everywhere

Here's the NGINX chart's `deployment.yaml` as [Conditionals](../creating-charts/conditionals.md) left it:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}-{{ .Chart.Name }}
  labels:
    app: {{ .Chart.Name }}
    release: {{ .Release.Name | quote }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app: {{ .Chart.Name }}
      release: {{ .Release.Name | quote }}
  template:
    metadata:
      labels:
        app: {{ .Chart.Name }}
        release: {{ .Release.Name | quote }}
    spec:
      containers:
        - name: {{ .Chart.Name }}
          image: "{{ .Values.image.name }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          ports:
            - containerPort: {{ .Values.containerPorts.http }}
```

The two labels appear three times. `service.yaml` repeats them twice more, in its own labels and in its `selector`, and repeats the name with `-svc` added. That's five copies of the labels and two of the name in a two-object chart. Real charts have many more objects.

Copies drift. Say you rename a label in the Deployment's `matchLabels` and Pod template, but forget the Service's `selector`. Every Pod still starts and runs, but none of them matches the Service, so none gets traffic. Nothing fails at install time.

The fix is to write each repeated piece **once**, in a named template, and insert it wherever it's needed.

### Setting up

You'll work in the sandbox chart from the previous page, `~/charts/templating-deep-dive`. Remove the previous page's experiments and copy in the NGINX Deployment:

```bash
cd ~/charts/templating-deep-dive
rm templates/sandbox.yaml
cp ../nginx/templates/deployment.yaml templates/
```

The Deployment reads values the sandbox doesn't have yet. Fill the empty `values.yaml` with the matching blocks from the NGINX chart:

```yaml
## @param replicaCount Number of NGINX replicas to deploy
replicaCount: 1

## NGINX image
## @param image.name NGINX image to use
## @param image.tag NGINX image tag to use; empty means the chart's appVersion
image:
  name: nginx
  tag: ""

## NGINX container ports
## @param containerPorts.http Port NGINX listens on inside the container
containerPorts:
  http: 80
```

The `service` block isn't needed: the Deployment doesn't read it. Finally, create an empty `templates/_helpers.tpl`. That's where the named templates go.

Render the chart:

```bash
helm template my-release .
```

The output is the Deployment with `templating-deep-dive` as the chart name, and an image of `nginx:0.1.0`: the empty tag falls back to the sandbox's `appVersion`. That's fine for a chart that's only rendered. The finished files are in [`examples/template-deep-dive/named-templates/templating-deep-dive/`](../../examples/template-deep-dive/named-templates/templating-deep-dive/).

> **Why `_helpers.tpl`?** Helm never renders a file whose name starts with `_` as a manifest, as [Chart Structure](../creating-charts/chart-structure.md#files-starting-with-_) showed. It still reads the file, so the templates defined in it are available to every other template. The name `_helpers.tpl` is a convention; `helm create` uses it, and so do most charts. The `.tpl` extension has no special meaning to Helm. It just tells readers the file isn't a manifest. The leading `_` is what keeps it out of the output.

### Defining a template

A named template starts with `define`, which takes one argument, the template's name as a string. It ends with `end`, like an `if` block:

```yaml
{{- define "templating-deep-dive.fullname" -}}
...
{{- end }}
```

Everything between the two is the template's body. A `define` block prints nothing where it's written; its body only appears where another template includes it.

**The name.** Template names are global. A chart and all its subcharts share one set of names, and when two templates have the same name, one silently replaces the other. So prefix every name with the chart's name, then a dot, then what the template is for. The dots don't mean anything to Helm; the name is just a string. They work like a namespace for the reader: `templating-deep-dive.fullname` is the `fullname` template of the `templating-deep-dive` chart.

**The dashes.** `{{- define … -}}` and `{{- end }}` trim the line breaks around the body. Without them, the newlines after the `define` line and before `end` would become part of the body, and every place that includes it would get extra blank lines.

### A template for the name

Put the first template in `_helpers.tpl`, for the name both objects use:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" }}
{{- end }}
```

You could write `{{ .Release.Name }}-{{ .Chart.Name }}` in the body, as the Deployment does. `printf` builds the same string as a single value instead. `%s` is a placeholder, filled in order by the arguments after the format string. Because the result is one value, it can go through a pipeline:

1. **`trunc 63`** cuts it to 63 characters. Many names and label values in Kubernetes, including Service names, can't be longer than that, and a long release name could push it over.
2. **`trimSuffix "-"`** removes a trailing dash, in case the cut lands right after one. Names can't end with a dash. `trimSuffix` only checks the end; `trim "-"` would check both ends.

Now insert it. In `deployment.yaml`, replace the `name:` line with:

```yaml
  name: {{ include "templating-deep-dive.fullname" . }}
```

`include` takes two arguments: the name of the template, and the data to run it with. The `.` passes the [current context](../creating-charts/go-templates-2.md#the-dot-is-the-current-context), here the top-level object with `.Values`, `.Release` and `.Chart`. Inside the template body, `.` is whatever you passed. Render:

```text
metadata:
  name: my-release-templating-deep-dive
```

> **`include`, not `template`.** Older charts and many examples online write `{{ template "templating-deep-dive.fullname" . }}`. `template` is a built-in Go action, and it inserts the body just the same. But it's an action, not a function, so its output can't go through a pipe: `{{ template "…" . | nindent 4 }}` doesn't work. Helm added `include` so named templates can be piped, and the Helm docs recommend it. Use `include` everywhere, and read `template` as the older form.

### What the dot passes

That second argument matters. Pass something else and see what happens. Change the line to pass only `.Values`:

```yaml
  name: {{ include "templating-deep-dive.fullname" .Values }}
```

```text
Error: templating-deep-dive/templates/deployment.yaml:…
  executing "templating-deep-dive/templates/deployment.yaml" at <include "templating-deep-dive.fullname" .Values>:
    error calling include:
templating-deep-dive/templates/_helpers.tpl:…
  executing "templating-deep-dive.fullname" at <.Release.Name>:
    nil pointer evaluating interface {}.Name
```

Helm 4 lays an error like this out as a trace, outermost first. Each step shows a file and line, what was running there, and what went wrong. Here the first step is the `include` in `deployment.yaml`. The second is inside the `fullname` template, where reading `.Release.Name` failed. Read the last line for the cause and the steps above it for how the render got there. Line and column numbers are left out here as `…`.

Inside the template, `.` is now `.Values`, so `.Release.Name` means `.Values.Release.Name`. There's no `Release` in the values, so there's nothing to read `Name` from. A template can only see what it's given. Change the argument back to `.`.

A misspelled template name stops the render too, unlike a misspelled value, which [prints nothing](../creating-charts/values-yaml.md#when-a-key-is-misspelled). With `include "templating-deep-dive.fulname" .`, the last line is:

```text
template: no template "templating-deep-dive.fulname" associated with template "gotpl"
```

`gotpl` is only Helm's internal name for the whole set of templates. Compare the name in quotes with the one in `define`.

You'll pass something other than `.` on purpose later, when the dot changes inside `range` and `with` blocks. [Understanding the Dot](dot-variable.md) covers that. For now, always pass `.`.

### A template for the labels

Add a second template to `_helpers.tpl`, below the first:

```yaml
{{- define "templating-deep-dive.selectorLabels" -}}
app: {{ .Chart.Name }}
release: {{ .Release.Name | quote }}
{{- end }}
```

Note two differences from the [`list` and `dict` results](template-functions-pipelines.md#printing-a-list) on the previous page:

- **No `toYaml`.** The body is already YAML text, so it goes in as written.
- **Indentation is still up to you.** The body starts at column 0. `include` returns it that way, and you indent it to fit with `nindent`.

In `deployment.yaml`, replace the two lines under `metadata.labels` with an `include`. The labels sit at column 4, so use `nindent 4`, in the own-line style from the [previous page](template-functions-pipelines.md#the-same-thing-on-its-own-line):

```yaml
metadata:
  name: {{ include "templating-deep-dive.fullname" . }}
  labels:
    {{- include "templating-deep-dive.selectorLabels" . | nindent 4 }}
```

```text
metadata:
  name: my-release-templating-deep-dive
  labels:
    app: templating-deep-dive
    release: "my-release"
```

### Reusing it, and the indent trap

The point of a named template is to use it more than once. Paste the same line under `matchLabels` and under the Pod template's `labels`, unchanged:

```yaml
  selector:
    matchLabels:
    {{- include "templating-deep-dive.selectorLabels" . | nindent 4 }}
  template:
    metadata:
      labels:
    {{- include "templating-deep-dive.selectorLabels" . | nindent 4 }}
```

Render, and there's **no error**:

```text
  selector:
    matchLabels:
    app: templating-deep-dive
    release: "my-release"
  template:
    metadata:
      labels:
    app: templating-deep-dive
    release: "my-release"
```

This is still valid YAML, but the structure is wrong. The labels at column 4 aren't under `matchLabels` any more. YAML reads them as two more keys of `selector`, next to an empty `matchLabels`. The same happens under `template`. `helm template` only checks that the YAML parses, so this would reach the cluster, which rejects a Deployment whose selector is empty.

Use the rule from the [previous page](template-functions-pipelines.md#choosing-the-indent), the key's column plus 2. `matchLabels` is at column 4, so its labels need 6. The Pod template's `labels` is at column 6, so its labels need 8:

```yaml
  selector:
    matchLabels:
      {{- include "templating-deep-dive.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "templating-deep-dive.selectorLabels" . | nindent 8 }}
```

```text
  selector:
    matchLabels:
      app: templating-deep-dive
      release: "my-release"
  template:
    metadata:
      labels:
        app: templating-deep-dive
        release: "my-release"
```

One template, three places, each indented for where it lands. Writing each `{{-` line at the column its output lands on makes a wrong number easier to spot.

### One change, every copy

Now add a label to the template, the chart's name and version:

```yaml
{{- define "templating-deep-dive.selectorLabels" -}}
app: {{ .Chart.Name }}
release: {{ .Release.Name | quote }}
chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}
```

Render once more. All three places now end with `chart: templating-deep-dive-0.1.0`, without touching `deployment.yaml`. That's what named templates are for: the change happens in one place, and every copy follows.

But this particular label is in the wrong template. A Deployment's selector is [immutable](../creating-charts/built-in-objects.md#unique-labels-and-selectors). The next time you bump the chart to 0.1.1, `matchLabels` would change, and `helm upgrade` would fail with a "field is immutable" error. Selector labels must stay the same for the life of a release. Labels that change, like a version, belong only in the object's own labels.

So split them. Take `chart` out of `selectorLabels` again, and add a third template, `labels`, which includes the selector labels and adds the rest:

```yaml
{{- define "templating-deep-dive.labels" -}}
{{ include "templating-deep-dive.selectorLabels" . }}
chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}
```

A template can include another, so the selector labels are still written only once. In `deployment.yaml`, use `labels` only for the Deployment's own labels, under the top `metadata`:

```yaml
  labels:
    {{- include "templating-deep-dive.labels" . | nindent 4 }}
```

`matchLabels` and the Pod template both keep `selectorLabels`. Those two belong together: the Pods must carry every label the selector looks for, or Kubernetes rejects the Deployment. Including the same template in both places guarantees it. The Deployment's own labels take no part in that matching, so they're free to carry the version.

One case this simple version doesn't handle: a chart version may contain a `+`, like `0.1.0+build.5`, and a label's value may not. `helm create` replaces it, with `| replace "+" "_"`. Do the same if your versions use one.

> **`helm create` uses `labels` in the Pod template too.** It makes the same split, with `<chart>.labels` and `<chart>.selectorLabels`, but puts the longer set on the Pods. That's allowed, since Pods can carry more labels than the selector asks for, and it makes the chart version visible on each Pod. The cost: any change to the Pod template, labels included, rolls out new Pods, so every chart version bump replaces all of them, even when nothing else changed.

### The whole chart

The finished `_helpers.tpl`:

```yaml
{{- define "templating-deep-dive.fullname" -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "templating-deep-dive.selectorLabels" -}}
app: {{ .Chart.Name }}
release: {{ .Release.Name | quote }}
{{- end }}

{{- define "templating-deep-dive.labels" -}}
{{ include "templating-deep-dive.selectorLabels" . }}
chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}
```

And `deployment.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "templating-deep-dive.fullname" . }}
  labels:
    {{- include "templating-deep-dive.labels" . | nindent 4 }}
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      {{- include "templating-deep-dive.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "templating-deep-dive.selectorLabels" . | nindent 8 }}
    spec:
      containers:
        - name: {{ .Chart.Name }}
          image: "{{ .Values.image.name }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          ports:
            - containerPort: {{ .Values.containerPorts.http }}
```

```bash
helm template my-release .
```

```text
---
# Source: templating-deep-dive/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: my-release-templating-deep-dive
  labels:
    app: templating-deep-dive
    release: "my-release"
    chart: templating-deep-dive-0.1.0
spec:
  replicas: 1
  selector:
    matchLabels:
      app: templating-deep-dive
      release: "my-release"
  template:
    metadata:
      labels:
        app: templating-deep-dive
        release: "my-release"
    spec:
      containers:
        - name: templating-deep-dive
          image: "nginx:0.1.0"
          ports:
            - containerPort: 80
```

A Service would use the same templates: `{{ include "templating-deep-dive.fullname" . }}-svc` for its name, and `selectorLabels` for its `selector`. Then the drift from the start of this page can't happen. The Deployment and the Service read their selector labels from the same place.

What named templates give you:

- **Reuse.** Write a name or a label set once, and include it in every object.
- **Consistency.** Selectors and labels can't disagree, because they come from one template.
- **One place to change.** Edit the template, and every object follows on the next render.

Later pages use named templates for [validation](validation-functions.md) too: checks written once and run from every template that needs them. The [next page](if-else.md) returns to `if` and `else`.

---

[← Template Functions and Pipelines](template-functions-pipelines.md) · [↑ Contents](../../README.md) · [If and If-Else Statements →](if-else.md)
