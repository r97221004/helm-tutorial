# Upgrading Releases: Useful CLI Flags

> _TODO_

---

_TODO: 內容待補。_

### Clean up

When you're done with Part 3:

```bash
helm uninstall my-wordpress
kubectl delete pvc data-my-wordpress-mariadb-0
kubectl config set-context --current --namespace=default
kubectl delete namespace wordpress
```

The [cleanup page](cleaning-up.md#a-cleanup-checklist) has the full checklist.

---

[← A Note on the --atomic Flag](atomic-flag.md) · [↑ Contents](../../README.md) · [Why Create Our Own Charts? →](../creating-charts/why-own-charts.md)
