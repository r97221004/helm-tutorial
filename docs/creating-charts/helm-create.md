# Creating New Charts with the Helm CLI

> `helm create` scaffolds a complete, working chart in one command. After building the NGINX chart by hand, you'll recognize most of what it generates, and the rest shows what to learn next.

---

Part 4 built the NGINX chart file by file, on purpose: every line was something you'd just learned. Day to day, nobody starts that way. `helm create` writes a full chart for you, and you edit it into the chart you need. The [architecture page](../helm-intro/architecture.md#the-chart-files) showed its layout early on; now you can read what's inside.

### Scaffold a chart

In `~/charts`, next to the NGINX chart:

```bash
cd ~/charts
helm create backend-app
```

```text
Creating backend-app
```

The argument is the folder to create, and its last part becomes the chart's `name`. Here's what's in it:

```text
backend-app/
├── Chart.yaml
├── values.yaml
├── .helmignore
├── charts/
└── templates/
    ├── NOTES.txt
    ├── _helpers.tpl
    ├── deployment.yaml
    ├── service.yaml
    ├── serviceaccount.yaml
    ├── hpa.yaml
    ├── ingress.yaml
    ├── httproute.yaml
    └── tests/
        └── test-connection.yaml
```

Every file is one you met on [Helm Chart Structure and Files](chart-structure.md). `Chart.yaml` is commented field by field, and its `version: 0.1.0` and `appVersion: "1.16.0"` are placeholders to replace.

### What you'll recognize

The generated chart deploys NGINX, like yours. Open `values.yaml` and `templates/deployment.yaml` side by side with your chart and much of it lines up:

| Your NGINX chart | `helm create` | Notes |
|------------------|---------------|-------|
| `replicaCount: 1` | `replicaCount: 1` | identical |
| `image.name`, `image.tag: ""` | `image.repository`, `image.tag: ""` | same idea: the tag [defaults to `appVersion`](built-in-objects.md#the-image-tag-from-appversion), with the same `default .Chart.AppVersion` |
| `service.type`, `service.port` | `service.type`, `service.port` | identical |
| `service.enabled` wraps `service.yaml` | `ingress.enabled`, `httpRoute.enabled`, `autoscaling.enabled`, `serviceAccount.create` | the [`.enabled` pattern](conditionals.md), one switch per optional object |
| `{{ .Release.Name }}-{{ .Chart.Name }}` | `{{ include "backend-app.fullname" . }}` | a release-based name, built by a helper (below) |
| `containerPorts.http`, used as `containerPort` and `targetPort` | `containerPort: {{ .Values.service.port }}`, and `targetPort: http` | different: see below |
| `app` and `release` labels | `app.kubernetes.io/name` and `app.kubernetes.io/instance` | the [standard labels](built-in-objects.md#unique-labels-and-selectors) for the same job |
| no tests | `tests/test-connection.yaml` | a Pod with `helm.sh/hook: test`, as on [Chart Structure](chart-structure.md#tests) |

The generated chart grew from the same ideas as yours, with more options.

The ports are the one place it chooses differently, in two ways:

- **A named port.** The container's port is called `http`, and the Service sends traffic to `targetPort: http`, the name, not a number. Change the container's port and the Service follows by itself. That's a good habit your chart could adopt too.
- **One value for two ports.** `containerPort` reads `service.port`, so the Service port and the port the app listens on are always the same number. That's the coupling [Adding Values to values.yaml](values-yaml.md#containerportshttp) avoided with a separate `containerPorts.http`. It's fine for NGINX on port 80, but an app listening on 8080 behind a Service on port 80 needs the template changed, step 2 below.

### What's new

A few things in the templates go beyond Part 4. You'll see them in almost every chart:

- **`include` and `define`: named templates.** `_helpers.tpl` defines snippets like `backend-app.fullname` and `backend-app.labels` once, and every template inserts them with `{{ include "backend-app.labels" . }}`, so all objects get identical labels. That's the `_` file rule from [Chart Structure](chart-structure.md#files-starting-with-_) in use.
- **`with`.** `{{- with .Values.podAnnotations }}` renders its block only if the value isn't empty, like `if`, and inside the block `.` *is* that value. It's the change of context [Go Templates: Part 2](go-templates-2.md#the-dot-is-the-current-context) promised.
- **`toYaml` and `nindent`.** `{{- toYaml . | nindent 8 }}` copies a whole block from the values into the manifest, re-indented to fit. That's how `resources`, probes and security settings pass straight through without a template line for every field.

The `fullname` helper also answers the [63-character note](built-in-objects.md#unique-names) from earlier:

```yaml
{{- define "backend-app.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}
```

Read it with what you know: if the user set `fullnameOverride`, use that. Otherwise, if the release name already contains the chart name, use the release name alone, avoiding `nginx-nginx`; if not, join them, `<release>-<chart>`. Every branch is cut to 63 characters. Try it:

```bash
helm template demo ./backend-app | grep -m1 '  name:'
helm template backend-app-prod ./backend-app | grep -m1 '  name:'
```

```text
  name: demo-backend-app
  name: backend-app-prod
```

### Render, install and test it

The generated chart works as it is. Lint it:

```bash
helm lint ./backend-app
```

```text
==> Linting ./backend-app
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
```

Then see which templates render something:

```bash
helm template demo ./backend-app | grep '^# Source:'
```

```text
# Source: backend-app/templates/serviceaccount.yaml
# Source: backend-app/templates/service.yaml
# Source: backend-app/templates/deployment.yaml
# Source: backend-app/templates/tests/test-connection.yaml
```

`hpa.yaml`, `ingress.yaml` and `httproute.yaml` render nothing, because their `.enabled` values default to `false`. The test Pod is rendered like any template, as [Chart Structure](chart-structure.md#tests) explained, but only created when you run `helm test`.

Install it and wait for it to be ready:

```bash
helm install demo ./backend-app --wait
```

```text
NAME: demo
…
STATUS: deployed
…
NOTES:
1. Get the application URL by running these commands:
…
```

The part under `NOTES:` is the chart's `NOTES.txt`: instructions for reaching the app, built from the release's own names. Now run the chart's test:

```bash
helm test demo
```

```text
NAME: demo
…
TEST SUITE:     demo-backend-app-test-connection
…
Phase:          Succeeded
```

`helm test` created the test Pod, which ran `wget` against the Service. `Succeeded` means the Pod exited with code 0: NGINX answered through the Service.

Clean up the release:

```bash
helm uninstall demo
```

The test Pod is still there, because Helm doesn't track the Pods that hooks like tests create as part of the release. Delete it yourself:

```bash
kubectl delete pod demo-backend-app-test-connection
```

### From scaffold to your chart

`helm create` gives you a starting point, not a finished chart. To turn it into yours:

1. **Set the metadata.** In `Chart.yaml`, write a real `description`, `version` and `appVersion`.
2. **Point it at your image.** Set `image.repository` in `values.yaml`, then check three things:
   - **The tag.** It defaults to `appVersion`, so that must be a tag your image really has.
   - **The port.** If your app doesn't listen on the Service's port, give `containerPort` in `deployment.yaml` a value of its own, as your NGINX chart does.
   - **The probes.** `livenessProbe` and `readinessProbe` request `/`. If your app doesn't answer there with a success code, the Pod never becomes ready and Kubernetes keeps restarting it. Point both at a path that does.
3. **Delete what you don't need**, such as the Ingress or the HPA: the template, its values, and whatever else reads those values ([below](#deleting-an-optional-object)). Fewer files, less to maintain; [over-templating](../helm-intro/benefits.md#-over-templating) starts with keeping options nobody uses.
4. **Adapt the test**, or write your own, so `helm test` checks something real about your app.
5. **Lint, render and install** after every change, as you did all through Part 4.

> **Your own scaffold.** `helm create --starter <name>` scaffolds from a template of your own instead of Helm's built-in one. Starters live in Helm's data folder, `~/.local/share/helm/starters/` on Linux. It's how the platform team from [Why Create Our Own Charts?](why-own-charts.md#5-organizational-standards) can hand every new service a chart that already has the organization's labels, limits and security settings.

### Deleting an optional object

Say your app needs no HPA. Delete its template:

```bash
rm backend-app/templates/hpa.yaml
```

Before you delete the `autoscaling:` block from `values.yaml` too, look for other templates that use it:

```bash
grep -rn 'Values.autoscaling' backend-app/templates
```

```text
backend-app/templates/deployment.yaml:8:  {{- if not .Values.autoscaling.enabled }}
```

`deployment.yaml` sets `replicas` only when autoscaling is off. Delete the values and leave this line, and nothing renders anymore: `helm lint` fails with `nil pointer evaluating interface {}.enabled`. So remove the `if` and its `end`, and keep the line between them:

```diff
 spec:
-  {{- if not .Values.autoscaling.enabled }}
   replicas: {{ .Values.replicaCount }}
-  {{- end }}
```

Now delete the `autoscaling:` block from `values.yaml`, and run `helm lint ./backend-app` to check nothing else needed it.

`ingress` and `httpRoute` work the same way, except that the other file using them is `NOTES.txt`: remove their branches there, or replace the file with a short note of your own.

Remove the scaffold when you're done exploring:

```bash
rm -rf ~/charts/backend-app
```

---

[← Installing Our Newly Published Helm Chart](installing-published-chart.md) · [↑ Contents](../../README.md) · [Recap: Building, Packaging, and Publishing Helm Charts →](recap.md)
