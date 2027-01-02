# Global Values

> Values under `global:` reach the parent and every subchart, without repeating them under each name. But they only have an effect where a template reads `.Values.global`, and each chart decides whether the global or its own value wins.

---

The [previous page](passing-values.md) passed values to one subchart at a time. Each subchart sees only its own block, which is usually what you want. Some settings are the same everywhere, though: the StorageClass for every volume, the registry for every image, the Secret for pulling them. With five subcharts, you'd write each of them five times.

`global:` is the exception to the rule. Helm copies everything under it into every chart's values.

The finished files are in [`examples/chart-dependencies/global-values/config-store/`](../../examples/chart-dependencies/global-values/config-store/).

> **No `~/charts/config-store` yet?** Start from the chart as the previous page left it. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/chart-dependencies/passing-values/config-store ~/charts/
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

### Set a global value

Bitnami's charts read several globals. Look at what PostgreSQL's offers, at the top of its values:

```bash
cd ~/charts/config-store
helm show values charts/postgresql-19.0.0.tgz | grep '@param global' | cut -c1-100
```

```text
  ## @param global.imageRegistry Global Docker image registry
  ## @param global.imagePullSecrets Global Docker registry secret names as an array
  ## @param global.defaultStorageClass Global default StorageClass for Persistent Volume(s)
  ## @param global.storageClass DEPRECATED: use global.defaultStorageClass instead
…
```

The third one, `global.defaultStorageClass`, sets the StorageClass for every volume. In the parent's `Chart.yaml`, raise `version` to `0.4.0`. In its `values.yaml`, add a `global:` block above the subcharts' blocks:

```yaml
# Values every chart can read, this one and its subcharts, as .Values.global.
global:
  # StorageClass for the subcharts' volumes. Empty means the cluster's default.
  defaultStorageClass: ""
```

It isn't under `postgresql:`. `global` sits at the top level, next to the subcharts' names.

Leave it empty in the file, because your cluster's default StorageClass is the right one here. To see it work, set a made-up name on the command line. You're only rendering, so it doesn't have to exist:

```bash
helm template config-store . --set global.defaultStorageClass=my-storage-class | grep storageClassName
```

```text
        storageClassName: my-storage-class
```

That line is in PostgreSQL's StatefulSet. Without the `--set`, it isn't there at all, and Kubernetes uses the cluster's default.

### Read it in a subchart

`demo-subchart` receives the same value. Add a line to the end of `charts/demo-subchart/templates/configmap.yaml`:

```yaml
  test-global-value: {{ (.Values.global).defaultStorageClass | quote }}
```

```bash
helm template config-store . -s charts/demo-subchart/templates/configmap.yaml \
  --set global.defaultStorageClass=my-storage-class
```

```text
data:
  test-value: "hello from config-store"
  test-global-value: "my-storage-class"
```

One setting, two subcharts. The parent can read it too. Its templates would use exactly the same expression, `{{ (.Values.global).defaultStorageClass }}`, because the path is the same in every chart.

> **Why the parentheses?** When a chart is used on its own, with no parent and no `global:` in its values, `.Values.global` doesn't exist. Plain `.Values.global.defaultStorageClass` then stops the render with a `nil pointer` error. `(.Values.global).defaultStorageClass` gives an empty result instead. A subchart should always read globals this way, so that it still works alone.

### A global is only an offer

Helm delivers global values to every chart, but it doesn't apply them to anything. A global does something only if a template reads `.Values.global.<name>`.

So you can't put just any value under `global:`. `demo-subchart` reads its message from `.Values.customValue`, not from `.Values.global.customValue`, so this changes nothing:

```bash
helm template config-store . -s charts/demo-subchart/templates/configmap.yaml \
  --set global.customValue="hello everyone"
```

```text
data:
  test-value: "hello from config-store"
  test-global-value: ""
```

For a chart you didn't write, its `values.yaml` or its README lists the globals it reads. Everything else has to go under the subchart's name.

#### A real example: one registry for every image

The same thing happens with real settings. Say your company mirrors every image in its own registry, and you set that as a global:

```bash
helm template config-store . \
  --set global.imageRegistry=registry.example.com \
  --set global.security.allowInsecureImages=true \
  | grep 'image:'
```

```text
          image: "<YOUR_DOCKERHUB_USER>/config-store:1.0.0"
          image: registry.example.com/bitnami/postgresql:latest
      image: busybox
```

Only PostgreSQL's image moved. The templates of `config-store` don't read `global.imageRegistry`, so its own image, and the one for its test, stay where they were. To change that, you'd have to add it to those templates.

The second `--set` is a rule of Bitnami's charts: they refuse to render with an image from anywhere but Bitnami, until you say it's intended. Without it, the command stops with `Original containers have been substituted for unrecognized ones`.

### When both are set

Many settings exist twice, once as a global and once in the chart. Which one wins isn't up to Helm. It depends on the order in which the chart's template looks at them, and the PostgreSQL chart does it both ways.

**The global wins**, for the login settings. This is how the chart picks the username:

```yaml
{{- coalesce (((.Values.global).postgresql).auth).username .Values.auth.username | default "" -}}
```

`coalesce` returns the first value that isn't empty, and the global comes first:

```bash
helm template config-store . --set global.postgresql.auth.username=from_global \
  | grep -A1 'name: POSTGRES_USER$'
```

```text
            - name: POSTGRES_USER
              value: "from_global"
```

It beat the `config_store_user` you set under `postgresql:` on the previous page.

**The chart's own value wins**, for the StorageClass. `defaultStorageClass` is a default, as its name says, for volumes that don't choose one themselves:

```bash
helm template config-store . \
  --set global.defaultStorageClass=from-global \
  --set postgresql.primary.persistence.storageClass=from-chart \
  | grep storageClassName
```

```text
        storageClassName: from-chart
```

> **Don't copy the old `global.storageClass`.** Many older examples use it. It's deprecated, and it works the other way around: it beats the chart's own `storageClass`, so a volume can't choose for itself.

"The global wins" is the more common convention, and the comments in PostgreSQL's `values.yaml` say `overrides` where it applies. But check, by rendering with both set. In a chart of your own, follow the convention unless you have a reason not to, and write down which one wins.

### When to use a global

| The setting | Where to put it |
|-------------|-----------------|
| is the same for all charts, and they all read it: image registry, pull Secrets, StorageClass | `global:` |
| belongs to one subchart: its database name, its replicas | under the subchart's name |
| belongs to the parent only | the top level of `values.yaml` |

Keep globals few. They ignore the boundary that makes subcharts predictable: anyone who changes one has to know every chart that reads it.

Subcharts can share more than values. The [next page](subchart-named-templates.md) uses a named template from a subchart in the parent.

---

[← Passing Values from Parent to Subchart](passing-values.md) · [↑ Contents](../../README.md) · [Including Named Templates from a Subchart →](subchart-named-templates.md)
