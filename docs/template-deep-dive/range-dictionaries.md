# Using range to Iterate over Dictionaries

> Over a map, `range $key, $value := .Values.map` gives each entry's key instead of an index, and Go templates visit keys in sorted order. Keys used in names stay the same however the entries are ordered or added, so the objects built from them stay stable too.

---

The [previous page](range-lists.md) built Services from a list and named them by index. That made the names depend on the list's order. Swap two items or delete the first, and existing Services change type or get deleted and recreated. For Services that's a nuisance. For objects that are slow to create or hold data, it can do real damage. This page switches `services` to a map, where each entry carries its own name.

### From a list to a map

In `values.yaml`, replace the list with a map. Each key names one Service, and its value has the same fields as before:

```yaml
## NGINX Services, keyed by name; set services to null to create none
## @param services Map of Services. Each key becomes part of the Service's name; each value has the fields below
## @param services.<name>.type Type of the Service in front of the NGINX Pods
## @param services.<name>.port Port the Service receives requests on
## @param services.<name>.nodePort Fixed node port when type is NodePort or LoadBalancer; leave it out to let Kubernetes pick one
services:
  internal:
    type: ClusterIP
    port: 80
  external:
    type: NodePort
    port: 80
    nodePort: 30007
```

Pick keys that say what each Service is for. They'll appear in the Service names, so they must be valid in a Kubernetes name: lowercase letters, digits and dashes. `internal` and `external` read better than `svc1` and `svc2`, and better than an index.

Like the move from `service` to `services`, this changes the values' structure. A real chart would treat it as another [breaking change](range-lists.md#from-one-service-to-a-list). The finished files are in [`examples/template-deep-dive/range-dictionaries/templating-deep-dive/`](../../examples/template-deep-dive/range-dictionaries/templating-deep-dive/).

### The Deployment doesn't change

The Deployment's test, `{{- if .Values.services }}`, needs no edit. An empty map counts as false, just like an empty list or a missing key, so the test works for maps too.

The `len` version from the previous page would keep working too: `len` measures maps as well as lists, and an empty list and an empty map both have length 0. If you use it, though, make the fallback match the new type, so readers aren't misled. `dict` with no arguments gives an empty map:

```yaml
{{- if gt (.Values.services | default dict | len) 1 }}
```

For a map, `len` returns the number of keys.

### Looping over a map

`range` over a map works like `range` over a list. The first variable holds the **key** instead of an index, and the second holds the value. In `service.yaml`, rename `$idx` to `$key` and use it in the name:

```yaml
{{- range $key, $svc := .Values.services }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ include "templating-deep-dive.fullname" $ }}-svc-{{ $key }}
```

Nothing else changes. `$svc` is still the Service's settings, so `$svc.type`, `$svc.port` and `$svc.nodePort` read the same fields as before. `.` still moves, so the `$` from the previous page stays. Render:

```bash
cd ~/charts/templating-deep-dive
helm template my-release . --show-only templates/service.yaml | grep -E '^  name:|type:'
```

```text
  name: my-release-templating-deep-dive-svc-external
  type: NodePort
  name: my-release-templating-deep-dive-svc-internal
  type: ClusterIP
```

`external` comes first, although `values.yaml` lists `internal` first. Go templates always visit a map's keys in **sorted** order. A YAML map has no order of its own anyway: two files with the same keys in a different order hold the same data.

The other two `range` forms work on maps too. `range $svc := .Values.services` and plain `range .Values.services` give you only the values, as `$svc` or as `.`. Use the two-variable form whenever you need the key.

### Order no longer matters

Swap the two entries in `values.yaml`, so `external` comes first, and render again:

```text
  name: my-release-templating-deep-dive-svc-external
  type: NodePort
  name: my-release-templating-deep-dive-svc-internal
  type: ClusterIP
```

Identical. Each name is tied to its key, and the key is tied to its settings. Compare the two approaches when the values change:

| Change in `values.yaml` | List, named by index | Map, named by key |
|-------------------------|----------------------|-------------------|
| Reorder the entries | `-svc-0` and `-svc-1` swap types | nothing changes |
| Remove the first entry | the second becomes `-svc-0`, `-svc-1` is deleted | only the removed Service is deleted |
| Add an entry | appended at the end, or shifts everything after it | one new Service, the rest untouched |

The order of the generated objects might shift when keys are added, since they're sorted. That doesn't matter. What matters is that the same name always gets the same settings. `helm upgrade` then only touches the Services whose entries actually changed.

### Maps are easier to override

There's a second reason charts prefer maps for collections like this. Helm **merges** maps from different values sources key by key, but it **replaces** lists whole.

Say a user wants to change only the node port. With the map, one `--set` does it:

```bash
helm template my-release . --set services.external.nodePort=30008 \
  --show-only templates/service.yaml | grep nodePort
```

```text
      nodePort: 30008
```

`internal` and the rest of `external` come from `values.yaml` as before. A values file works the same way: one that sets `services.extra` adds a third Service and keeps the default two. To remove a default entry, set it to `null`, as in `--set services.internal=null`, and Helm deletes the key.

With the list, any user values file that sets `services` replaces the whole default list. To change one field, the user has to copy every item. `--set 'services[1].nodePort=30008'` doesn't help either. It builds a new list that replaces the default one, with nothing at index 0 and only a `nodePort` at index 1. The template can't read `type` from the empty item, so rendering fails with a nil pointer error. [Setting Values via the CLI](../helm-fundamentals/values-cli.md#--set-syntax) has the `--set` syntax for list items.

Merging has a catch, though: an empty map removes nothing. A user values file with `services: {}` is merged with the defaults, which adds no keys and deletes none, so both default Services are still there. To switch all of them off, delete the whole key with `services: null`, or `--set services=null`. With the key gone, the Deployment's `if` is false and the `range` runs zero times.

Merging also means a misspelled key isn't an error. `--set services.externl.nodePort=30008` leaves `external` as it was and adds a third Service, `…-svc-externl`, with an empty `type` and `port`. If an override seems to do nothing, check the rendered names first.

### The whole file

```yaml
{{- range $key, $svc := .Values.services }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ include "templating-deep-dive.fullname" $ }}-svc-{{ $key }}
  labels:
    {{- include "templating-deep-dive.labels" $ | nindent 4 }}
spec:
  type: {{ $svc.type }}
  selector:
    {{- include "templating-deep-dive.selectorLabels" $ | nindent 4 }}
  ports:
    - protocol: TCP
      port: {{ $svc.port }}
      targetPort: {{ $.Values.containerPorts.http }}
      {{- if and (eq $svc.type "NodePort" "LoadBalancer") $svc.nodePort }}
      nodePort: {{ $svc.nodePort }}
      {{- end }}
{{- end }}
```

The `range` pages side by side:

| | Over a list | Over a map |
|---|---|---|
| Two variables | `range $index, $item := …` | `range $key, $value := …` |
| Order | the list's order | keys sorted |
| Good for names | no: the index shifts | yes: the key is stable |
| Overriding one entry | replaces the whole list | merges key by key |
| Empty test | `if .Values.x` | `if .Values.x` |

Lists still have their place, wherever order is the point and nothing is named after the position, like a container's `args`. For a set of named things, use a map.

The [next page](dot-variable.md) looks at the `.` itself: what it points to, which blocks move it, and when to reach for `$`.

---

[← Using range to Iterate over Lists](range-lists.md) · [↑ Contents](../../README.md) · [Understanding the Dot →](dot-variable.md)
