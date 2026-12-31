# Why Create Our Own Charts?

> Nobody publishes a chart for your own app. Writing one gives you a package shaped around that app, which can still reuse public charts for the standard parts.

---

So far, every chart in this course was written by someone else. In Part 3 you installed `bitnami/wordpress`, and your whole job was choosing values. Part 4 switches sides: you write the chart. First, the reasons to do it.

[Benefits and Limitations](../helm-intro/benefits.md) already covered what Helm gives any chart: rollbacks, versions, templates, dependencies. This page is about why the chart should be **yours**. The examples use `app-chart` from [The Role of Helm](../helm-intro/role-of-helm.md): a web Deployment and a database, eleven objects in all.

### At a glance

| Reason | What it means |
|--------|---------------|
| **1. No chart exists for your app** | nobody publishes a chart for your company's own services |
| **2. Configuration tailored to your app** | your `values.yaml` holds the settings your app needs, and nothing else |
| **3. Full control over every resource** | you decide which objects the chart creates, every field in them, and the logic in the templates |
| **4. Versioning** | all of your app's objects upgrade and roll back together, as one chart version |
| **5. Organizational standards** | a shared chart builds labels, limits and security settings into every app |
| **6. Reusing existing charts** | a database or cache comes in as a dependency, not as YAML you write |

### 1. No chart exists for your app

Artifact Hub has charts for WordPress, PostgreSQL and Prometheus because many people run them. Nobody else runs your web app, so nobody else will write a chart for it. If you search [Artifact Hub](../helm-fundamentals/artifact-hub.md) for one, you'll find nothing.

Without a chart, your app is back to a folder of YAML and `kubectl apply`, with all four problems from [The Role of Helm](../helm-intro/role-of-helm.md#the-problems-with-plain-yaml): no grouping, names that must match by hand, a copied folder per environment, and no rollback. Packaging it as a chart gives it the same `helm install`, `upgrade` and `rollback` you used for WordPress.

The same goes for software whose public chart is abandoned or doesn't fit how you run it; see [reason 3](#3-full-control-over-every-resource).

### 2. Configuration tailored to your app

A public chart has to work for everyone who installs it, so it exposes everything. `helm show values bitnami/wordpress` prints more than 1,000 lines, and you set a handful of them.

Your own chart only has to work for your app. Its `values.yaml` holds the settings that actually change between installs, and nothing else:

```yaml
# app-chart/values.yaml
web:
  replicaCount: 1
  tag: ""              # empty: use the chart's appVersion

ingress:
  enabled: false
  host: shop.example.com
```

Anyone deploying the app sees in a few lines what they can change. Everything else is decided once, in the templates.

### 3. Full control over every resource

With a public chart, you can only change what its author made into a value. Need an extra env var, a sidecar, an annotation on one object, or an object the chart doesn't create at all? If the chart has no value for it, your options are poor:

- **Ask the maintainers** to add the value, and wait for a release.
- **Patch the rendered YAML** with a post-renderer, a program that edits Helm's output before it reaches the cluster, often with Kustomize. In Helm 4, a post-renderer has to be packaged as a Helm plugin and passed with `--post-renderer`. It works, but now the real configuration lives in two places.
- **Fork the chart**, and merge every upstream release into your copy from then on.

In your own chart, the templates are yours. You decide which objects it contains and every field in them, and you can build in what only your app needs. For example, `app-chart` can run your app's database migrations as a Job, through one of the [hooks](../helm-intro/benefits.md#-hooks-and-tests) from Part 1. No public chart knows that command; in yours, it's part of the chart, not a step someone has to remember:

```yaml
# templates/job-migrate.yaml (excerpt)
kind: Job
metadata:
  annotations:
    "helm.sh/hook": post-install,pre-upgrade   # after the first install, and before every upgrade
# …
          command: ["./manage", "migrate"]     # your app's own command
```

It runs once per install or upgrade, not once per Pod. `post-install`, not `pre-install`, because the database is part of the same chart and doesn't exist until the install has created it. Created doesn't mean ready, though: by default Helm doesn't wait for the database's Pod to start before it runs the hook, so the migration command has to wait for the connection or be safe to retry.

Don't worry about the syntax yet. Templates are what the rest of Part 4 teaches, starting with [Go templates](go-templates-1.md).

### 4. Versioning

A change to your app often touches several objects at once. A new feature might add a ConfigMap key and an env var in the Deployment that reads it. In a chart, both ship together as one chart version, say `app-chart` 2.2.0. `helm upgrade` applies them as one revision, and `helm rollback` reverts both, as [release management](../helm-intro/benefits.md#-release-management) showed. The exception is data: a database migration like the one above [stays run](../helm-fundamentals/rollbacks.md#what-a-rollback-doesnt-undo), so write migrations that the previous version of your app can live with.

This alone can be reason enough to package your app, even if it needed no templating at all: every deployed version of it has a number, and you can go back to an earlier one. `helm rollback` reaches the [last 10 revisions](../helm-fundamentals/upgrading-values.md#where-revisions-are-kept) by default; for anything older, run `helm upgrade` with that chart version, as long as you kept its package.

### 5. Organizational standards

Inside an organization, a chart is also a way to agree on how apps are deployed. A platform team can write one shared chart that every service uses, and build the rules into its templates:

- **Labels** for team and cost center on every object, so monitoring and billing can find them.
- **Resource requests and limits** that every service has to set.
- **A security context** that runs containers as non-root.
- **Liveness and readiness probes**, with sensible defaults.

Some rules are hard-coded, so no value can turn them off. Others are required, so the install fails until the team sets them:

```yaml
# templates/deployment.yaml of a shared chart (excerpt)
    spec:
      securityContext:
        runAsNonRoot: true            # hard-coded: there's no value for it
      containers:
        - name: app
          image: {{ .Values.image }}
          resources:
            {{- required "set resources in your values" .Values.resources | toYaml | nindent 12 }}
```

App teams then set only what's theirs, like the image, replicas and resources, and get the rest right automatically. (`required` only checks that something was set; the next page's [schema file](chart-structure.md#valuesyaml-and-valuesschemajson) can check what.) A fix to the shared chart, say a stricter security setting, reaches each service when it upgrades to the new chart version.

> **A chart standardizes; it doesn't enforce.** The rules only apply to installs that use the shared chart. Nothing stops a team from using a different chart or running `kubectl apply`. To guarantee a rule across the cluster, add an **admission policy**, which rejects any object that breaks it, however it was created: Kubernetes' built-in ValidatingAdmissionPolicy, or a tool such as Kyverno or OPA Gatekeeper. The shared chart makes the compliant path the easy one; the policy catches everything else.

### 6. Reusing existing charts

Writing your own chart doesn't mean writing everything yourself. `app-chart`'s database tier is four objects: a StatefulSet, a Service, a NetworkPolicy and a PVC. That's YAML you'd have to write and maintain. Instead, your chart can list a database chart as a **dependency** in its `Chart.yaml`, as [versioned packages](../helm-intro/benefits.md#-versioned-packages) showed, and installing your chart installs it too, as part of the same release.

You've used this already without noticing: `bitnami/wordpress` depends on the `bitnami/mariadb` chart. That's why your [`wordpress.yaml`](../../examples/helm-fundamentals/wordpress.yaml) had a `mariadb:` section. Values under a dependency's name are passed to that chart, so `app-chart`'s values configure both:

```yaml
# app-chart/values.yaml
web:
  replicaCount: 1

postgresql:            # passed to the postgresql dependency
  primary:
    persistence:
      size: 2Gi
```

Your chart covers the part only you know, your app, and reuses community or private charts for the standard parts, like a database, a cache or a message queue, each maintained by people who know that software.

### Your own chart, or a public one?

| Situation | Use |
|-----------|-----|
| Well-known software with a maintained, official or verified chart | the public chart, configured with a [values file](../helm-fundamentals/values-files.md) |
| Your own app | your own chart |
| A public chart that doesn't expose what you need | your own chart, with the public one as a dependency if it still fits |
| Many services that should be deployed the same way | one shared chart for the organization |

Your own chart is also code you maintain: it needs tests, reviews and version bumps, and the [over-templating](../helm-intro/benefits.md#-over-templating) trap applies to you now. Template what actually differs between installs, and hard-code the rest.

The rest of Part 4 builds a chart from scratch. The [next page](chart-structure.md) starts with the files a chart is made of.

---

[← Upgrading Releases: Useful CLI Flags](../helm-fundamentals/upgrade-flags.md) · [↑ Contents](../../README.md) · [Helm Chart Structure and Files →](chart-structure.md)
