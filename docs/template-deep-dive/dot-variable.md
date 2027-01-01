# Understanding the Dot

> `.` is the data a template is working on right now. It starts as the top-level object, and `range` and `with` move it to something smaller. `$` never moves, so it always gets you back to the top.

---

On [Using range to Iterate over Lists](range-lists.md#inside-range-the-dot-moves), the Service template broke as soon as it moved inside a `range`. The fix was to pass `$` to `include` instead of `.`, with a promise to explain later. This page keeps that promise. You'll print the dot from different places in the sandbox chart and see what it holds. The chart is in [`examples/template-deep-dive/range-dictionaries/templating-deep-dive/`](../../examples/template-deep-dive/range-dictionaries/templating-deep-dive/), as the previous page left it, and this page changes it only temporarily.

### Printing the dot inside `range`

The easiest way to see what `.` holds is to print it. Use a YAML comment, so the result shows up in the output without breaking the manifest. In `service.yaml`, add a line right after the `---` inside the loop:

```yaml
{{- range $key, $svc := .Values.services }}
---
# dot: {{ . }}
apiVersion: v1
```

It's a YAML comment (`#`), not a template comment (`{{/* */}}`), on purpose. The template still runs `{{ . }}`, and YAML ignores the line that results. Render, and pick out the comment lines:

```bash
cd ~/charts/templating-deep-dive
helm template my-release . --show-only templates/service.yaml | grep '^# dot'
```

```text
# dot: map[nodePort:30007 port:80 type:NodePort]
# dot: map[port:80 type:ClusterIP]
```

Inside the loop, `.` is the current entry's **value**: first `external`'s settings, then `internal`'s. That's Go's text form of a map, the same form you saw for `dict` on [Template Functions and Pipelines](template-functions-pipelines.md#building-a-dictionary). The dot is the same thing as `$svc`. Over a list, it would be the current item.

> **A readable dump.** Go's `map[…]` form gets hard to read once maps nest. `{{ . | toJson }}` prints the same data as JSON on a single line, which stays inside the comment: `# dot: {"nodePort":30007,"port":80,"type":"NodePort"}`. Use it when you're debugging a template. Remove it before you commit.

### Printing the dot at the top level

Now print it where nothing has moved it. Add the same comment as the first line of `deployment.yaml`, which has no `range`:

```yaml
# dot: {{ . }}
apiVersion: apps/v1
```

```bash
helm template my-release . --show-only templates/deployment.yaml | grep '^# dot'
```

```text
# dot: map[Capabilities:… Chart:… Files:… Release:map[IsInstall:true IsUpgrade:false Name:my-release Namespace:default Revision:1 Service:Helm] Subcharts:map[] Template:… Values:map[containerPorts:map[http:80] customName: image:map[name:nginx tag:] replicaCount:1 services:map[…]]]
```

That's one very long line, shortened here with `…`. Look at its top-level keys. `Values`, `Release` and `Chart` are the objects you've been reading all along, next to `Capabilities`, `Files`, `Subcharts` and `Template`. `Release` holds `Name`, `Namespace`, `IsInstall`, `Revision` and the rest.

This is what `.Release.Name` means. The first `.` is this whole map, and `.Release.Name` reads its `Release` key, then that map's `Name` key. Every expression you've written that starts with a dot, like `.Values.replicaCount` or `.Chart.Name`, starts from whatever `.` is at that point. At the top of a template file, it's this.

> **This prints every value, passwords included.** `Values` is part of the top-level object, so printing it shows whatever the chart was given. Don't paste such output into an issue or leave it in a CI log.

### `$` never moves

The dot changes inside a `range`. `$` doesn't: it's set once, at the start of the template, to the top-level object. Add a second comment line in the Service loop, printing `$`:

```yaml
---
# dot: {{ . }}
# dollar: {{ $ }}
```

```bash
helm template my-release . --show-only templates/service.yaml | grep '^# dollar'
```

```text
# dollar: map[Capabilities:… Chart:… Files:… Release:map[IsInstall:true IsUpgrade:false Name:my-release Namespace:default Revision:1 Service:Helm] …]
# dollar: map[Capabilities:… Chart:… Files:… Release:map[IsInstall:true IsUpgrade:false Name:my-release Namespace:default Revision:1 Service:Helm] …]
```

Inside the loop, `$` is the same top-level object that `.` was at the top of `deployment.yaml`. If you compare the full lines, only two details can differ: `Template` names the file being rendered, and `Capabilities` prints as a memory address, which means nothing here. Both passes through the loop print the same thing, while `.` changed from one pass to the next. That's why `$.Values.containerPorts.http` works inside the loop, and `.Values.containerPorts.http` doesn't.

### Why `include` needed `$`

Now the fix from the list page makes sense. `include "templating-deep-dive.fullname" .` passes whatever `.` is at that point, and inside the template body, `.` becomes that value. The `fullname` template reads `.Release.Name` and `.Chart.Name`:

| Called from | Passing `.` gives the template | `.Release.Name` |
|-------------|--------------------------------|-----------------|
| the top of `deployment.yaml` | the top-level object | `my-release` |
| inside the Service's `range` | `{port: 80, type: ClusterIP}` | nil pointer error |
| inside the Service's `range`, passing `$` | the top-level object | `my-release` |

The Deployment still passes `.`, and that's correct. It has no `range` or `with`, so its `.` is the top-level object everywhere in the file. Pass `.` where nothing has moved it, and `$` inside a block that has.

Why not write `$` everywhere, then? In an ordinary template file you can. `$.Values` works at the top level and inside every block, and some charts write `$` throughout their loops for that reason. Two things keep `.` the norm, though:

- **Inside a `define`, `$` isn't the top.** It's whatever `include` passed, as the table below shows. A helper that writes `$.Release.Name` only works when its caller passes the top-level object, exactly as with `.`.
- **Where nothing has moved the dot, `.` is shorter and conventional.** `helm create` and most public charts use `.` there, and save `$` for inside `range` and `with`.

> **Passing both the item and the top level.** Sometimes a helper needs the current item **and** the top-level object, say the Service's `type` plus `.Release.Name`. `include` takes only one value, so public charts bundle the two into a map with [`dict`](template-functions-pipelines.md#building-a-dictionary): `{{ include "templating-deep-dive.serviceName" (dict "root" $ "svc" $svc) }}`. Inside the helper, `.` is that map, so it reads `.root.Release.Name` and `.svc.type`. Bitnami's charts use it all the time, usually calling the top-level entry `context`, as in `(dict "value" .Values.x "context" $)`.

### Reading fields through the dot

If `.` is the current entry inside the loop, its fields can be read straight from it. `.type` is the entry's `type`, just as `.Values` is the top-level object's `Values`. These two lines are the same:

```yaml
  type: {{ $svc.type }}
  type: {{ .type }}
```

So the Service could use `.type`, `.port` and `.nodePort` and drop `$svc` entirely. It would still need `range $key, $svc` for the key, though. Both styles work, and you'll see both in public charts, especially plain `range .Values.something` followed by `.field`. But `$svc.type` says where the value comes from, and it keeps working if a `with` inside the loop moves the dot again. This chart keeps `$svc`.

When you read a template, a leading `.` doesn't always mean "from the top". `.type` and `.Values.type` are different things. Check which block you're in, and what that block set the dot to.

### What moves the dot

| Where you are | What `.` is | What `$` is |
|---------------|-------------|-------------|
| a template file, outside any block | the top-level object | the top-level object |
| inside `if` / `else` | unchanged | unchanged |
| inside `range` | the current item, or the current value of a map | the top-level object |
| inside `with` | the value `with` was given | the top-level object |
| inside the `else` of a `range` or `with` | unchanged | unchanged |
| inside a `define` | whatever `include` passed | whatever `include` passed |

Two rows need care. `if` reads the dot but never moves it. And inside a `define`, even `$` is only what the caller passed. That's why helpers like `fullname` must be called with the top-level object, passed as `.` or `$` depending on where the call is.

### Clean up

Remove the `# dot:` and `# dollar:` lines from `service.yaml` and `deployment.yaml`. The chart is back to the previous page's version.

The table mentions one block you haven't used yet: `with`, which moves the dot on purpose. The [next page](with-blocks.md) shows when that's useful.

---

[← Using range to Iterate over Dictionaries](range-dictionaries.md) · [↑ Contents](../../README.md) · [Using with Blocks →](with-blocks.md)
