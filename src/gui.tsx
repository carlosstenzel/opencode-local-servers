import {
  Command,
  ComposerPill,
  type ComposerPillView,
  MenuItem,
  Panel,
  Plugin,
  Slot,
  Style,
  type SessionPanelMenuItem,
} from "@opencode/plugin/gui"
import { createEffect, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { LocalServers, type Server } from "./rpc"
import { css } from "./style"

export default Plugin.define({
  i18n: {
    en: {
      "servers.tab": "Servers",
      "servers.title": "Local servers",
      "servers.count": "{{count}} dev servers",
      "servers.label": "Servers: {{count}}",
      "servers.refresh": "Refresh",
      "servers.auto": "Auto refresh",
      "servers.auto.hint": "every 8s",
      "servers.open": "Open in browser",
      "servers.copy": "Copy URL",
      "servers.copied": "URL copied",
      "servers.copy.failed": "Could not copy URL",
      "servers.open.failed": "Could not open server",
      "servers.stop": "Stop server",
      "servers.stop.confirm": "Stop the server on port {{port}}?",
      "servers.stop.detail": "{{name}} · {{command}} · pid {{pid}}. Sends SIGTERM to this process.",
      "servers.stop.done": "Server stopped",
      "servers.stop.failed": "Could not stop server",
      "servers.openPanel": "Open servers panel",
      "servers.showAll": "Show all",
      "servers.showLess": "Show less",
      "servers.system": "Other ports",
      "servers.empty": "No local dev servers running.",
      "servers.emptyHint": "Start one (npm run dev, vite, next…) and refresh.",
      "servers.error": "Could not list servers",
      "servers.command.open": "Local servers: open panel",
      "servers.command.refresh": "Local servers: refresh",
      "servers.command.stop": "Local servers: stop a server",
    },
    pt: {
      "servers.tab": "Servidores",
      "servers.title": "Servidores locais",
      "servers.count": "{{count}} servidores dev",
      "servers.label": "Servidores: {{count}}",
      "servers.refresh": "Recarregar",
      "servers.auto": "Auto atualizar",
      "servers.auto.hint": "a cada 8s",
      "servers.open": "Abrir no navegador",
      "servers.copy": "Copiar URL",
      "servers.copied": "URL copiada",
      "servers.copy.failed": "Não foi possível copiar a URL",
      "servers.open.failed": "Não foi possível abrir o servidor",
      "servers.stop": "Parar servidor",
      "servers.stop.confirm": "Parar o servidor na porta {{port}}?",
      "servers.stop.detail": "{{name}} · {{command}} · pid {{pid}}. Envia SIGTERM para este processo.",
      "servers.stop.done": "Servidor parado",
      "servers.stop.failed": "Não foi possível parar o servidor",
      "servers.openPanel": "Abrir painel de servidores",
      "servers.showAll": "Ver tudo",
      "servers.showLess": "Mostrar menos",
      "servers.system": "Outras portas",
      "servers.empty": "Nenhum servidor dev local rodando.",
      "servers.emptyHint": "Inicie um (npm run dev, vite, next…) e recarregue.",
      "servers.error": "Não foi possível listar os servidores",
      "servers.command.open": "Servidores locais: abrir painel",
      "servers.command.refresh": "Servidores locais: recarregar",
      "servers.command.stop": "Servidores locais: parar um servidor",
    },
  },

  setup(ctx) {
    const ui = ctx.ui
    const panelKey = () => `${ctx.id}:main`
    const directory = () => ctx.sessions.current()?.directory

    // Shared by the panel, the composer pill and the location menu.
    const [servers, setServers] = createSignal<Server[]>([])
    const [busy, setBusy] = createSignal(false)
    const [loaded, setLoaded] = createSignal(false)
    const [error, setError] = createSignal<string>()
    const [auto, setAuto] = createSignal(true)

    const dev = () => servers().filter((server) => server.kind === "dev")
    const system = () => servers().filter((server) => server.kind === "system")

    let request = 0
    async function load(silent = false) {
      const current = ++request
      if (!silent) setBusy(true)
      setError(undefined)
      try {
        const next = (await ctx.client.rpc(LocalServers).list({})) as Server[]
        if (current === request) setServers(Array.isArray(next) ? next : [])
      } catch (cause) {
        if (current === request) setError(cause instanceof Error ? cause.message : String(cause))
      } finally {
        if (current === request) {
          if (!silent) setBusy(false)
          setLoaded(true)
        }
      }
    }

    createEffect(() => {
      directory()
      void load()
    })

    onMount(() => {
      if (typeof window === "undefined") return
      const tick = () => {
        if (!auto() || document.visibilityState === "hidden") return
        void load(true)
      }
      const onVisible = () => {
        if (document.visibilityState === "visible" && auto()) void load(true)
      }
      const timer = window.setInterval(tick, 8000)
      document.addEventListener("visibilitychange", onVisible)
      onCleanup(() => {
        window.clearInterval(timer)
        document.removeEventListener("visibilitychange", onVisible)
      })
    })

    function openPanel() {
      const session = ctx.sessions.current()
      if (session) ctx.layout.open(panelKey(), session)
    }

    async function openUrl(url: string) {
      try {
        const result = (await ctx.client.rpc(LocalServers).open({ url })) as { ok: boolean; text: string }
        if (!result.ok) {
          setError(result.text)
          ctx.toast.show({
            title: ctx.t("servers.open.failed"),
            description: result.text,
            variant: "error",
          })
          return
        }
        await ctx.system.openExternal(result.text || url)
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause)
        setError(message)
        ctx.toast.show({
          title: ctx.t("servers.open.failed"),
          description: message,
          variant: "error",
        })
      }
    }

    async function copyUrl(server: Server) {
      try {
        await ctx.system.copy(server.url)
        ctx.toast.show({ title: ctx.t("servers.copied"), description: server.url, variant: "success" })
      } catch (cause) {
        ctx.toast.show({
          title: ctx.t("servers.copy.failed"),
          description: cause instanceof Error ? cause.message : String(cause),
          variant: "error",
        })
      }
    }

    async function stopServer(server: Server) {
      if (!server.pid || server.kind !== "dev") return
      const confirmed = await ctx.dialogs.confirm({
        title: ctx.t("servers.stop.confirm", { port: server.port }),
        description: ctx.t("servers.stop.detail", {
          name: server.name,
          port: server.port,
          command: server.command || "-",
          pid: server.pid,
        }),
        confirm: ctx.t("servers.stop"),
        danger: true,
      })
      if (!confirmed) return
      try {
        const result = (await ctx.client.rpc(LocalServers).stop({
          pid: server.pid,
          port: server.port,
        })) as { ok: boolean; text: string }
        ctx.toast.show({
          title: result.ok ? ctx.t("servers.stop.done") : ctx.t("servers.stop.failed"),
          description: result.text,
          variant: result.ok ? "success" : "error",
        })
        await load()
      } catch (cause) {
        ctx.toast.show({
          title: ctx.t("servers.stop.failed"),
          description: cause instanceof Error ? cause.message : String(cause),
          variant: "error",
        })
      }
    }

    ctx.add(Style, css)

    function Row(props: { server: Server }) {
      const meta = () =>
        [props.server.command, props.server.pid ? `pid ${props.server.pid}` : ""].filter(Boolean).join(" · ")
      return (
        <div class="ls-row" data-kind={props.server.kind}>
          <button
            type="button"
            class="ls-main"
            title={props.server.directory || props.server.url}
            onClick={() => void openUrl(props.server.url)}
          >
            <span class="ls-dot" data-kind={props.server.kind} />
            <ui.Icon name="globe" size="small" class="ls-icon" />
            <span class="ls-text">
              <span class="ls-name">{props.server.name}</span>
              <Show when={meta()}>
                <span class="ls-meta">{meta()}</span>
              </Show>
            </span>
            <span class="ls-port">:{props.server.port}</span>
          </button>
          <div class="ls-actions">
            <ui.Tooltip value={ctx.t("servers.copy")} placement="left">
              <ui.IconButton
                icon="copy"
                size="small"
                label={ctx.t("servers.copy")}
                onClick={() => void copyUrl(props.server)}
              />
            </ui.Tooltip>
            <Show when={props.server.kind === "dev" && props.server.pid > 0}>
              <ui.Tooltip value={ctx.t("servers.stop")} placement="left">
                <ui.IconButton
                  icon="stop"
                  size="small"
                  label={ctx.t("servers.stop")}
                  onClick={() => void stopServer(props.server)}
                />
              </ui.Tooltip>
            </Show>
            <ui.Tooltip value={ctx.t("servers.open")} placement="left">
              <ui.IconButton
                icon="arrow-right"
                size="small"
                label={ctx.t("servers.open")}
                onClick={() => void openUrl(props.server.url)}
              />
            </ui.Tooltip>
          </div>
        </div>
      )
    }

    ctx.add(Panel, {
      id: "main",
      region: "side",
      width: "narrow",
      list: (input) =>
        input.open.includes("main")
          ? [
              {
                id: "main",
                title: ctx.t("servers.tab"),
                icon: "globe",
                closable: "compact",
                fallback: true,
              },
            ]
          : [],
      render: () => {
        const [showAll, setShowAll] = createSignal<boolean>(false)

        return (
          <div class="ls-root">
            <div class="ls-header">
              <span class="ls-title">{ctx.t("servers.title")}</span>
              <span class="ls-count" title={ctx.t("servers.count", { count: dev().length })}>
                {dev().length}
              </span>
              <ui.Tooltip value={ctx.t("servers.refresh")} placement="bottom">
                <ui.IconButton
                  icon="outline-rotate-clockwise"
                  size="small"
                  label={ctx.t("servers.refresh")}
                  busy={busy()}
                  onClick={() => void load()}
                />
              </ui.Tooltip>
            </div>

            <div class="ls-auto">
              <ui.Switch label={ctx.t("servers.auto")} checked={auto()} onChange={setAuto} />
              <span class="ls-auto-hint">{ctx.t("servers.auto.hint")}</span>
            </div>

            <Show when={error()}>
              {(message) => (
                <div class="ls-error" role="alert">
                  <ui.Icon name="circle-exclamation" size="small" />
                  <span>
                    {ctx.t("servers.error")}: {message()}
                  </span>
                </div>
              )}
            </Show>

            <Show
              when={loaded()}
              fallback={
                <div class="ls-state">
                  <ui.Loader size="large" />
                </div>
              }
            >
              <Show
                when={dev().length > 0}
                fallback={
                  <div class="ls-state">
                    <ui.Icon name="globe" size="large" />
                    <span>{ctx.t("servers.empty")}</span>
                    <span>{ctx.t("servers.emptyHint")}</span>
                  </div>
                }
              >
                <div class="ls-list">
                  <For each={dev()}>{(server) => <Row server={server} />}</For>
                </div>
              </Show>

              <Show when={showAll() && system().length > 0}>
                <div class="ls-list">
                  <div class="ls-section">{ctx.t("servers.system")}</div>
                  <For each={system()}>{(server) => <Row server={server} />}</For>
                </div>
              </Show>

              <Show when={system().length > 0}>
                <div class="ls-more">
                  <ui.Button size="small" variant="ghost" onClick={() => setShowAll((value) => !value)}>
                    {showAll() ? ctx.t("servers.showLess") : `${ctx.t("servers.showAll")} (${system().length})`}
                  </ui.Button>
                </div>
              </Show>
            </Show>
          </div>
        )
      },
    })

    ctx.add(MenuItem, () => {
      const session = ctx.sessions.current()
      return {
        menu: "session.panel",
        id: "open",
        title: ctx.t("servers.openPanel"),
        icon: "globe",
        opened: !!session && ctx.layout.state(panelKey(), session) !== "closed",
        run: () => openPanel(),
      } satisfies SessionPanelMenuItem
    })

    ctx.add(Slot, {
      at: "session.panel.end",
      render: () => (
        <ui.Tooltip value={ctx.t("servers.openPanel")}>
          <ui.IconButton icon="globe" label={ctx.t("servers.openPanel")} onClick={() => openPanel()} />
        </ui.Tooltip>
      ),
    })

    ctx.add(Slot, {
      at: "session.location.menu",
      render: () => (
        <ui.MenuItem
          label={ctx.t("servers.label", { count: dev().length })}
          icon="globe"
          onSelect={() => openPanel()}
        />
      ),
    })

    ctx.add(ComposerPill, {
      id: "servers",
      show: (): ComposerPillView | undefined => {
        const list = dev()
        if (!list.length) return undefined
        return {
          label: ctx.t("servers.label", { count: list.length }),
          icon: "globe",
          title: ctx.t("servers.title"),
          rows: list.map((server) => ({
            id: server.id,
            label: server.name,
            detail: `:${server.port}`,
            run: () => void openUrl(server.url),
          })),
          run: () => openPanel(),
        }
      },
    })

    ctx.add(Command, () => ({
      id: "open",
      title: ctx.t("servers.command.open"),
      run: () => openPanel(),
    }))

    ctx.add(Command, () => ({
      id: "refresh",
      title: ctx.t("servers.command.refresh"),
      run: () => void load(),
    }))

    ctx.add(Command, () => ({
      id: "stop",
      title: ctx.t("servers.command.stop"),
      run: () => {
        void (async () => {
          const options = dev()
            .filter((server) => server.pid > 0)
            .map((server) => ({
              title: `${server.name} :${server.port}`,
              value: server,
            }))
          if (!options.length) {
            ctx.toast.show({ title: ctx.t("servers.empty"), variant: "default" })
            return
          }
          const picked = await ctx.dialogs.select({ title: ctx.t("servers.stop"), options })
          if (picked) await stopServer(picked)
        })()
      },
    }))
  },
})
