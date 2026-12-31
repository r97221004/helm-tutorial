# Recap: Building, Packaging, and Publishing Helm Charts

> Starting a chart and publishing it are quick, one-time steps. Most of a chart's life is the loop in between: change the templates, render, lint, test, and ship a new version.

---

Part 4 took the NGINX chart from an empty folder to a package anyone can install from a public repository. This page steps back to show the whole process in one picture, and where each step was covered.

### The whole process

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
    start(["🧑‍💻 start<br/>helm create · or by hand"])
    meta["📝 Chart.yaml<br/>name · version · appVersion"]

    subgraph dev["🔁 develop · repeated for every change"]
        direction TB
        tpl["🧩 templates + values<br/>Go templates · dependencies"]
        check["🔍 render + lint<br/>helm template · helm lint"]
        test["🧪 install + test<br/>helm install · helm test"]
        tpl --> check
        check --> test
        test -->|"fix"| tpl
    end

    pkg["📦 package<br/>helm package"]
    pub["🗃️ publish<br/>helm repo index · git push · CI"]
    inst["☸️ install<br/>helm repo add · helm install"]

    start --> meta
    meta --> tpl
    test -->|"bump version"| pkg
    pkg --> pub
    pub --> inst
    inst -.->|"new requirements"| tpl

    classDef ctrl fill:#DBEAFE,stroke:#2563EB,stroke-width:2px,color:#1E293B
    classDef eng fill:#FBBF24,stroke:#B45309,stroke-width:3px,color:#1E293B
    classDef tgt fill:#DCFCE7,stroke:#16A34A,stroke-width:2px,color:#1E293B
    class start,meta ctrl
    class tpl,check,test eng
    class pkg,pub,inst tgt
    style dev fill:#94A3B81A,stroke:#94A3B8
```

The left and right ends happen rarely. You start a chart once, and once it's published, installing it is the users' part. The loop in the middle, the orange boxes, is where the work is: every new feature or fix goes through templates, rendering, linting and testing, until the result is right, and leaves the loop as a new chart version.

### Each step, and where it was covered

| Step | What you do | Commands | Covered on |
|------|-------------|----------|------------|
| **Start** | scaffold a chart, or write the files yourself | `helm create` | [First Chart](first-chart.md), [Helm CLI](helm-create.md) |
| **Describe it** | fill in name, versions, type | — | [Chart Structure](chart-structure.md#chartyaml) |
| **Develop** | write templates, move settings into documented values, use release and chart information, add conditions | an editor | [Go Templates 1](go-templates-1.md), [2](go-templates-2.md), [3](go-templates-3.md), [values.yaml](values-yaml.md), [Release and Chart](built-in-objects.md), [Conditionals](conditionals.md) |
| **Check** | render the manifests and catch mistakes before the cluster does | `helm template`, `helm lint` | every page from [First Chart](first-chart.md) on |
| **Test** | install it, and run the chart's own tests | `helm install`, `helm test` | [First Chart](first-chart.md#install-it), [Helm CLI](helm-create.md#render-install-and-test-it) |
| **Package** | build one versioned archive | `helm package` | [Packaging](packaging.md) |
| **Publish** | put it where users can fetch it, by hand or in CI | `helm repo index`, `git push`, or `helm push` | [Publishing with GitHub Pages](publishing-github-pages.md) |
| **Install** | add the repository and install a release | `helm repo add`, `helm install` | [Installing the Published Chart](installing-published-chart.md) |

How the chart itself grew, version by version, is in the table at the end of [Conditionally Deploying Kubernetes Resources](conditionals.md#what-part-4-built).

### A release checklist

Every time the chart leaves the loop, the same steps come in the same order. For the NGINX chart and the `helm-charts` repository:

1. **Bump `version`** in `Chart.yaml`, and `appVersion` too if the app changed. A published version is never reused.
2. **Lint and render:** `helm lint ./nginx`, then read `helm template` for the parts you changed.
3. **Install and test** in a real cluster: `helm install`, or `helm upgrade` an existing release, then `helm test` if the chart has tests.
4. **Package** into the repository folder, from `~/charts`: `helm package ./nginx -d ~/helm-charts`.
5. **Re-index and push:** `cd ~/helm-charts`, `helm repo index .`, then commit and push. Keep every old package.
6. **Check it as a user:** `helm repo update`, then `helm search repo <name>/nginx --versions` shows the new version, after a few minutes of CDN cache at most.

In a team, a CI pipeline runs steps 2 to 5 on every merge, so a chart change gets the same review and checks as any other code.

### What comes next

The NGINX chart covers the core of chart development, but real charts use more:

| Topic | What it adds | Where you've seen it |
|-------|--------------|---------------------|
| Named templates | define a snippet once, `include` it everywhere | the `fullname` and `labels` helpers on [Helm CLI](helm-create.md#whats-new) |
| `range` and `with` | loops over lists and maps, and blocks that change `.` | `with` in the `helm create` deployment |
| Dependencies | reuse a database or cache chart instead of writing it | `mariadb` in WordPress, on [Why Create Our Own Charts?](why-own-charts.md#6-reusing-existing-charts) |
| Chart tests | check a release really works after install | `test-connection.yaml` from `helm create` |
| Values schema | reject wrong values before rendering | [Chart Structure](chart-structure.md#valuesyaml-and-valuesschemajson) |
| Hooks | run Jobs before or after install and upgrade, like migrations | [Why Create Our Own Charts?](why-own-charts.md#3-full-control-over-every-resource) |

Each one is something you've already met in passing. They all slot into the same loop, and the chart still goes through the same package-and-publish steps at the end. Helm's [Chart Template Guide](https://helm.sh/docs/chart_template_guide/) covers them in depth.

---

[← Creating New Charts with the Helm CLI](helm-create.md) · [↑ Contents](../../README.md) · [Template Functions and Pipelines →](../template-deep-dive/template-functions-pipelines.md)
