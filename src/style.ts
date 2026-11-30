/**
 * Theme-aware styles: every color is derived from `currentColor`, so the panel follows the app's light/dark theme.
 */
export const css = /* css */ `
.ls-root {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 8px;
  min-height: 0;
  font-size: 13px;
  line-height: 1.35;
  --ls-online: color-mix(in srgb, #22c55e 78%, currentColor);
  --ls-online-soft: color-mix(in srgb, #22c55e 14%, transparent);
  --ls-online-line: color-mix(in srgb, #22c55e 55%, currentColor);
}

.ls-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px 6px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 10%, transparent);
}

.ls-title {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ls-count {
  min-width: 20px;
  padding: 1px 7px;
  border-radius: 999px;
  text-align: center;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, currentColor 10%, transparent);
  color: color-mix(in srgb, currentColor 75%, transparent);
}

.ls-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ls-section {
  padding: 8px 6px 2px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in srgb, currentColor 50%, transparent);
}

.ls-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 4px 5px 8px;
  border-radius: 6px;
  cursor: pointer;
  outline: none;
  transition: background-color 120ms ease;
}

.ls-row:hover {
  background: color-mix(in srgb, currentColor 7%, transparent);
}
.ls-row[data-kind="dev"] {
  background: var(--ls-online-soft);
  box-shadow: inset 3px 0 0 var(--ls-online-line);
}
.ls-row[data-kind="dev"]:hover {
  background: color-mix(in srgb, #22c55e 22%, transparent);
}

.ls-row:focus-visible {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 40%, transparent);
}

.ls-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.75;
}

.ls-dot[data-kind="dev"] {
  background: var(--ls-online);
  opacity: 1;
  box-shadow: 0 0 0 3px var(--ls-online-soft);
}

.ls-dot[data-kind="system"] {
  opacity: 0.3;
}

.ls-icon {
  flex: none;
  color: color-mix(in srgb, currentColor 60%, transparent);
}

.ls-row[data-kind="system"] .ls-icon,
.ls-row[data-kind="system"] .ls-name {
  color: color-mix(in srgb, currentColor 55%, transparent);
}

.ls-text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.ls-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ls-meta {
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: color-mix(in srgb, currentColor 45%, transparent);
}

.ls-port {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, currentColor 8%, transparent);
  color: color-mix(in srgb, currentColor 65%, transparent);
}

.ls-row[data-kind="dev"] .ls-port {
  background: var(--ls-online-soft);
  color: var(--ls-online);
}

.ls-open {
  flex: none;
  opacity: 0.55;
  transition: opacity 120ms ease;
}

.ls-row:hover .ls-open,
.ls-row:focus-within .ls-open {
  opacity: 1;
}

.ls-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 18px 8px;
  text-align: center;
  font-size: 12px;
  color: color-mix(in srgb, currentColor 55%, transparent);
}

.ls-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px;
  border-radius: 6px;
  font-size: 12px;
  word-break: break-word;
  background: color-mix(in srgb, currentColor 6%, transparent);
  border: 1px solid color-mix(in srgb, currentColor 15%, transparent);
}

.ls-more {
  display: flex;
  justify-content: center;
  padding-top: 4px;
  border-top: 1px solid color-mix(in srgb, currentColor 8%, transparent);
}
.ls-auto {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 4px 2px;
}
.ls-auto-hint {
  font-size: 11px;
  color: color-mix(in srgb, currentColor 48%, transparent);
}
.ls-online-tag {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  line-height: 1.2;
  color: var(--ls-online);
  background: var(--ls-online-soft);
  border: 1px solid var(--ls-online-line);
}
`
