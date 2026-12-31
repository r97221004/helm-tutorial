# Rollbacks in Helm

> `helm rollback <release> <revision>` puts a release back to an earlier revision by applying that revision's stored manifest as a new revision. It restores what Helm manages, and nothing else: data, controller-made objects and `latest` images stay as they are.

---

The [previous page](upgrading-versions.md) left WordPress at revision 3, on chart 34.2.16. Upgrades don't always go well. A typo in a value, a chart change you didn't expect, an image that doesn't start. This page breaks an upgrade on purpose, sees what Helm and Kubernetes each make of it, and rolls it back.

### Break an upgrade

The quickest way to break WordPress is an image that doesn't exist. The chart reads the tag from `image.tag`, so set it to a tag no registry has. Pass it with `--set` instead of editing a values file, so the mistake stays out of the files you'll reuse:

```bash
helm upgrade my-wordpress bitnami/wordpress --version 34.2.16 \
  -f examples/helm-fundamentals/wordpress.yaml \
  -f examples/helm-fundamentals/wordpress-autoscale.yaml \
  --set image.tag=non-existent
```

```text
Release "my-wordpress" has been upgraded. Happy Helming!
NAME: my-wordpress
LAST DEPLOYED: …
NAMESPACE: wordpress
STATUS: deployed
REVISION: 4
DESCRIPTION: Upgrade complete
…
⚠ SECURITY WARNING: Original containers have been substituted. …

Substituted images detected:
  - registry-1.docker.io/bitnami/wordpress:non-existent

⚠ WARNING: Original containers have been retagged. …

Retagged images:
  - registry-1.docker.io/bitnami/wordpress:non-existent
```

Helm says the upgrade succeeded. The chart's notes do warn that the image differs from the one it was built for, but a warning is all it is. Bitnami's charts check images when they render, and only *replacing* the image (another registry or repository) is an error; a different tag of the same image is allowed.

### What Kubernetes makes of it

```bash
kubectl get pods
```

```text
NAME                            READY   STATUS                  RESTARTS   AGE
my-wordpress-6c8d5b7f9a-zq4xv   0/1     Init:ImagePullBackOff   0          1m
my-wordpress-7b9f6c4d8e-k5n2w   1/1     Running                 0          20m
my-wordpress-7b9f6c4d8e-p8h4t   1/1     Running                 0          19m
my-wordpress-mariadb-0          1/1     Running                 0          19m
```

The new Pod can't pull its image. The status switches between `Init:ErrImagePull` (a pull just failed) and `Init:ImagePullBackOff` (waiting before the next try). `Init:` means the Pod is stuck on its init container, which uses the same image and runs first. `kubectl describe pod` on it says why, at the bottom under Events:

```bash
kubectl describe pod my-wordpress-6c8d5b7f9a-zq4xv     # use your Pod's name
```

```text
  Warning  Failed   …  kubelet  Failed to pull image "registry-1.docker.io/bitnami/wordpress:non-existent": … not found
  Warning  Failed   …  kubelet  Error: ErrImagePull
  Normal   BackOff  …  kubelet  Back-off pulling image "registry-1.docker.io/bitnami/wordpress:non-existent"
  Warning  Failed   …  kubelet  Error: ImagePullBackOff
```

Look at the other two WordPress Pods: same hash as after the previous page, 20 minutes old. They're still serving the site. That's the Deployment's rolling update protecting you, not Helm. By default, two settings limit how far a rollout may go before the new Pods are ready:

| Setting | Default | 2 replicas | 4 replicas |
|---------|---------|------------|------------|
| `maxSurge`: extra Pods allowed | 25%, rounded up | 1 | 1 |
| `maxUnavailable`: Pods that may be missing | 25%, rounded down | 0 | 1 |
| Old Pods still serving when the new ones never start | | 2 of 2 | 3 of 4 |

With two replicas, no old Pod stops until a new one is ready, and here the new one never will be. The rollout is stuck, not down. With four, one old Pod is stopped right away: the site still serves, but with less capacity.

Now ask Helm:

```bash
helm history my-wordpress
```

```text
REVISION  STATUS      CHART              APP VERSION  DESCRIPTION
1         superseded  wordpress-34.2.7   7.1.4        Install complete
2         superseded  wordpress-34.2.7   7.1.4        Upgrade complete
3         superseded  wordpress-34.2.16  7.2.0        Upgrade complete
4         deployed    wordpress-34.2.16  7.2.0        Upgrade complete
```

Revision 4 is `deployed`, the status of a working release. By default `helm upgrade` sends the objects to the API server and stops there; it never checks whether the Pods start. So `deployed` means "Kubernetes accepted the YAML", not "the app works". The [next page](upgrade-flags.md) makes Helm wait and judge.

### Roll back

Go back to the last revision that worked, here 3. First check what that would change, by comparing the current manifest with revision 3's:

```bash
diff <(helm get manifest my-wordpress) <(helm get manifest my-wordpress --revision 3)
```

```text
408c408
<           image: registry-1.docker.io/bitnami/wordpress:non-existent
---
>           image: registry-1.docker.io/bitnami/wordpress:latest
470c470
<           image: registry-1.docker.io/bitnami/wordpress:non-existent
---
>           image: registry-1.docker.io/bitnami/wordpress:latest
```

`<` lines are what runs now, `>` lines are what you'd get back; your line numbers may differ. The image shows up twice because the Deployment uses it for an init container as well as for WordPress itself.

> **`--dry-run` isn't a preview here.** `helm rollback` has the flag, but it doesn't show the changes; it only prints the usual success message. Use the diff.

That's the change you want, so roll back, naming the release and the revision:

```bash
helm rollback my-wordpress 3
```

```text
Rollback was a success! Happy Helming!
```

```bash
kubectl get pods
```

```text
NAME                            READY   STATUS    RESTARTS   AGE
my-wordpress-7b9f6c4d8e-k5n2w   1/1     Running   0          22m
my-wordpress-7b9f6c4d8e-p8h4t   1/1     Running   0          21m
my-wordpress-mariadb-0          1/1     Running   0          21m
```

The broken Pod is gone, and the two good ones were never touched: revision 3's Pod template is the one they already run, so the Deployment only had to scale the broken ReplicaSet down to zero.

That was checked by hand, though. Like `helm upgrade`, `helm rollback` by default only sends the YAML and reports success; it doesn't wait for the Pods. Add `--wait` to make it wait until they're ready; the [next page](upgrade-flags.md) covers waiting in detail.

If the chart defines `pre-rollback` or `post-rollback` hooks, such as a Job that runs before or after the change, the rollback runs those too. `--no-hooks` skips them.

### A rollback is a new revision

```bash
helm history my-wordpress
```

```text
REVISION  STATUS      CHART              APP VERSION  DESCRIPTION
1         superseded  wordpress-34.2.7   7.1.4        Install complete
2         superseded  wordpress-34.2.7   7.1.4        Upgrade complete
3         superseded  wordpress-34.2.16  7.2.0        Upgrade complete
4         superseded  wordpress-34.2.16  7.2.0        Upgrade complete
5         deployed    wordpress-34.2.16  7.2.0        Rollback to 3
```

Helm doesn't delete revision 4 or move back to 3. It copies revision 3's chart, values and manifest into a new revision 5, and applies that. The record of the failed upgrade stays, and you could even roll "forward" to 4 again. It doesn't stay forever: Helm keeps the [last 10 revisions](upgrading-values.md#where-revisions-are-kept) by default, a rollback counts as one, and you can't roll back to a revision that has been deleted.

Revision 5's values are revision 3's, without the bad tag:

```bash
helm get values my-wordpress | grep -c 'non-existent'
```

```text
0
```

Each revision is still one Secret, so there are now five:

```bash
kubectl get secrets -l owner=helm,name=my-wordpress
```

```text
NAME                                 TYPE                 DATA   AGE
sh.helm.release.v1.my-wordpress.v1   helm.sh/release.v1   1      45m
sh.helm.release.v1.my-wordpress.v2   helm.sh/release.v1   1      35m
sh.helm.release.v1.my-wordpress.v3   helm.sh/release.v1   1      22m
sh.helm.release.v1.my-wordpress.v4   helm.sh/release.v1   1      4m
sh.helm.release.v1.my-wordpress.v5   helm.sh/release.v1   1      1m
```

> **Always pass the revision number.** Without one, `helm rollback my-wordpress` goes to the *previous* revision, current minus one. Right after the bad upgrade that's 3, which is what you want. Run it again now, and "previous" is 4: you'd roll back to the broken one.

### What a rollback doesn't undo

`helm rollback` makes the cluster match the target revision's manifest: objects in it are restored, and objects that only the newer revision had are deleted. Anything outside that manifest is outside Helm's reach:

| | Restored by `helm rollback`? |
|-|------------------------------|
| Objects in the chart's manifest (Deployment, Service, ConfigMap…) | yes, to the target revision's YAML |
| Objects only the newer revision created | yes, deleted, unless annotated `helm.sh/resource-policy: keep` |
| The release's values | yes, the target revision's |
| ReplicaSets and Pods made by a Deployment | not directly: the Deployment adjusts them to the restored template, and keeps the old ReplicaSets (see below) |
| PVCs made by a StatefulSet | no, as the [uninstall page](uninstalling.md) found |
| Data in volumes and databases | no; a migration the new version ran stays run |
| An image behind a moving tag like `latest` | no; the YAML is restored, not the image, as the [install page](installing-wordpress.md) warned |
| Your values file in Git | no |

**ReplicaSets.** Each WordPress Pod template so far left one behind:

```bash
kubectl get replicasets
```

```text
NAME                              DESIRED   CURRENT   READY   AGE
my-wordpress-5d8c7f9b6d           0         0         0       45m
my-wordpress-6c8d5b7f9a           0         0         0       4m
my-wordpress-7b9f6c4d8e           2         2         2       22m
```

The two with `0` aren't leftovers of the rollback. The Deployment keeps old ReplicaSets on purpose, scaled to zero, as its own rollout history; that's what `kubectl rollout undo` uses. It keeps 10 by default (`revisionHistoryLimit`) and deletes older ones itself. You can delete them with `kubectl delete replicaset`, but there's no need to.

> **Don't mix `kubectl rollout undo` with Helm.** It changes the Deployment behind Helm's back: `helm history` still shows the old revision as deployed, and the next `helm upgrade` overwrites the change. For a Helm release, roll back with Helm.

**Your values file.** Here the bad value came from `--set`, so the files are still good and the next upgrade with them is safe. Had it been in `wordpress.yaml`, the rollback would fix the cluster but not the file, and the next upgrade would break the release again. Fix the file too, for example with `git revert`.

### When to roll back

Rollback is the fast way back to a state you know worked, while you find out what went wrong. Check what changed with the [revision diff](upgrading-values.md#what-the-upgrade-recorded), fix the cause, then upgrade again. Two cases where rolling back isn't enough:

- **The new version changed data.** A chart upgrade that migrated the database can't be undone by restoring YAML; the old version may not even start on the migrated data. That's why the [previous page](upgrading-versions.md#read-the-version-number) says to back up before a major upgrade.
- **The failure was outside the chart.** A full node, a missing Secret, a registry outage: rolling back changes nothing, because the old revision depends on the same things.

The broken upgrade above was easy to spot because we caused it. In a pipeline nobody watches the Pods. The [next page](upgrade-flags.md) makes Helm wait for the release to become ready and roll back on its own if it doesn't.

---

[← Upgrading Releases: Setting New Chart Versions](upgrading-versions.md) · [↑ Contents](../../README.md) · [Upgrading Releases: Useful CLI Flags →](upgrade-flags.md)
