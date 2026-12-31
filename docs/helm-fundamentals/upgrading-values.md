# Upgrading Releases: Setting New Values

> Change a running release with `helm upgrade`, not by uninstalling and reinstalling. Each upgrade is a new revision with its own values, which you can list, compare and roll back to.

---

The [previous page](values-files.md) kept WordPress's values in a file. Sooner or later those values change: more Pods, a new hostname, more memory. Then the chart itself gets a new version. Both are `helm upgrade`. This page changes values; the [next page](upgrading-versions.md) changes the chart version.

Why not uninstall and install again with the new values? Because you would lose more than you gain:

| | Uninstall + install | `helm upgrade` |
|-|---------------------|----------------|
| Downtime | the whole app is deleted first | only what changed is replaced, Pods one by one |
| History | gone; the new release starts at revision 1 | kept; the change is a new revision |
| Rollback | impossible | `helm rollback` to any kept revision |
| Leftover volumes | the [zombie volume problem](cleaning-up.md#the-zombie-volume-problem) | the release keeps using its volumes |

### Start from a known release

This page continues from the release you installed on the previous page. Run the commands from the cloned `helm-tutorial` folder, in the `wordpress` namespace, and check that the release is at revision 1:

```bash
helm list
```

If it's at a later revision, or isn't there, install it again so your numbers match this page. The [Secret from the previous page](values-files.md#create-the-secret) must exist:

```bash
helm uninstall my-wordpress --ignore-not-found
helm install my-wordpress bitnami/wordpress --version 34.2.7 \
  -f examples/helm-fundamentals/wordpress.yaml
```

That's revision 1, with three WordPress Pods.

### Find the values to change

The goal: stop fixing the number of Pods at three, and let a HorizontalPodAutoscaler (HPA) choose between 2 and 10 from CPU and memory use. Find the chart's settings for it, on [Artifact Hub](artifact-hub.md) or with `helm show values`:

```bash
helm show values bitnami/wordpress --version 34.2.7 | grep -A5 '^autoscaling:'
```

```text
autoscaling:
  enabled: false
  minReplicas: 1
  maxReplicas: 11
  targetCPU: 50
  targetMemory: 50
```

Three need changing: `enabled`, `minReplicas` and `maxReplicas`. The two targets can stay: any key you don't set keeps the chart's default, so the HPA aims for 50% CPU and 50% memory use, measured against the Pods' resource requests.

### Write the change in a file

[`examples/helm-fundamentals/wordpress-autoscale.yaml`](../../examples/helm-fundamentals/wordpress-autoscale.yaml) holds only those three keys:

```yaml
autoscaling:
  enabled: true
  minReplicas: 2
  maxReplicas: 10
```

You could also add them to `wordpress.yaml` itself. A separate file keeps the change easy to see, and you can drop it later to go back to a fixed replica count.

### Run the upgrade

`helm upgrade` takes the same arguments as `helm install`: the release name, the chart, and the values.

```bash
helm upgrade my-wordpress bitnami/wordpress --version 34.2.7 \
  -f examples/helm-fundamentals/wordpress.yaml \
  -f examples/helm-fundamentals/wordpress-autoscale.yaml
```

```text
Release "my-wordpress" has been upgraded. Happy Helming!
NAME: my-wordpress
LAST DEPLOYED: …
NAMESPACE: wordpress
STATUS: deployed
REVISION: 2
DESCRIPTION: Upgrade complete
…
```

Two parts of that command matter more than they look:

- **`--version 34.2.7` keeps the chart where it is.** Without `--version`, `helm upgrade` uses the newest chart in your local repository index, so a values change can quietly become a chart upgrade too. Change one thing at a time; moving to a new version is the [next page](upgrading-versions.md).
- **Both files are passed again.** As the [CLI page](values-cli.md#upgrading-which-values-survive) showed, an upgrade with any `-f` or `--set` starts from the chart's defaults plus only what you pass now. Leave out `wordpress.yaml`, and the NodePort and the blog name go back to their defaults, and the chart no longer knows about your Secret.

> **Not sure what an upgrade will change?** Add `--dry-run=server` to render it against the cluster without applying anything. The [helm-diff](https://github.com/databus23/helm-diff) plugin goes further: `helm diff upgrade` with the same arguments prints a line-by-line diff of the objects that would change.

### See it in the cluster

The chart now creates a HorizontalPodAutoscaler, and its Deployment no longer sets `replicas` (the chart leaves that out when `autoscaling.enabled` is true, so the HPA alone decides):

```bash
kubectl get hpa
```

```text
NAME           REFERENCE                 TARGETS                                     MINPODS   MAXPODS   REPLICAS   AGE
my-wordpress   Deployment/my-wordpress   memory: <unknown>/50%, cpu: <unknown>/50%   2         10        2          2m
```

`<unknown>` means the cluster has no metrics-server, and a kubeadm cluster doesn't come with one. The HPA still enforces `minReplicas`, so you get 2 Pods; it just can't scale on load. With a metrics-server, which k3s ships, you see real numbers such as `memory: 41%/50%, cpu: 1%/50%`, and the HPA adds Pods, up to 10, when either goes above its target. The 50% memory target is tight for WordPress on the chart's default `micro` resources; if it keeps scaling up, add `targetMemory: 80` under `autoscaling:` and upgrade again.

```bash
kubectl get pods
```

```text
NAME                            READY   STATUS    RESTARTS   AGE
my-wordpress-5d8c7f9b6d-x2k4p   1/1     Running   0          12m
my-wordpress-5d8c7f9b6d-r7m2q   1/1     Running   0          2m
my-wordpress-mariadb-0          1/1     Running   0          12m
```

Three Pods became two, but not directly. With `replicas` gone from the Deployment, Kubernetes fell back to its default of 1 and stopped two Pods; seconds later the HPA raised the count to its minimum of 2, which added a new one. The remaining Pod kept running throughout: the upgrade didn't touch the Pod template, so there was nothing to roll out. A change that does touch the template, like a new image or new resource requests, replaces the Pods one by one instead. Add `-w` to `kubectl get pods` to watch that happen.

> **Watch out for that dip in production.** Until the new Pod is ready, often around a minute, one Pod takes all the traffic. Switch a busy app to an autoscaler at a quiet time, or turn autoscaling on from the first install.

Finally, check that the upgrade kept everything else. The site still answers on NodePort 30080 (`http://<YOUR_VM_IP>:30080`, or [through SSH](installing-wordpress.md#open-the-site) if a firewall blocks the port), with *My Helm Blog* as its title: the values from `wordpress.yaml` came through because the command passed it again.

### What the upgrade recorded

Each upgrade is a new revision, and Helm keeps the old ones:

```bash
helm history my-wordpress
```

```text
REVISION  STATUS      CHART             APP VERSION  DESCRIPTION
1         superseded  wordpress-34.2.7  7.1.4        Install complete
2         deployed    wordpress-34.2.7  7.1.4        Upgrade complete
```

`deployed` is the revision running now; `superseded` means an older one, replaced by a later upgrade. (`helm history` also has an `UPDATED` column, left out here.)

`helm get values` shows the current revision's values. Add `--revision` for any other:

```bash
helm get values my-wordpress --revision 1
```

To see exactly what an upgrade changed, you don't have to compare the two by eye. Let `diff` do it, with revision 1 on the left and the current one on the right:

```bash
diff -u <(helm get values my-wordpress --revision 1) <(helm get values my-wordpress)
```

```diff
--- /dev/fd/63  …
+++ /dev/fd/62  …
@@ -1,4 +1,8 @@
 USER-SUPPLIED VALUES:
+autoscaling:
+  enabled: true
+  maxReplicas: 10
+  minReplicas: 2
 existingSecret: custom-wordpress-credentials
 mariadb:
   auth:
```

`-u` prints the same format as `git diff`: `+` lines are new in the current revision, `-` lines are gone, and the rest is context. The upgrade added `autoscaling` and changed nothing else. (`<( … )` hands a command's output to `diff` as if it were a file, which is why the names are `/dev/fd/…`.)

The same works for the rendered objects, with `helm get manifest --revision`. When an upgrade misbehaves, this is the first thing to look at: what's different from the revision that worked.

### Where revisions are kept

Each revision is a Secret in the release's namespace, as the [architecture page](../helm-intro/architecture.md#where-releases-are-stored) showed:

```bash
kubectl get secrets -l owner=helm,name=my-wordpress
```

```text
NAME                                 TYPE                 DATA   AGE
sh.helm.release.v1.my-wordpress.v1   helm.sh/release.v1   1      12m
sh.helm.release.v1.my-wordpress.v2   helm.sh/release.v1   1      2m
```

`v1` was written by the install, `v2` by the upgrade. Each holds that revision's values and its full rendered manifest, so a release you upgrade every day would grow without limit. `helm upgrade` keeps **10 revisions** by default and deletes the oldest beyond that. Change the limit by adding `--history-max 5` to an upgrade, or for every command with the `HELM_MAX_HISTORY` environment variable; `0` means no limit. Keep enough to roll back to a revision from before the last few changes; the [rollback page](rollbacks.md) uses them.

### What about `--reuse-values`?

Many guides write this upgrade differently: only the new file, plus `--reuse-values`. **Don't run this one**; it would add a revision, and the next pages count on two:

```text
helm upgrade my-wordpress bitnami/wordpress --version 34.2.7 \
  --reuse-values -f examples/helm-fundamentals/wordpress-autoscale.yaml
```

It works: Helm merges the new file on top of the values stored in the current revision. The catch is that the release's values become the sum of every upgrade ever run, and no file contains them:

- **Keys you stop passing never go away.** Had an earlier revision used `wordpress-scale.yaml`, its `resourcesPreset: small` would still apply, and nothing on the command line would say so.
- **Removing a key takes a special value.** Deleting `autoscaling` from your file doesn't turn it off. You need `--set autoscaling.enabled=false`, or `--set autoscaling=null` to go back to the chart's default.
- **Chart defaults are frozen.** Helm also keeps the *old* chart's defaults, so a chart upgrade misses the new ones. That's the [next page's](upgrading-versions.md) problem, and `--reset-then-reuse-values` is the flag for it.

`--reuse-values` is fine for a quick change by hand. For anything you'll keep, pass the full set of files every time: the command then says exactly what the release contains.

> **Do you need it to keep the database passwords?** That's the usual reason given for `--reuse-values`. Not here: they're in your own Secret, which no upgrade touches, and `wordpress.yaml` names it every time.

### Keep the release

Leave the release running: the next pages upgrade it to a new chart version and roll it back.

---

[← Setting Values via Files](values-files.md) · [↑ Contents](../../README.md) · [Upgrading Releases: Setting New Chart Versions →](upgrading-versions.md)
