# Including Named Templates from a Subchart

> The parent can `include` any named template a subchart defines. The code is the subchart's, but the result depends on the context you pass: `.` gives the parent's answer, and `.Subcharts.<name>` gives the subchart's own.

---

The [previous page](global-values.md) shared values between charts. Charts share their [named templates](../template-deep-dive/named-templates.md) too: Helm loads the templates of the parent and all its subcharts together, so a template defined in one can be included from another. That's useful when the parent needs something only the subchart knows, such as the name of its Service.

This page is about ordinary subcharts, charts that create objects of their own. [Library charts](../creating-charts/chart-structure.md#chartyaml) exist only to share templates, and work differently.

The finished files are in [`examples/chart-dependencies/subchart-named-templates/config-store/`](../../examples/chart-dependencies/subchart-named-templates/config-store/).

> **No `~/charts/config-store` yet?** Start from the chart as the previous page left it. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/chart-dependencies/global-values/config-store ~/charts/
> ```
>
> If you don't have `~/helm-tutorial`, run `git clone https://github.com/r97221004/helm-tutorial.git ~/helm-tutorial` first. Then replace `<YOUR_DOCKERHUB_USER>` in `~/charts/config-store/values.yaml` with your username, or with `r97221004` to use the [ready-made image](config-store-chart.md#get-the-image).
>
> The PostgreSQL package isn't in the repository, so download it:
>
> ```bash
> helm repo add bitnami https://charts.bitnami.com/bitnami
> helm dependency build ~/charts/config-store
> ```

### Define a template in the subchart

In the parent's `Chart.yaml`, raise `version` to `0.5.0`. Then give `demo-subchart` a named template for its name. Create `charts/demo-subchart/templates/_helpers.tpl`:

```yaml
{{- define "demo-subchart.fullname" -}}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
```

It joins the release's name and the chart's name, unless `nameOverride` replaces the second part. It's a shorter version of the `fullname` helper that [`helm create`](../creating-charts/helm-create.md#whats-new) writes.

Add the value to the end of `charts/demo-subchart/values.yaml`:

```yaml
# Replaces the chart's name in the names of its objects.
nameOverride: ""
```

And use the template for the ConfigMap's name, in `charts/demo-subchart/templates/configmap.yaml`:

```yaml
  name: {{ include "demo-subchart.fullname" . }}
```

The name comes out the same as before:

```bash
cd ~/charts/config-store
helm template config-store . -s charts/demo-subchart/templates/configmap.yaml | grep ' name:'
```

```text
  name: config-store-demo-subchart
```

### Include it from the parent

Now use the same template in the parent. Create `templates/from-subchart.yaml`, in the parent's own `templates/` folder:

```yaml
# From the subchart: {{ include "demo-subchart.fullname" . }}
```

It's only a YAML comment, so it creates no object, but Helm still fills in the template and prints the result:

```bash
helm template config-store . -s templates/from-subchart.yaml
```

```text
---
# Source: config-store/templates/from-subchart.yaml
# From the subchart: config-store-config-store
```

The include works: the parent used a template it never defined. But the result isn't `config-store-demo-subchart`, the name the ConfigMap really has.

### The context decides the result

Both files contain exactly the same line, `{{ include "demo-subchart.fullname" . }}`. The difference is the `.`:

- In the **subchart's** `configmap.yaml`, `.` is the subchart's context, so `.Chart.Name` is `demo-subchart`.
- In the **parent's** `from-subchart.yaml`, `.` is the parent's context, so `.Chart.Name` is `config-store`.

A named template is only a piece of code. It doesn't remember which chart it came from, and [sees only what you pass it](../template-deep-dive/named-templates.md#what-the-dot-passes).

The same goes for `.Values`. Both charts have a `nameOverride` of their own, so set each to something different:

```bash
helm template config-store . -s templates/from-subchart.yaml \
  --set nameOverride=from-parent \
  --set demo-subchart.nameOverride=from-subchart
```

```text
# From the subchart: config-store-from-parent
```

The parent's include read the parent's value. Render the ConfigMap with the same two settings:

```bash
helm template config-store . -s charts/demo-subchart/templates/configmap.yaml \
  --set nameOverride=from-parent \
  --set demo-subchart.nameOverride=from-subchart \
  | grep ' name:'
```

```text
  name: config-store-from-subchart
```

One template, one release, two results.

### Get the subchart's own answer

Most of the time, the parent wants the name the subchart really uses. For that, pass the **subchart's** context. Helm keeps one for every subchart in `.Subcharts`, under the subchart's name. Change `from-subchart.yaml` to:

```yaml
# From the subchart: {{ include "demo-subchart.fullname" (index .Subcharts "demo-subchart") }}
```

`index` is needed only because of the [dash in the name](passing-values.md#who-can-see-what). Render it with both overrides again:

```bash
helm template config-store . -s templates/from-subchart.yaml \
  --set nameOverride=from-parent \
  --set demo-subchart.nameOverride=from-subchart
```

```text
# From the subchart: config-store-from-subchart
```

Now it matches the ConfigMap, whatever either chart is called. Without the overrides, the two ways compare like this:

```mermaid
---
config:
  look: handDrawn
  layout: dagre
  theme: default
  flowchart:
    wrappingWidth: 300
  themeVariables:
    fontFamily: '"Comic Sans MS", "Comic Sans", "Segoe Print", "Bradley Hand", cursive'
    clusterBkg: '#94A3B81A'
    clusterBorder: '#94A3B8'
    lineColor: '#94A3B8'
    edgeLabelBackground: '#F1F5F9'
  themeCSS: |
    .edgeLabel, .edgeLabel p, .edgeLabel span { color: #1E293B !important; }
    .edgeLabel p { padding: 0 5px !important; }
    .cluster-label span, .cluster-label p { color: #1E293B !important; }
    .cluster-label p { background-color: #F1F5F9 !important; padding: 0 5px !important; }
    .node path:first-of-type, .rough-node path:first-of-type, .cluster path:first-of-type { stroke-width: 6.5px !important; }
---
flowchart LR
    tpl["🧩 one named template<br/>demo-subchart.fullname"]
    pctx["📦 parent's context<br/>.Chart.Name = config-store"]
    sctx["📦 subchart's context<br/>.Chart.Name = demo-subchart"]
    pres["config-store-config-store"]
    sres["config-store-demo-subchart<br/>✅ the ConfigMap's name"]

    tpl -->|"pass ."| pctx
    tpl -->|"pass its .Subcharts entry"| sctx
    pctx --> pres
    sctx --> sres

    classDef ctrl fill:#DBEAFE,stroke:#2563EB,stroke-width:2px,color:#1E293B
    classDef eng fill:#FBBF24,stroke:#B45309,stroke-width:3px,color:#1E293B
    classDef tgt fill:#DCFCE7,stroke:#16A34A,stroke-width:2px,color:#1E293B
    class tpl eng
    class pctx,sctx ctrl
    class pres,sres tgt
```

#### The same with PostgreSQL

This is how to find the address of the database. Bitnami's chart has a named template for the name of its Service. Replace the line in `from-subchart.yaml` once more:

```yaml
# From the subchart: {{ include "postgresql.v1.primary.fullname" .Subcharts.postgresql }}
```

```bash
helm template config-store . -s templates/from-subchart.yaml
```

```text
# From the subchart: config-store-postgresql
```

That's the Service you saw when you [installed both](postgresql-dependency.md#install-both). If someone changes the name with `--set postgresql.fullnameOverride=my-database`, the include follows, and prints `my-database`.

With `.` instead of `.Subcharts.postgresql`, this one doesn't even render. It stops with a `nil pointer` error, because the template reads values that only the PostgreSQL chart has.

### Or read a global

There's a second way to get the same answer everywhere. If a template reads only [global values](global-values.md), it doesn't matter which chart's context it receives, because `global:` is the same in all of them. Here's what one looks like. It's only an illustration, so don't add it to your chart:

```yaml
{{- define "demo-subchart.storageClass" -}}
{{ (.Values.global).defaultStorageClass | default "the cluster's default" }}
{{- end }}
```

Use it for a template you write yourself, when its answer really belongs to the whole release. You can't change what Bitnami's templates read, so for other people's charts, pass `.Subcharts`.

| You pass | `.Chart` and `.Values` are | Use it for |
|----------|----------------------------|------------|
| `.` | the parent's | a generic helper, applied to the parent |
| `.Subcharts.<name>` | the subchart's | a fact about the subchart, such as its Service's name |
| either, if the template reads only `.Values.global` | the same either way | a setting shared by the whole release |

### Don't overuse it

Every include like this ties the parent to the inside of a subchart:

- **An update can break it.** Named templates are rarely documented, and the subchart's author can rename one at any time. The `v1` in `postgresql.v1.primary.fullname` is there because Bitnami renamed theirs once already.
- **The parent can't do without the subchart.** If the subchart is switched off or removed, its templates go with it, and the whole render fails:

  ```text
  template: no template "demo-subchart.fullname" associated with template "gotpl"
  ```

So include the one or two facts you need, such as a Service's name, and leave the rest alone. When a subchart is optional, put the include inside an `if`, with the same value that switches the subchart on. Yours can't be switched off yet, and `postgresql.enabled` doesn't exist, so this is only a preview. The [next page](conditional-subcharts.md) adds the switch:

```yaml
{{- if .Values.postgresql.enabled }}
# From the subchart: {{ include "postgresql.v1.primary.fullname" .Subcharts.postgresql }}
{{- end }}
```

### Clean up

Delete the experiment:

```bash
rm templates/from-subchart.yaml
```

Keep the new template in `demo-subchart`. You set the overrides only on the command line, so there's nothing to undo in `values.yaml`.

---

[← Global Values](global-values.md) · [↑ Contents](../../README.md) · [Conditionally Enabling Subcharts →](conditional-subcharts.md)
