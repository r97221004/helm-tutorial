# Upgrading Releases: Useful CLI Flags

> By default `helm upgrade` reports success as soon as Kubernetes accepts the YAML. `--wait` makes it wait for the release to become ready, `--timeout` limits the wait, and `--rollback-on-failure` (formerly `--atomic`) rolls back on its own when the wait fails.

---

The [previous page](rollbacks.md) broke an upgrade with an image that doesn't exist, and Helm called the result `deployed`. Someone had to look at the Pods, notice, and roll back by hand. In a CI pipeline nobody looks. This page makes Helm do all three: wait, judge, and roll back.

### Helm 4 renamed two flags

Older guides, and the course this tutorial follows, use names that Helm 4 renamed:

| Helm 3 | Helm 4 | What it does |
|--------|--------|--------------|
| `--atomic` | `--rollback-on-failure` | wait for the release, and roll back if it fails |
| `--force` | `--force-replace` | overwrite each object whole (a `PUT`) instead of patching what changed |

The old names still work in Helm 4, with a warning:

```text
Flag --atomic has been deprecated, use --rollback-on-failure instead
```

"Atomic" borrows from databases, where a transaction either fully succeeds or leaves nothing behind. What Helm does is narrower: it waits, and rolls back if the wait fails. The new name says exactly that. Check your version with `helm version`: `v3` takes only `--atomic`, `v4` takes either. This page uses the Helm 4 names.

### `--wait` and `--timeout`

`--wait` makes Helm watch the objects it just applied until they're ready: Deployments with all their Pods updated and ready, StatefulSets rolled out, Jobs from hooks finished. Only then does it mark the revision `deployed`. If they aren't ready within `--timeout` (default **5 minutes**), the revision is marked `failed` and the command exits with an error, which fails a CI job.

In Helm 4, `--wait` also takes a strategy:

| `--wait` value | Waits for |
|----------------|-----------|
| *(flag left out)*, same as `hookOnly` | only the chart's hooks, never the app's objects; the behavior the previous page saw |
| `--wait` alone, same as `watcher` | every object to be ready, as Kubernetes reports it |
| `legacy` | every object, using Helm 3's checks |

Jobs are the exception. `--wait` waits for hook Jobs to finish, but an ordinary Job in the chart only has to start. Add `--wait-for-jobs` to wait until those complete too.

> **LoadBalancer Services and `legacy`.** Helm 3's checks, kept as `--wait=legacy`, count a `LoadBalancer` Service as ready only once it has an external IP. On a cluster with no load balancer it never gets one, and the wait always times out; that's why older guides switch the Service to NodePort before using `--atomic`. Helm 4's default `watcher` only needs the Service's cluster IP, so it doesn't hang there.

`--wait` alone only *reports* the failure. The broken Pod stays, the old revision keeps serving, and the release's latest revision is `failed` until you roll back or upgrade again.

### `--rollback-on-failure`

`--rollback-on-failure` adds the next step: when the upgrade fails, Helm rolls back on its own. It turns on `--wait` by itself, since there's nothing to judge without it.

Repeat the broken upgrade from the previous page, with the flags this time. The release is at revision 5:

```bash
helm upgrade my-wordpress bitnami/wordpress --version 34.2.16 \
  -f examples/helm-fundamentals/wordpress.yaml \
  -f examples/helm-fundamentals/wordpress-autoscale.yaml \
  --set image.tag=non-existent \
  --rollback-on-failure \
  --cleanup-on-fail \
  --timeout 2m \
  --debug
```

| Flag | Why it's here |
|------|---------------|
| `--set image.tag=non-existent` | the deliberate mistake; `--set` beats the files, so this tag wins |
| `--rollback-on-failure` | wait, and roll back if the release isn't ready in time |
| `--cleanup-on-fail` | delete objects this upgrade *created* if it fails (more below) |
| `--timeout 2m` | give up after 2 minutes instead of 5 |
| `--debug` | print what Helm is doing while it waits |

With `--debug`, Helm logs which objects changed and which didn't, then progress messages while it waits for the Deployment. Two minutes later:

```text
Error: UPGRADE FAILED: release my-wordpress failed, and has been rolled back due to rollback-on-failure being set: resource Deployment/wordpress/my-wordpress not ready. status: InProgress, message: …
context deadline exceeded
```

It names the object that wasn't ready, as kind/namespace/name, and `context deadline exceeded` means the timeout ran out. The command exits with an error, so a pipeline stops here.

> **The rollback waits too.** It uses the same wait and `--timeout` as the upgrade, so expect up to twice the timeout here: once for the upgrade, once for the rollback. `--timeout` limits each operation, not the whole command, so a chart with hooks can take longer still. Set your CI job's own time limit above that, or it may kill Helm in the middle of a rollback.

### What Helm recorded

```bash
helm history my-wordpress
```

```text
REVISION  STATUS      CHART              APP VERSION  DESCRIPTION
…
5         superseded  wordpress-34.2.16  7.2.0        Rollback to 3
6         failed      wordpress-34.2.16  7.2.0        Upgrade "my-wordpress" failed: …
7         deployed    wordpress-34.2.16  7.2.0        Rollback to 5
```

Two new revisions. Revision 6 is the failed upgrade, now honestly marked `failed`. Revision 7 is the automatic rollback, a copy of revision 5, exactly like a manual `helm rollback`. The failed revision is kept on purpose, so you can see what was tried:

```bash
helm get values my-wordpress --revision 6 | grep -A1 '^image:'
```

```text
image:
  tag: non-existent
```

There's the bug. Fix it, then upgrade again; the cluster is already back on revision 7's YAML in the meantime.

```bash
kubectl get pods
```

```text
NAME                            READY   STATUS    RESTARTS   AGE
my-wordpress-7b9f6c4d8e-k5n2w   1/1     Running   0          35m
my-wordpress-7b9f6c4d8e-p8h4t   1/1     Running   0          34m
my-wordpress-mariadb-0          1/1     Running   0          34m
```

The broken Pod is gone, and the two good ones kept serving throughout, for the same reason as on the previous page.

### Which revision it rolls back to

Helm chose revision 5 above because it was the newest one with the status `deployed` or `superseded`. That isn't quite "the newest one that worked". An upgrade run without `--wait` is marked `deployed` even when its Pods never start, like revision 4 on the [previous page](rollbacks.md#what-kubernetes-makes-of-it), and becomes `superseded` later.

So had you skipped the manual rollback and run this upgrade on top of revision 4, Helm would have rolled back to revision 4: the broken one. Statuses only mean something if every upgrade waits, so use `--wait` or `--rollback-on-failure` on all of them, not just the risky ones.

### What `--cleanup-on-fail` cleans

`--cleanup-on-fail` deletes the objects the failed upgrade **created**: ones that are in the new revision's manifest but weren't in the old one. Objects it only *changed* are left for the rollback to restore.

This upgrade created nothing new; it only changed the Deployment's image. So `--cleanup-on-fail` had nothing to do, and the broken ReplicaSet is still there, at zero:

```bash
kubectl get replicasets
```

```text
NAME                              DESIRED   CURRENT   READY   AGE
my-wordpress-5d8c7f9b6d           0         0         0       60m
my-wordpress-6c8d5b7f9a           0         0         0       20m
my-wordpress-7b9f6c4d8e           2         2         2       37m
```

Helm didn't create that ReplicaSet; the Deployment did, when its Pod template changed. As the [previous page](rollbacks.md#what-a-rollback-doesnt-undo) explained, it's the Deployment's rollout history, harmless at zero, and pruned by the Deployment itself after 10. The failed upgrade reused the same broken template as last time, so the Deployment even reused the same ReplicaSet.

Where `--cleanup-on-fail` matters is an upgrade that adds objects, like turning on `ingress.enabled` or `metrics.enabled`. With `--wait` alone, a failed upgrade would leave the new Ingress or metrics Service behind; `--cleanup-on-fail` removes it. With `--rollback-on-failure`, the rollback would remove it anyway, since it isn't in the old revision. Passing both costs nothing.

### A command for pipelines

Put together, an upgrade that can run unattended:

```bash
helm upgrade --install my-wordpress bitnami/wordpress --version 34.2.16 \
  -f examples/helm-fundamentals/wordpress.yaml \
  -f examples/helm-fundamentals/wordpress-autoscale.yaml \
  --namespace wordpress --create-namespace \
  --rollback-on-failure --cleanup-on-fail --timeout 10m
```

- `--namespace` says where the release lives. In this lab your kubectl context already points at `wordpress`; a CI runner's usually doesn't, and Helm would look in `default`. `--create-namespace` creates it on a first install.
- `--install` creates the release if it doesn't exist yet. On a failed first install, `--rollback-on-failure` uninstalls it, since there's no earlier revision to go back to.
- `--version` and every values file, as on the [values](upgrading-values.md#run-the-upgrade) and [versions](upgrading-versions.md#run-the-upgrade) pages.
- A timeout that fits the app. WordPress starts in a minute or two; a database with a long migration may need far more. Too short, and a slow but healthy upgrade gets rolled back.
- `--history-max` if the [default of 10 revisions](upgrading-values.md#where-revisions-are-kept) doesn't suit you.

To see what it would apply first, for example in a pull request, run the same command with `--dry-run=server --hide-secret` added. Unlike `helm rollback`, `helm upgrade` prints the rendered manifest in a dry run; `--hide-secret` keeps the chart's Secrets out of the CI log.

The passwords aren't in the command or in `wordpress.yaml`, which only names the Secret that holds them, `custom-wordpress-credentials`. Helm doesn't create that Secret, so before the first install in a new cluster, create the namespace and the Secret in it, as on the [values files page](values-files.md#create-the-secret).

> **`--rollback-on-failure` hides failures from the cluster, not from you.** The release looks healthy afterwards, so a failed deploy only shows in the pipeline's exit code and in `helm history`. Make sure a failed pipeline gets noticed.

`--force-replace`, the other renamed flag, is left out on purpose, because it rarely helps. It doesn't delete and recreate anything, so a change to an immutable field still fails. It also can't be combined with server-side apply, which Helm 4 uses for new installs: on those releases you'd have to add `--server-side=false`.

### Clean up

That's the end of Part 3. Remove WordPress and everything it left behind:

```bash
helm uninstall my-wordpress
kubectl delete pvc data-my-wordpress-mariadb-0
kubectl get pv                    # any Released volumes left? delete them with kubectl delete pv
kubectl config set-context --current --namespace=default
kubectl delete namespace wordpress
```

Switch the context back to `default` before deleting: it doesn't change on its own, and a later `helm install` would fail because the `wordpress` namespace no longer exists.

With the local-path storage from the [install page](installing-wordpress.md#before-you-start-storage), deleting a PVC deletes its volume too, so `kubectl get pv` should list nothing from WordPress. A storage class with a `Retain` reclaim policy keeps them as `Released`, and those you delete by hand. Deleting the namespace removes anything else left in it. The [cleanup page](cleaning-up.md#a-cleanup-checklist) has the full checklist.

[Part 4](../creating-charts/why-own-charts.md) stops using other people's charts and writes one.

---

[← Rollbacks in Helm](rollbacks.md) · [↑ Contents](../../README.md) · [Why Create Our Own Charts? →](../creating-charts/why-own-charts.md)
