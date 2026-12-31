# Adding Values to values.yaml

> Move every setting a user might change out of the templates and into `values.yaml`, document each one, and read it back with `{{ .Values.… }}`. The NGINX chart's replicas, image, ports and Service type become configurable, with the same `--set` and `-f` you used in Part 3.

---

The NGINX chart from [Creating Our First Helm Chart](first-chart.md) is plain YAML: one replica, one image, port 80, a ClusterIP Service, all hard-coded. With the syntax from the [Go template pages](go-templates-1.md), you can now make them configurable. This page does it for four settings:

| Setting | Key in `values.yaml` | Used in |
|---------|-------|---------|
| number of replicas | `replicaCount` | Deployment |
| image name and tag | `image.name`, `image.tag` | Deployment |
| the port NGINX listens on | `containerPorts.http` | Deployment and Service |
| Service type and port | `service.type`, `service.port` | Service |

Edit the chart in `~/charts/nginx`. The finished version is in [`examples/creating-charts/values-yaml/nginx/`](../../examples/creating-charts/values-yaml/nginx/).

> **No `~/charts/nginx` yet?** Start from version 0.1.0, the finished chart from [Creating Our First Helm Chart](first-chart.md), instead of redoing the earlier pages. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/creating-charts/first-chart/nginx ~/charts/
> ```
>
> The copy comes from your clone of this repository. No `~/helm-tutorial` either? Run `git clone https://github.com/r97221004/helm-tutorial.git ~/helm-tutorial` first.

### Document every value

`values.yaml` is the chart's interface: it's the first file anyone reads to find out what they can change, so every value gets a comment. This chart uses the `## @param <name> <description>` format you saw in the WordPress chart's `values.yaml` in [Part 3](../helm-fundamentals/exploring-configuration.md). It's Bitnami's convention, and their [readme-generator-for-helm](https://github.com/bitnami/readme-generator-for-helm) can turn these comments into the parameter table of a README. Plain comments are fine too; what matters is that every value has one, starting with the value's name, as Helm's [best practices](https://helm.sh/docs/chart_best_practices/values/#document-valuesyaml) recommend.

Name values in camelCase starting with a lowercase letter, like `replicaCount`, the other convention you'll see in almost every chart.

### replicaCount

Replace the comment in `values.yaml` with the first value:

```yaml
## @param replicaCount Number of NGINX replicas to deploy
replicaCount: 1
```

In `templates/deployment.yaml`, replace the hard-coded `1`:

```yaml
spec:
  replicas: {{ .Values.replicaCount }}
```

Render it from `~/charts`, showing only the Deployment:

```bash
cd ~/charts
helm template ./nginx --show-only templates/deployment.yaml | grep replicas
```

```text
  replicas: 1
```

Change `replicaCount` to `3` in `values.yaml` and render again: `replicas: 3`. Then set it back to `1`. The default belongs in the file; a user who wants three replicas sets that in their own values.

### When a key is misspelled

A typo in a value's name doesn't fail. Misspell the key in the template, `{{ .Values.replicaCont }}`, and render again:

```text
  replicas:
```

No error. A key that doesn't exist renders as nothing, and Kubernetes treats an empty `replicas` as unset and runs 1 replica. Everything looks fine, until `--set replicaCount=3` has no effect. Two habits catch it:

- **Render after every change**, and read the lines you changed.
- **Use `required`** for a value the chart can't work without. It stops rendering with your message when the value is missing, whether the user removed it or the template misspelled it:

  ```yaml
  replicas: {{ required "replicaCount is required" .Values.replicaCont }}
  ```

  ```text
  Error: execution error at (nginx/templates/deployment.yaml:8:…): replicaCount is required
  ```

A typo in a parent key does fail: `.Values.imge.tag` stops with the nil pointer error from [Part 3](go-templates-3.md#more-conditions), because there's no `imge` to look inside. Only the last part of the path fails silently.

Fix the typo before you go on. This chart keeps plain `{{ .Values.replicaCount }}`, since `values.yaml` always provides a default.

### image.name and image.tag

The image has two parts that belong together, so group them under one key:

```yaml
## NGINX image
## @param image.name NGINX image to use
## @param image.tag NGINX image tag to use
image:
  name: nginx
  tag: "1.27.0"
```

The tag is quoted for the reason from [Chart Structure](chart-structure.md#chartyaml): unquoted, a tag like `1.10` becomes the number `1.1`.

Grouping is a choice. `imageName` and `imageTag` at the top level would work just as well, and Helm's [best practices](https://helm.sh/docs/chart_best_practices/values/#flat-or-nested-values) actually favor flat values in most cases, because they're simpler to read in templates. Nesting pays off for closely related settings like these: `image.name` and `image.tag` sit together in the file, and a user can override both in one block.

In `deployment.yaml`, build the image from both values:

```yaml
      containers:
        - name: nginx
          image: "{{ .Values.image.name }}:{{ .Values.image.tag }}"
```

The quotes around the whole expression make the result a string in the rendered YAML. They can't repair a tag that was already read as a number, though: a user who writes `tag: 1.10` without quotes in their own values file gets `nginx:1.1`. (`--set image.tag=1.10` is safe.)

A key path like `.Values.image.name` simply walks down the YAML: `image`, then `name`.

### containerPorts.http

The Service's `targetPort` has to match the port NGINX listens on in the container, the Deployment's `containerPort`. Rather than two values that a user must keep in sync, use one value for both:

```yaml
## NGINX container ports
## @param containerPorts.http Port NGINX listens on inside the container
containerPorts:
  http: 80
```

In `deployment.yaml`:

```yaml
          ports:
            - containerPort: {{ .Values.containerPorts.http }}
```

The Service will read the same value as its `targetPort` in the next step. One value, two places that can no longer drift apart. That's a good reason to turn something into a value even when users rarely change it.

> **This value describes the port; it doesn't set it.** The official `nginx` image listens on 80 whatever the chart says. With `--set containerPorts.http=8080`, the Service would send its traffic to 8080, where nothing answers. Change it only together with an image or a configuration that listens on another port, like `nginxinc/nginx-unprivileged` on 8080.

### service.type and service.port

```yaml
## NGINX Service
## @param service.type Type of the Service in front of the NGINX Pods
## @param service.port Port the Service receives requests on
service:
  type: ClusterIP
  port: 80
```

Update `templates/service.yaml`:

```yaml
spec:
  type: {{ .Values.service.type }}
  selector:
    app: nginx
  ports:
    - protocol: TCP
      port: {{ .Values.service.port }}
      targetPort: {{ .Values.containerPorts.http }}
```

`port` is where the Service receives requests; `targetPort` is where it sends them, on the Pods. They often share a number, but they're separate settings: a Service can listen on 80 and forward to a container listening on 8080.

### Render the result

Bump the chart's version in `Chart.yaml`, since the chart changed:

```yaml
version: 0.2.0
```

The whole `values.yaml` now looks like the [finished file](../../examples/creating-charts/values-yaml/nginx/values.yaml). Render the chart and check it:

```bash
helm lint ./nginx
helm template ./nginx
```

```text
---
# Source: nginx/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: nginx-svc
  labels:
    app: nginx
spec:
  type: ClusterIP
  selector:
    app: nginx
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
---
# Source: nginx/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nginx
  labels:
    app: nginx
spec:
  replicas: 1
  selector:
    matchLabels:
      app: nginx
  template:
    metadata:
      labels:
        app: nginx
    spec:
      containers:
        - name: nginx
          image: "nginx:1.27.0"
          ports:
            - containerPort: 80
```

With the defaults, the output is exactly what the hard-coded chart produced, apart from the quotes around the image. That's the point: values change nothing until someone overrides them.

### Override the values

Everything from [Setting Values via the CLI](../helm-fundamentals/values-cli.md) and [via Files](../helm-fundamentals/values-files.md) now works on your chart:

```bash
helm template ./nginx --set replicaCount=3 --set service.type=NodePort --set image.tag=1.27.1 \
  | grep -E 'replicas:|type:|image:'
```

```text
  type: NodePort
  replicas: 3
          image: "nginx:1.27.1"
```

Then install it, and change a value on the running release:

```bash
helm install my-nginx ./nginx
helm upgrade my-nginx ./nginx --set replicaCount=3
kubectl get pods
helm get values my-nginx
```

```text
NAME                     READY   STATUS    RESTARTS   AGE
nginx-7c79c4bf97-4xkzp   1/1     Running   0          8s
nginx-7c79c4bf97-q8zxs   1/1     Running   0          40s
nginx-7c79c4bf97-z2n9d   1/1     Running   0          8s

USER-SUPPLIED VALUES:
replicaCount: 3
```

`helm get values` shows only what you overrode; everything else came from the chart's `values.yaml`. Remove the release before the next page:

```bash
helm uninstall my-nginx
```

> **The tag is in two places.** `image.tag` and `appVersion` in `Chart.yaml` both say `1.27.0`, and nothing keeps them in step: after `--set image.tag=1.27.1`, `helm list` still shows APP VERSION `1.27.0`, as [Benefits](../helm-intro/benefits.md#-upgrades-need-care) warned. [Using Release and Chart Information](built-in-objects.md) fixes that by defaulting the tag to `appVersion`.

The names are still hard-coded too: the Deployment is always `nginx` and the Service always `nginx-svc`, so the chart can only be installed once per namespace. That's also what [Using Release and Chart Information](built-in-objects.md) changes.

---

[← Introduction to Go Templates: Part 3](go-templates-3.md) · [↑ Contents](../../README.md) · [Using Release and Chart Information in Templates →](built-in-objects.md)
