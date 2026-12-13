# If and If-Else Statements

> One value can switch parts of several templates at once: a whole Service, and the matching ports in the Deployment. `if` and `else` also fit inside a single line, as long as you trim the spaces around each tag.

---

You already know `if`, `else if`, `else` and `end` from [Go Templates: Part 3](../creating-charts/go-templates-3.md), and [Conditionals](../creating-charts/conditionals.md) used them to switch the NGINX Service on and off. This page revisits them in the sandbox chart, now that it has [named templates](named-templates.md). It adds two things: one value controlling parts of two files, and a whole `if`/`else` on one line.

### Bringing the Service over

Add the NGINX chart's `service` block to the sandbox's `values.yaml`, after `containerPorts`:

```yaml
## NGINX Service
## @param service.enabled Whether to create the Service at all
## @param service.type Type of the Service in front of the NGINX Pods
## @param service.port Port the Service receives requests on
## @param service.nodePort Fixed node port when service.type is NodePort or LoadBalancer; empty lets Kubernetes pick one
service:
  enabled: true
  type: ClusterIP
  port: 80
  nodePort: ""
```

Then copy the Service template:

```bash
cd ~/charts/templating-deep-dive
cp ../nginx/templates/service.yaml templates/
```

It still repeats the name and labels the Deployment no longer does. Switch it to the helpers from the previous page. Use `labels` for the Service's own labels, `selectorLabels` for its selector, and `fullname` plus `-svc` for its name. All three fields are at column 2, so both `include` lines use `nindent 4`:

```yaml
{{- if .Values.service.enabled }}
apiVersion: v1
kind: Service
metadata:
  name: {{ include "templating-deep-dive.fullname" . }}-svc
  labels:
    {{- include "templating-deep-dive.labels" . | nindent 4 }}
spec:
  type: {{ .Values.service.type }}
  selector:
    {{- include "templating-deep-dive.selectorLabels" . | nindent 4 }}
  ports:
    - protocol: TCP
      port: {{ .Values.service.port }}
      targetPort: {{ .Values.containerPorts.http }}
      {{- if and (eq .Values.service.type "NodePort" "LoadBalancer") .Values.service.nodePort }}
      nodePort: {{ .Values.service.nodePort }}
      {{- end }}
{{- end }}
```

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
  labels:
    app: templating-deep-dive
    release: my-release
    chart: templating-deep-dive-0.1.0
spec:
  type: ClusterIP
  selector:
    app: templating-deep-dive
    release: my-release
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
```

The Service's selector and the Deployment's `matchLabels` now come from the same template. The drift from the [start of the previous page](named-templates.md#the-problem-the-same-lines-everywhere) can't happen any more. The finished files are in [`examples/template-deep-dive/if-else/templating-deep-dive/`](../../examples/template-deep-dive/if-else/templating-deep-dive/).

> **Suffixes go past the limit.** `fullname` cuts the name to 63 characters, and `-svc` is added afterwards, so a very long release name could still give a 67-character Service name. `helm create` avoids this by giving the Service the plain `fullname`. Kubernetes allows two objects of different kinds to share a name. If you do keep a suffix, cut it into the template, for example with a second helper that truncates to 59.

### One value, two templates

The Service template is already one big `if`: when `service.enabled` is false, the file renders empty, and Helm leaves it out. The same value can switch parts of other templates too. In `deployment.yaml`, wrap the container's `ports` in an `if` on the same value:

```yaml
      containers:
        - name: {{ .Chart.Name }}
          image: "{{ .Values.image.name }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          {{- if .Values.service.enabled }}
          ports:
            - containerPort: {{ .Values.containerPorts.http }}
          {{- end }}
```

The `if` and `end` are indented to the column of `ports:`, and both start with `{{-`, as in [Conditionals](../creating-charts/conditionals.md#conditions-inside-an-object). Neither one leaves a blank line. Render with the default, `true`:

```bash
helm template my-release . --show-only templates/deployment.yaml
```

```text
      containers:
        - name: templating-deep-dive
          image: "nginx:0.1.0"
          ports:
            - containerPort: 80
```

Now switch it off. Use `--set` rather than editing `values.yaml`, and list which files render:

```bash
helm template my-release . --set service.enabled=false | grep '^# Source:'
```

```text
# Source: templating-deep-dive/templates/deployment.yaml
# Source: templating-deep-dive/templates/sandbox.yaml
```

There's no `service.yaml` line, so the Service is gone. In the Deployment, the container has lost its `ports`:

```bash
helm template my-release . --set service.enabled=false --show-only templates/deployment.yaml
```

```text
      containers:
        - name: templating-deep-dive
          image: "nginx:0.1.0"
```

One value, two templates, and they always agree. That's the point of keying related conditions on the same value rather than giving each template its own.

> **`containerPort` is mostly documentation.** NGINX listens on port 80 whether or not the Pod spec lists it. Kubernetes uses `containerPort` for display, and for probes or Services that refer to the port by name. Removing it here doesn't block traffic. It only keeps the spec in step with whether anything is meant to reach the port.

### `if` and `else` on one line

An `if` block doesn't need lines of its own. It can produce a single value in the middle of a line. To try it, add a temporary value to `values.yaml`:

```yaml
environment: production
```

In `deployment.yaml`, replace the `replicas` line: five replicas in production, two anywhere else.

```yaml
  replicas: {{ if eq .Values.environment "production" }} 5 {{ else }} 2 {{ end }}
```

Trailing spaces are invisible in a terminal, so pipe the line through `cat -e`, which marks each line's end with `$`:

```bash
helm template my-release . --show-only templates/deployment.yaml | grep replicas | cat -e
```

```text
  replicas:  5 $
```

It renders, and YAML still reads the number 5. But the spaces around the `5` and `2` in the template made it through: two before the number, one trailing after it. Trim them inside the tags. Trim after `if`, on both sides of `else`, and before `end`:

```yaml
  replicas: {{ if eq .Values.environment "production" -}} 5 {{- else -}} 2 {{- end }}
```

```bash
helm template my-release . --show-only templates/deployment.yaml | grep replicas | cat -e
```

```text
  replicas: 5$
```

Leave the first tag as `{{ if`, **not** `{{- if`. A leading dash would also eat the space after `replicas:`, giving `replicas:5`. YAML doesn't read that as a key and its value, so the file fails to parse. Check the other branch:

```bash
helm template my-release . --set environment=staging --show-only templates/deployment.yaml | grep replicas
```

```text
  replicas: 2
```

For a simple two-way choice like this, Sprig's `ternary` is shorter. It takes the value if true, the value if false, then the condition:

```yaml
  replicas: {{ ternary 5 2 (eq .Values.environment "production") }}
```

Once a choice has more branches, a one-liner gets hard to read. [Variables](variables.md) give a cleaner way: compute the value in a block above, then print it. Now undo the experiment. Put `replicas: {{ .Values.replicaCount }}` back, and remove `environment` from `values.yaml`.

### More branches

`else if` works the same way, on one line or across several, and the whole chain still closes with a single `end`. A condition doesn't have to be a comparison, either. A value on its own counts as true unless it's empty, which is why `{{ if .Values.service.nodePort }}` skips the default `""`. Go Templates: Part 3 covers both: [`else if`](../creating-charts/go-templates-3.md#else-if), and the [full list of empty values](../creating-charts/go-templates-3.md#more-conditions).

### Don't overdo it

Each `if` multiplies the outputs a template can produce. To know what one file renders, a reader has to work through every condition and every value that feeds it. A few rules keep charts readable:

- **Switch features, not fields.** `service.enabled` turning a whole Service on and off is easy to follow. A dozen small `if`s scattered through one manifest are not.
- **Key related conditions on one value.** As with the Service and its ports, one switch keeps the pieces in agreement.
- **Prefer a value over a condition.** If users need a different number of replicas per environment, let them set `replicaCount` in each environment's values file, as in [Setting Values via Files](../helm-fundamentals/values-files.md). Don't hard-code the environments into the template.
- **Render every branch.** Run `helm template` with `--set` for each case, as above. A branch nobody renders is a branch nobody tested.

The [next page](variables.md) introduces variables, starting with that cleaner way to write the `replicas` choice.

---

[← Named Templates](named-templates.md) · [↑ Contents](../../README.md) · [Variables →](variables.md)
