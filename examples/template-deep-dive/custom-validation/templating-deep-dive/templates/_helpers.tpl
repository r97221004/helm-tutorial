{{- define "templating-deep-dive.fullname" -}}
{{- $defaultName := printf "%s-%s" .Release.Name .Chart.Name }}
{{- .Values.customName | default $defaultName | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "templating-deep-dive.selectorLabels" -}}
app: {{ .Chart.Name }}
release: {{ .Release.Name | quote }}
{{- end }}

{{- define "templating-deep-dive.labels" -}}
{{ include "templating-deep-dive.selectorLabels" . }}
chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}

{{/*
Fails unless the port, passed as the context (integer or string), is between 1 and 65535.
Returns the port, so it can be used inline.
*/}}
{{- define "templating-deep-dive.validators.portRange" -}}
{{- $port := int . }}
{{- if or (lt $port 1) (gt $port 65535) }}
{{- fail (printf "Ports must be between 1 and 65535, got %v" .) }}
{{- end }}
{{- . }}
{{- end }}

{{/*
Fails unless the Service entry, passed as the context, has a valid port and a supported type.
Prints nothing.
*/}}
{{- define "templating-deep-dive.validators.service" -}}
{{- /* Port validation */}}
{{- $_ := include "templating-deep-dive.validators.portRange" .port }}
{{- /* Service type validation */}}
{{- $allowedSvcTypes := list "ClusterIP" "NodePort" "LoadBalancer" }}
{{- if not (has .type $allowedSvcTypes) }}
{{- fail (printf "Invalid service type %q. Supported values: %s" (.type | default "") (join ", " $allowedSvcTypes)) }}
{{- end }}
{{- end }}
