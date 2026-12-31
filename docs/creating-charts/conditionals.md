# Conditionally Deploying Kubernetes Resources

> Wrap a whole template in `{{- if .Values.… }}` … `{{- end }}` and the object exists only when a value says so. The same `if` inside an object adds or leaves out single fields. Helm creates and deletes the objects as the values change.

---

Every install of the NGINX chart from [Using Release and Chart Information](built-in-objects.md) creates a Deployment and a Service. But not every install needs the Service: another team, or another chart, might already manage the one that sends traffic to these Pods. This page lets the user switch the Service off with a value, using the `if` from [Go Templates: Part 3](go-templates-3.md), applied to a whole object instead of a few lines.

Edit the chart in `~/charts/nginx`. The finished version is in [`examples/creating-charts/conditionals/nginx/`](../../examples/creating-charts/conditionals/nginx/).

> **No `~/charts/nginx` yet?** Start from version 0.3.0, the finished chart from [Using Release and Chart Information](built-in-objects.md), instead of redoing the earlier pages. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/creating-charts/built-in-objects/nginx ~/charts/
> ```
>
> The copy comes from your clone of this repository. No `~/helm-tutorial` either? Run `git clone https://github.com/r97221004/helm-tutorial.git ~/helm-tutorial` first.

### A value to switch it

Add `enabled` to the `service` block in `values.yaml`, defaulting to `true` so the chart behaves as before:

```yaml
## NGINX Service
## @param service.enabled Whether to create the Service at all
## @param service.type Type of the Service in front of the NGINX Pods
## @param service.port Port the Service receives requests on
service:
  enabled: true
  type: ClusterIP
  port: 80
```

`<feature>.enabled` is the convention almost every chart uses for this, like `ingress.enabled` or `mariadb.enabled` in the WordPress chart you installed in Part 3.

### Wrap the whole template

In `templates/service.yaml`, put an `if` on the first line and an `end` on the last:

```yaml
{{- if .Values.service.enabled }}
apiVersion: v1
kind: Service
metadata:
  name: {{ .Release.Name }}-{{ .Chart.Name }}-svc
  …
  ports:
    - protocol: TCP
      port: {{ .Values.service.port }}
      targetPort: {{ .Values.containerPorts.http }}
{{- end }}
```

When `service.enabled` is true, everything between `if` and `end` is rendered, as before. When it's false, nothing is: the file renders empty, and Helm leaves an empty file out entirely.

The condition is just the value, not a comparison. As in [Part 3](go-templates-3.md#more-conditions), `true` passes and `false` doesn't. The nil pointer error from that page isn't a worry in normal use: `values.yaml` always defines `service`, and a user's values are merged into it, not swapped for it. Only `--set service=null`, which deletes the whole block, brings the error back.

> **The string `"false"` leaves the Service on.** Any non-empty string counts as true, so `enabled: "false"` in a values file, or `--set-string service.enabled=false`, still creates it. Use a plain `false`.

The `{{-` on the last line removes the newline before `end`, so the rendered Service doesn't end in a blank line. On the first line there's nothing before it to trim; the dash is there by habit, so every control line looks the same.

### Render both ways

```bash
cd ~/charts
helm template my-nginx ./nginx | grep '^# Source:'
```

```text
# Source: nginx/templates/service.yaml
# Source: nginx/templates/deployment.yaml
```

```bash
helm template my-nginx ./nginx --set service.enabled=false | grep '^# Source:'
```

```text
# Source: nginx/templates/deployment.yaml
```

With the Service switched off, there's no `service.yaml` in the output at all, not even an empty document. Ask for it by name and Helm says so:

```bash
helm template my-nginx ./nginx --set service.enabled=false --show-only templates/service.yaml
```

```text
Error: could not find template templates/service.yaml in chart
```

### Install and switch it

Install without the Service:

```bash
helm install my-nginx ./nginx --set service.enabled=false
kubectl get deploy,svc -l release=my-nginx
```

```text
NAME                             READY   UP-TO-DATE   AVAILABLE   AGE
deployment.apps/my-nginx-nginx   1/1     1            1           10s
```

Only the Deployment. Now upgrade without the `--set`. As on [Setting Values via the CLI](../helm-fundamentals/values-cli.md), values you don't repeat go back to the chart's defaults, so `service.enabled` is `true` again:

```bash
helm upgrade my-nginx ./nginx
kubectl get svc -l release=my-nginx
```

```text
NAME                 TYPE        CLUSTER-IP      EXTERNAL-IP   PORT(S)   AGE
my-nginx-nginx-svc   ClusterIP   10.105.38.214   <none>        80/TCP    5s
```

Helm created the Service. Switch it off again:

```bash
helm upgrade my-nginx ./nginx --set service.enabled=false
kubectl get svc -l release=my-nginx
```

```text
No resources found in default namespace.
```

Helm deleted it. On every upgrade, Helm compares the new manifest with the previous revision's: objects that are new get created, objects that are gone get deleted. That makes a `.enabled` value a real on/off switch, not just a way to skip creating something the first time.

> **Switching off a Service that's in use cuts its clients off right away.** Switching it back on creates a new Service, usually with a different ClusterIP. Its DNS name stays the same, so clients should connect by name, not by IP.

### Conditions inside an object

The same `if` works on a few lines inside a template, the way you used it on the labels in [Part 3](go-templates-3.md). For example, a NodePort Service lets you fix the port on the node, like the `30080` you gave WordPress in [Setting Values via Files](../helm-fundamentals/values-files.md). Only NodePort and LoadBalancer Services have node ports, so render the field only for those two types.

Add a value for it, empty by default:

```yaml
## @param service.nodePort Fixed node port when service.type is NodePort or LoadBalancer; empty lets Kubernetes pick one
service:
  enabled: true
  type: ClusterIP
  port: 80
  nodePort: ""
```

And in `service.yaml`, under the port:

```yaml
  ports:
    - protocol: TCP
      port: {{ .Values.service.port }}
      targetPort: {{ .Values.containerPorts.http }}
      {{- if and (eq .Values.service.type "NodePort" "LoadBalancer") .Values.service.nodePort }}
      nodePort: {{ .Values.service.nodePort }}
      {{- end }}
{{- end }}
```

The condition needs both: the type must be `NodePort` or `LoadBalancer`, which is `eq` with more than two arguments from [Part 3](go-templates-3.md#more-conditions), and a port must be set; an empty string counts as false. Indent the inner `if` and `end` to match the field they control, and keep the `{{-` on both, so neither leaves a blank line inside the `ports` list.

Render it with the defaults first. A ClusterIP Service has no `nodePort` line at all:

```bash
helm template my-nginx ./nginx --show-only templates/service.yaml | grep -A4 'ports:'
```

```text
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
```

Then as a NodePort Service with a fixed port, and the line appears:

```bash
helm template my-nginx ./nginx --show-only templates/service.yaml \
  --set service.type=NodePort --set service.nodePort=30080 | grep -A4 'ports:'
```

```text
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
      nodePort: 30080
```

With a NodePort or LoadBalancer type but no `nodePort`, the field is left out too, and Kubernetes picks a free port in the 30000–32767 range.

Bump `version` in `Chart.yaml` to `0.4.0` and run `helm lint ./nginx`.

### Clean up

```bash
helm uninstall my-nginx
```

### What Part 4 built

The NGINX chart grew one step per page, and each step is saved under [`examples/creating-charts/`](../../examples/creating-charts/):

| Version | Page | What changed |
|---------|------|--------------|
| 0.1.0 | [Creating Our First Helm Chart](first-chart.md) | a Deployment and a Service, as plain YAML |
| 0.2.0 | [Adding Values to values.yaml](values-yaml.md) | replicas, image, ports and Service type as documented values |
| 0.3.0 | [Using Release and Chart Information](built-in-objects.md) | names and selectors from the release, image tag from `appVersion` |
| 0.4.0 | this page | an optional Service, and an optional `nodePort` |

Compare the first and last versions of `service.yaml` side by side: the same Service, now configurable, installable many times, and optional. Every chart you'll read on Artifact Hub, including the 21 templates of WordPress from [Chart Structure](chart-structure.md), is built from these same building blocks, plus a few Part 4 didn't cover, like named templates and loops.

---

[← Using Release and Chart Information in Templates](built-in-objects.md) · [↑ Contents](../../README.md) · [Packaging Our Helm Chart →](packaging.md)
