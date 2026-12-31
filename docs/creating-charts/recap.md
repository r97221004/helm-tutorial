# Recap: Building, Packaging, and Publishing Helm Charts

> You start a chart and set up its repository once. The rest of a chart's life is a loop: change the templates, render, lint and test, then package and publish the result as a new version.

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

The left end happens once: you start a chart, by hand or with `helm create`. The loop in the middle, the orange boxes, is where most of the work is: every new feature or fix goes through templates, rendering, linting and testing until the result is right.

The right end happens once per version. When a change is ready, you bump the version, package the chart and publish it. Only setting up the GitHub Pages repository was a one-time job. Installing is then the users' part.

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

Once a change works and is ready to leave the loop, bump the version, then check the chart one last time exactly as you'll publish it. For the NGINX chart and the `helm-charts` repository:

1. **Bump `version`** in `Chart.yaml`, and `appVersion` too if the app changed. A published version is never reused.
2. **Lint and render:** `helm lint ./nginx`, then read `helm template` for the parts you changed.
3. **Install and test** in a real cluster: `helm install`, or `helm upgrade` an existing release, then `helm test` if the chart has tests.
4. **Package** into the repository folder, from `~/charts`: `helm package ./nginx -d ~/helm-charts`.
5. **Re-index:** `cd ~/helm-charts`, then `helm repo index .`. Keep every old package.
6. **Check what changed:** `git status --short` should show a modified `index.yaml` and one new package. A *modified* package means you [forgot the bump](publishing-github-pages.md#publishing-the-next-version).
7. **Commit and push** those two files, by name rather than with `git add .`: the repository is public.
8. **Check it as a user:** `helm repo update`, then `helm search repo <name>/nginx --versions` lists the new version. The old index can stay cached for up to 10 minutes after the push.

In a team, whoever changes the chart bumps the version in the same pull request, and a CI pipeline runs steps 2 to 7 on every merge, so a chart change gets the same review and checks as any other code.

### What comes next

The NGINX chart covers the core of chart development, but real charts use more:

| Topic | What it adds | Where you've seen it | Learn it on |
|-------|--------------|----------------------|-------------|
| Named templates | define a snippet once, `include` it everywhere | the `fullname` and `labels` helpers on [Helm CLI](helm-create.md#whats-new) | [Named Templates](../template-deep-dive/named-templates.md) |
| `range` | loops over lists and maps | `NOTES.txt` from `helm create` | [Lists](../template-deep-dive/range-lists.md), [Dictionaries](../template-deep-dive/range-dictionaries.md) |
| `with` | a block that changes `.` and is skipped when the value is empty | `deployment.yaml` from `helm create` | [Using with Blocks](../template-deep-dive/with-blocks.md) |
| Validation | stop with a clear message when a value is missing or wrong | — | [Validation Functions](../template-deep-dive/validation-functions.md) |
| Values schema | reject wrong values before rendering | [Chart Structure](chart-structure.md#valuesyaml-and-valuesschemajson) | [Helm docs](https://helm.sh/docs/topics/charts/#schema-files) |
| Dependencies | reuse a database or cache chart instead of writing it | `mariadb` in WordPress, on [Why Create Our Own Charts?](why-own-charts.md#6-reusing-existing-charts) | [Helm docs](https://helm.sh/docs/topics/charts/#chart-dependencies) |
| Chart tests | check a release really works after install | `test-connection.yaml` from `helm create` | [Helm docs](https://helm.sh/docs/topics/chart_tests/) |
| Hooks | run Jobs before or after install and upgrade, like migrations | [Why Create Our Own Charts?](why-own-charts.md#3-full-control-over-every-resource) | [Helm docs](https://helm.sh/docs/topics/charts_hooks/) |

They all slot into the same loop, and the chart still goes through the same package-and-publish steps at the end. The first four are what Part 5 is about, starting on the [next page](../template-deep-dive/template-functions-pipelines.md) with functions and pipelines.

---

[← Creating New Charts with the Helm CLI](helm-create.md) · [↑ Contents](../../README.md) · [Template Functions and Pipelines →](../template-deep-dive/template-functions-pipelines.md)
